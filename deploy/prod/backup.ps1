$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security

$backupRoot = Join-Path $env:USERPROFILE 'weathertalk-backups'
$mysql = 'weathertalk-prod-mysql-1'
$seaweed = 'weathertalk-prod-seaweedfs-1'
$bucket = 'weathertalk-images'
$started = [DateTime]::UtcNow
$stamp = $started.ToString('yyyyMMddTHHmmssfffZ')
$containerDump = "/tmp/weathertalk-backup-$stamp.sql"
$staging = Join-Path $backupRoot "pending-$stamp"
$published = Join-Path $backupRoot "backup-$stamp"

function Invoke-Docker([string[]]$Arguments) {
    $result = & docker.exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Docker command failed with exit code $LASTEXITCODE." }
    $result
}

function Save-EncryptedDockerOutput([string[]]$Arguments, [string]$Destination, [long]$ExpectedLength = -1) {
    $startInfo = [Diagnostics.ProcessStartInfo]::new('docker.exe', ($Arguments -join ' '))
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $process = [Diagnostics.Process]::Start($startInfo)
    $output = [IO.MemoryStream]::new()
    try {
        $process.StandardOutput.BaseStream.CopyTo($output)
        $process.WaitForExit()
        if ($process.ExitCode -ne 0 -or $output.Length -eq 0 -or
            ($ExpectedLength -ge 0 -and $output.Length -ne $ExpectedLength)) {
            throw 'Backup input could not be read completely.'
        }
        $bytes = $output.ToArray()
        try {
            $encrypted = [Security.Cryptography.ProtectedData]::Protect(
                $bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
            [IO.File]::WriteAllBytes($Destination, $encrypted)
        } finally {
            [Array]::Clear($bytes, 0, $bytes.Length)
        }
    } finally {
        [Array]::Clear($output.GetBuffer(), 0, [int]$output.Length)
        $output.Dispose()
        $process.Dispose()
    }
}

# One VALUES tuple of a mysqldump INSERT line (--skip-extended-insert) -> raw values. Quoted strings are unescaped.
function Split-SqlValues([string]$Tuple) {
    $values = [Collections.Generic.List[string]]::new()
    $i = 0
    while ($i -lt $Tuple.Length) {
        if ($Tuple[$i] -eq "'") {
            $text = [Text.StringBuilder]::new()
            $i++
            while ($true) {
                if ($i -ge $Tuple.Length) { throw 'Unterminated string in database dump.' }
                $c = $Tuple[$i]
                if ($c -eq '\') { [void]$text.Append($Tuple[$i + 1]); $i += 2; continue }
                if ($c -eq "'") {
                    if ($i + 1 -lt $Tuple.Length -and $Tuple[$i + 1] -eq "'") { [void]$text.Append("'"); $i += 2; continue }
                    $i++
                    break
                }
                [void]$text.Append($c)
                $i++
            }
            $values.Add($text.ToString())
        } else {
            $end = $Tuple.IndexOf(',', $i)
            if ($end -lt 0) { $end = $Tuple.Length }
            $values.Add($Tuple.Substring($i, $end - $i))
            $i = $end
        }
        if ($i -lt $Tuple.Length) {
            if ($Tuple[$i] -ne ',') { throw 'Unexpected value separator in database dump.' }
            $i++
        }
    }
    , $values.ToArray()
}

function Remove-BackupDirectory([IO.DirectoryInfo]$Directory) {
    $resolved = (Resolve-Path -LiteralPath $Directory.FullName).ProviderPath
    if ((Split-Path -Parent $resolved) -ne $backupRoot -or
        $Directory.Name -cnotmatch '^(backup|pending)-\d{8}T\d{9}Z$' -or
        ($Directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected backup directory: $resolved"
    }
    $links = Get-ChildItem -LiteralPath $resolved -Recurse -Force |
        Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }
    if ($links) { throw 'Unexpected reparse point in backup directory.' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}

if ((Resolve-Path -LiteralPath $backupRoot).ProviderPath -ne $backupRoot -or
    ((Get-Item -LiteralPath $backupRoot).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Backup root must be a local directory.'
}

New-Item -ItemType Directory -Path $staging | Out-Null
try {
    # --skip-extended-insert: one row per INSERT line so the image rows below can be read from this same snapshot.
    $dumpCommand = 'umask 077; export MYSQL_PWD=$MYSQL_PASSWORD; exec mysqldump -u $MYSQL_USER --single-transaction --no-tablespaces --hex-blob --skip-extended-insert --complete-insert --default-character-set=utf8mb4 $MYSQL_DATABASE > ' + $containerDump
    Invoke-Docker @('exec', $mysql, 'sh', '-c', $dumpCommand) | Out-Null
    $tail = Invoke-Docker @('exec', $mysql, 'tail', '-n', '1', $containerDump)
    if (-not ($tail -match '^-- Dump completed')) { throw 'The database dump is incomplete.' }
    $tables = Invoke-Docker @('exec', $mysql, 'grep', '-c', '-F', 'CREATE TABLE `community_post_image`', $containerDump)
    if ($tables -ne '1') { throw 'The database dump does not include the image table.' }
    # Strings in the dump keep newlines escaped, so a line that starts with this prefix is exactly one image row.
    $imagePrefix = 'INSERT INTO `community_post_image` ('
    # grep exits 1 when the table is empty; that is a valid backup with no photos.
    $imageRows = @(& docker.exe exec $mysql grep -F $imagePrefix $containerDump) | Where-Object { $_.StartsWith($imagePrefix) }
    if ($LASTEXITCODE -gt 1) { throw "Docker command failed with exit code $LASTEXITCODE." }
    $photos = @{}
    foreach ($line in $imageRows) {
        if ($line -notmatch '^INSERT INTO `community_post_image` \(([^)]+)\) VALUES \((.*)\);$') {
            throw 'Unexpected image row in database dump.'
        }
        $columns = ($Matches[1] -split ',\s*') | ForEach-Object { $_.Trim('`') }
        $values = Split-SqlValues $Matches[2]
        $statusIndex = [Array]::IndexOf($columns, 'status')
        $keyIndex = [Array]::IndexOf($columns, 'object_key')
        $sizeIndex = [Array]::IndexOf($columns, 'size_bytes')
        if ($statusIndex -lt 0 -or $keyIndex -lt 0 -or $sizeIndex -lt 0 -or $values.Length -ne $columns.Length) {
            throw 'The database image table has unexpected columns.'
        }
        if ($values[$statusIndex] -ne 'ATTACHED') { continue }
        $key = $values[$keyIndex]
        if ($key -cnotmatch '^[a-zA-Z0-9._/-]+$' -or $key -match '(^|/)\.{1,2}(/|$)|^/|//|\.$') {
            throw 'Unexpected image object key.'
        }
        $photos[$key] = [long]$values[$sizeIndex]
    }

    $databaseFile = Join-Path $staging 'database.sql.dpapi'
    Save-EncryptedDockerOutput @('exec', $mysql, 'cat', $containerDump) $databaseFile
    foreach ($key in $photos.Keys) {
        $photoFile = Join-Path $staging ('photos/' + $key + '.dpapi')
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $photoFile) | Out-Null
        $url = "http://127.0.0.1:8888/buckets/$bucket/$key"
        Save-EncryptedDockerOutput @('exec', $seaweed, 'wget', '-qO-', $url) $photoFile $photos[$key]
    }
    @{ startedUtc = $started.ToString('o'); encrypted = 'Windows DPAPI CurrentUser'; attachedPhotos = $photos.Count } |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $staging 'manifest.json') -Encoding utf8
    Move-Item -LiteralPath $staging -Destination $published
    Write-Output "Backup completed: $stamp ($($photos.Count) attached images)"
} finally {
    & docker.exe exec $mysql rm -f -- $containerDump | Out-Null
    if (Test-Path -LiteralPath $staging) { Remove-BackupDirectory (Get-Item -LiteralPath $staging) }
    $cutoff = [DateTime]::UtcNow.AddDays(-14)
    Get-ChildItem -LiteralPath $backupRoot -Directory | Where-Object {
        $_.Name -cmatch '^(backup|pending)-(\d{8}T\d{9}Z)$' -and
        [DateTime]::ParseExact($Matches[2], "yyyyMMdd'T'HHmmssfff'Z'",
            [Globalization.CultureInfo]::InvariantCulture,
            [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal) -lt $cutoff
    } | ForEach-Object { Remove-BackupDirectory $_ }
}
