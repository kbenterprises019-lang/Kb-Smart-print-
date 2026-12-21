# Run only on an authorized Windows signing host with the certificate key already protected
# by its approved hardware or provider. Never export or upload a signing private key.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$CertificateThumbprint,
    [Parameter(Mandatory)][ValidatePattern('^(https://[a-zA-Z0-9.-]+(/[a-zA-Z0-9._/-]*)?|http://timestamp\.digicert\.com)$')][string]$TimestampUrl,
    [Parameter(Mandatory)][string]$SignToolPath,
    [Parameter(Mandatory)][string]$InnoCompilerPath
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project = Join-Path $root 'KB-Smart-Print.csproj'
$payload = Join-Path $root 'bin\ProductionRelease'
$setup = Join-Path $PSScriptRoot 'output\KB-Smart-Print-Setup.exe'
$checksum = "$setup.sha256"
$signTool = (Resolve-Path $SignToolPath).Path
$iscc = (Resolve-Path $InnoCompilerPath).Path
if ($signTool -match '[\x22$]' -or $iscc -match '[\x22$]') { throw 'Unsupported tool path' }
$cert = Get-Item "Cert:\CurrentUser\My\$CertificateThumbprint"
if (-not $cert.HasPrivateKey -or $cert.NotBefore -gt (Get-Date) -or $cert.NotAfter -lt (Get-Date)) {
    throw 'Authorized code signing certificate unavailable or expired'
}
$sha = [System.Security.Cryptography.SHA256]::Create()
try { $pin = [BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-', '') }
finally { $sha.Dispose() }
function Verify-SignedFile([string]$path) {
    & $signTool verify /pa /all /v /tw $path
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp validation failed: $path" }
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or -not $signature.TimeStamperCertificate -or
        $signature.SignerCertificate.Thumbprint -ne $CertificateThumbprint) {
        throw "Unexpected publisher or missing trusted timestamp: $path"
    }
}
# A prior output is not permitted to be mistaken for this release attempt.
if (Test-Path $setup) { throw 'Move the prior release artifact to an archived release location first.' }
if (Test-Path $checksum) { throw 'Move the prior release checksum to an archived release location first.' }
if (Test-Path $payload) { Remove-Item $payload -Recurse -Force }
$finished = $false
try {
    dotnet build $project --configuration Release -p:KBProduction=true "-p:KBPublisherSha256=$pin" -o $payload
    if ($LASTEXITCODE -ne 0) { throw 'Production compilation failed' }
    $exe = Join-Path $payload 'KB-Smart-Print.exe'
    & $signTool sign /sha1 $CertificateThumbprint /fd SHA256 /tr $TimestampUrl /td SHA256 $exe
    if ($LASTEXITCODE -ne 0) { throw 'Agent signing failed' }
    Verify-SignedFile $exe
    $check = Start-Process -FilePath $exe -ArgumentList '--release-check' -Wait -PassThru
    if ($check.ExitCode -ne 0) { throw 'Signed runtime rejected its publisher identity' }
    $check = Start-Process -FilePath $exe -ArgumentList '--self-check' -Wait -PassThru
    if ($check.ExitCode -ne 0) { throw 'Release self-check failed' }
    # Include dependency license notices before packaging; no third-party executable re-signing.
    $assets = Get-Content (Join-Path $root 'obj\project.assets.json') -Raw | ConvertFrom-Json
    $notices = Join-Path $payload 'ThirdPartyNotices'
    New-Item $notices -ItemType Directory -Force | Out-Null
    $packageRoot = $assets.packageFolders.PSObject.Properties.Name | Select-Object -First 1
    foreach ($property in $assets.libraries.PSObject.Properties) {
        if ($property.Value.type -ne 'package') { continue }
        $parts = $property.Name.Split('/')
        $package = Join-Path $packageRoot ($parts[0].ToLowerInvariant() + '/' + $parts[1])
        if (-not (Test-Path $package)) { throw "Package notices source missing: $($property.Name)" }
        $target = Join-Path $notices ($parts[0] + '-' + $parts[1])
        New-Item $target -ItemType Directory -Force | Out-Null
        Get-ChildItem $package -File | Where-Object { $_.Name -match '^(LICENSE|NOTICE|THIRD.?PARTY|COPYING)' -or $_.Extension -eq '.nuspec' } | Copy-Item -Destination $target -Force
    }
    Copy-Item (Join-Path $root 'THIRD-PARTY-PDFsharp.txt') $notices -Force
    # Inno Setup signs the installer, uninstaller and temporary setup images during compilation.
    $signCommand = '-SKBPublisher=$q' + $signTool + '$q sign /sha1 ' + $CertificateThumbprint + ' /fd SHA256 /tr ' + $TimestampUrl + ' /td SHA256 $f'
    # Include only the public code-signing certificate, for one explicit Windows-user approval.
    Export-Certificate -Cert $cert -FilePath (Join-Path $payload 'KB-Smart-Print-Private-Publisher.cer') | Out-Null
    & $iscc $signCommand "/DKB_RELEASE_PUBLISHER_THUMBPRINT=$CertificateThumbprint" "/DKB_RELEASE_PUBLISHER_SHA256=$pin" (Join-Path $PSScriptRoot 'KB-Smart-Print-Production.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Signed installer packaging failed' }
    Verify-SignedFile $setup
    $hash = (Get-FileHash $setup -Algorithm SHA256).Hash
    "$hash  KB-Smart-Print-Setup.exe" | Set-Content -Path $checksum -Encoding ASCII
    $finished = $true
    Write-Host "Signed release candidate built; independent isolated installer and security review required."
} finally {
    if (-not $finished) {
        if (Test-Path $setup) { Remove-Item $setup -Force }
        if (Test-Path $checksum) { Remove-Item $checksum -Force }
    }
}
