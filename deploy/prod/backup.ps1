$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security

$backupRoot = Join-Path $env:USERPROFILE 'weathertalk-backups'
$postgres = 'weathertalk-prod-postgres-1'
$seaweed = 'weathertalk-prod-seaweedfs-1'
$bucket = 'weathertalk-images'
$started = [DateTime]::UtcNow
$stamp = $started.ToString('yyyyMMddTHHmmssfffZ')
$containerDump = "/tmp/weathertalk-backup-$stamp.dump"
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
    $dumpCommand = 'umask 077; exec pg_dump -U $POSTGRES_USER -d $POSTGRES_DB --format=custom -f ' + $containerDump
    Invoke-Docker @('exec', $postgres, 'sh', '-lc', $dumpCommand) | Out-Null
    $toc = Invoke-Docker @('exec', $postgres, 'pg_restore', '--list', $containerDump)
    if (-not ($toc -match 'TABLE DATA public community_post_image ')) {
        throw 'The database archive does not include the image table.'
    }
    $imageRows = Invoke-Docker @('exec', $postgres, 'pg_restore', '--data-only', '--table=community_post_image', '--file=-', $containerDump)
    $photos = @{}
    $columns = $null
    foreach ($line in $imageRows) {
        if ($line -match '^COPY public\.community_post_image \(([^)]+)\) FROM stdin;$') {
            $columns = $Matches[1] -split ',\s*'
            break
        }
    }
    if (-not $columns) { throw 'Image rows could not be read from the database archive.' }
    $statusIndex = [Array]::IndexOf($columns, 'status')
    $keyIndex = [Array]::IndexOf($columns, 'object_key')
    $sizeIndex = [Array]::IndexOf($columns, 'size_bytes')
    if ($statusIndex -lt 0 -or $keyIndex -lt 0 -or $sizeIndex -lt 0) {
        throw 'The database image table has unexpected columns.'
    }
    foreach ($line in $imageRows) {
        $values = $line -split "`t"
        if ($values.Length -ne $columns.Length -or $values[$statusIndex] -ne 'ATTACHED') { continue }
        $key = $values[$keyIndex]
        if ($key -cnotmatch '^[a-zA-Z0-9._/-]+$' -or $key -match '(^|/)\.{1,2}(/|$)|^/|//|\.$') {
            throw 'Unexpected image object key.'
        }
        $photos[$key] = [long]$values[$sizeIndex]
    }

    $databaseFile = Join-Path $staging 'database.dump.dpapi'
    Save-EncryptedDockerOutput @('exec', $postgres, 'cat', $containerDump) $databaseFile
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
    & docker.exe exec $postgres rm -f -- $containerDump | Out-Null
    if (Test-Path -LiteralPath $staging) { Remove-BackupDirectory (Get-Item -LiteralPath $staging) }
    $cutoff = [DateTime]::UtcNow.AddDays(-14)
    Get-ChildItem -LiteralPath $backupRoot -Directory | Where-Object {
        $_.Name -cmatch '^(backup|pending)-(\d{8}T\d{9}Z)$' -and
        [DateTime]::ParseExact($Matches[2], "yyyyMMdd'T'HHmmssfff'Z'",
            [Globalization.CultureInfo]::InvariantCulture,
            [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal) -lt $cutoff
    } | ForEach-Object { Remove-BackupDirectory $_ }
}
