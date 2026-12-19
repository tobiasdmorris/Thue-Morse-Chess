param([int]$Workers=6, [switch]$Pilot, [string]$Directory="")
$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
if (-not $Directory) {
    $Directory = if ($Pilot) { "fairy-tuning-beginners-pilot" } else { "fairy-tuning-beginners" }
}
$results = (New-Item -ItemType Directory -Force -Path $Directory).FullName
docker build -f Dockerfile.calibrate -t thue-calibration .
if ($LASTEXITCODE) { throw "Calibration build failed" }
$options = @("--workers", "$Workers")
if ($Pilot) { $options += @("--pilot","--validation","2") }
else { $options += @("--targeted","--seed","525673","--plies","2200") }
docker run --rm --mount "type=bind,source=$results,target=/results" thue-calibration @options
if ($LASTEXITCODE) { throw "Calibration stopped. Completed games are saved." }
Write-Output "Results in $results"
