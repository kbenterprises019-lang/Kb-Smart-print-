# Run only on a clean, disposable Windows validation machine. No live agent or printer jobs.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$CertificateThumbprint,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedSha256
)
$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path $Installer).Path
if ((Get-FileHash $installerPath -Algorithm SHA256).Hash -ne $ExpectedSha256) { throw 'Installer hash mismatch' }
function Assert-Publisher([string]$path) {
    $s = Get-AuthenticodeSignature -LiteralPath $path
    if ($s.Status -ne 'Valid' -or -not $s.TimeStamperCertificate -or
        $s.SignerCertificate.Thumbprint -ne $CertificateThumbprint) { throw "Untrusted release image: $path" }
}
Assert-Publisher $installerPath
$dest = Join-Path $env:TEMP ('KB-Release-Check-' + [Guid]::NewGuid().ToString('N'))
$p = Start-Process -FilePath $installerPath -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="' + $dest + '"')) -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Installer failed' }
$agent = Join-Path $dest 'KB-Smart-Print.exe'
Assert-Publisher $agent
$uninstaller = @(Get-ChildItem $dest -File -Filter 'unins*.exe')
if ($uninstaller.Count -ne 1) { throw 'Signed uninstaller missing or ambiguous' }
Assert-Publisher $uninstaller[0].FullName
$p = Start-Process -FilePath $agent -ArgumentList '--release-check' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Installed agent rejected trusted signature' }
$p = Start-Process -FilePath $agent -ArgumentList '--self-check' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Installed agent self-check failed' }
$p = Start-Process -FilePath $agent -ArgumentList '--background-registration-check' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Disabled Windows Task Scheduler registration fixture failed' }
# No launch, cloud activation, user documents, or physical printing in this validation.
$p = Start-Process -FilePath $uninstaller[0].FullName -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Uninstallation failed' }
Write-Host 'Signed installer, agent, startup runtime and signed uninstaller checks passed.'
