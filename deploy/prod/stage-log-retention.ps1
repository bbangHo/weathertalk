$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location (Join-Path $env:USERPROFILE 'weathertalk-prod')

$utf8 = [System.Text.UTF8Encoding]::new($false)
$compose = [IO.File]::ReadAllText((Join-Path $PWD 'compose.yaml'))
$caddy = [IO.File]::ReadAllText((Join-Path $PWD 'Caddyfile'))
if ($caddy.TrimStart().StartsWith('{') -or $compose.Contains('backend-logs:')) {
    throw 'Check the existing logging settings before staging this change.'
}

$appEnvironment = @'
    environment:
      <<: *backend-env
      LOGGING_FILE_NAME: /var/log/weathertalk/backend.log
      LOGGING_THRESHOLD_CONSOLE: 'OFF'
      LOGGING_LOGBACK_ROLLINGPOLICY_MAXHISTORY: '29'
      LOGGING_LOGBACK_ROLLINGPOLICY_MAXFILESIZE: 10MB
      LOGGING_LOGBACK_ROLLINGPOLICY_TOTALSIZECAP: 100MB
      LOGGING_LOGBACK_ROLLINGPOLICY_CLEANHISTORYONSTART: 'true'
'@
$compose = $compose.Replace("    environment: *backend-env", $appEnvironment.TrimEnd())
$compose = $compose.Replace('./app.jar:/app/app.jar:ro,', './app.jar:/app/app.jar:ro, backend-logs:/var/log/weathertalk,')
$compose = $compose.Replace('image: caddy:2.10-alpine', 'image: caddy:2.11.9-alpine')
$compose = $compose.TrimEnd() + "`n  backend-logs:`n"
if (!$compose.Contains('LOGGING_FILE_NAME') -or !$compose.Contains('backend-logs:/var/log/weathertalk') -or
    !$compose.Contains('caddy:2.11.9-alpine')) {
    throw 'The production Compose layout did not match the expected services.'
}

$proxyLogging = @'
{
    log {
        level WARN
        format filter {
            wrap json
            fields {
                request delete
            }
        }
        output file /data/weathertalk-error.log {
            roll_interval 24h
            roll_size 10MiB
            roll_keep 29
            roll_keep_for 672h
        }
    }
}
'@
$caddy = $proxyLogging.TrimEnd() + "`n`n" + $caddy

$composeStage = Join-Path $PWD 'compose.retention.yaml'
$proxyStage = Join-Path $PWD 'Caddyfile.retention'
[IO.File]::WriteAllText($composeStage, $compose, $utf8)
[IO.File]::WriteAllText($proxyStage, $caddy, $utf8)
docker compose -f $composeStage config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Candidate Compose configuration is invalid.' }
docker run --rm --network none --mount "type=bind,src=$proxyStage,dst=/etc/caddy/Caddyfile,readonly" caddy:2.11.9-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'Candidate Caddy configuration is invalid.' }
Write-Output 'Compose and Caddy logging configuration validated.'
