# Test-only signing on a disposable GitHub-hosted Windows runner.
# No certificate or test-signed installer is distributed. Never run this script on a shop PC.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
    throw 'This certificate fixture is restricted to disposable GitHub-hosted runners.'
}
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project = Join-Path $root 'KB-Smart-Print.csproj'
$payload = Join-Path $root 'bin\ProductionTrustCheck'
$fixture = Join-Path $PSScriptRoot 'output\KB-Smart-Print-CI-TRUST-FIXTURE.exe'
$temp = Join-Path $env:RUNNER_TEMP ('KB-Signing-Check-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
$cert = $null
$uninstaller = $null
try {
    $programs = [Environment]::GetFolderPath('ProgramFilesX86')
    $sdk = Join-Path $programs 'Windows Kits\10\bin'
    $tool = Get-ChildItem $sdk -Directory | Sort-Object Name -Descending |
        ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $tool) { throw 'Windows SDK SignTool missing' }
    $iscc = Join-Path $programs 'Inno Setup 6\ISCC.exe'
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=KB Smart Print CI TEST ONLY' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyExportPolicy NonExportable -KeyLength 2048 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddHours(12)
    $thumb = $cert.Thumbprint
    $public = Join-Path $temp 'ephemeral-fixture.cer'
    Export-Certificate -Cert $cert -FilePath $public | Out-Null
    Write-Host 'Installing ephemeral test certificate only in disposable hosted runner trust stores.'
    Import-Certificate -FilePath $public -CertStoreLocation 'Cert:\LocalMachine\Root' | Out-Null
    Import-Certificate -FilePath $public -CertStoreLocation 'Cert:\LocalMachine\TrustedPublisher' | Out-Null
    Write-Host 'Temporary fixture trust installed.'
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { $pin = [BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-', '') }
    finally { $sha.Dispose() }
    function Build-Fixture([string]$identity, [string]$dest) {
        dotnet build $project --configuration Release -p:KBProduction=true -p:KBTrustFixture=true "-p:KBPublisherSha256=$identity" -o $dest | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'Trust fixture build failed' }
        $exe = Join-Path $dest 'KB-Smart-Print.exe'
        & $tool sign /sha1 $thumb /fd SHA256 $exe | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'Test signature failed' }
        return $exe
    }
    function Assert-Valid([string]$file) {
        $s = Get-AuthenticodeSignature -LiteralPath $file
        if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Thumbprint -ne $thumb) { throw "Fixture signature invalid: $file ($($s.Status))" }
        & $tool verify /pa $file
        if ($LASTEXITCODE -ne 0) { throw "Windows signature verification failed: $file" }
    }
    function Assert-Exit([string]$exe,[string]$arg,[int]$expected) {
        $p = Start-Process -FilePath $exe -ArgumentList $arg -Wait -PassThru
        if ($p.ExitCode -ne $expected) { throw "Expected exit $expected but received $($p.ExitCode): $arg" }
    }
    $wrong = Build-Fixture ('0' * 64) (Join-Path $temp 'WrongPin')
    Assert-Valid $wrong
    Assert-Exit $wrong '--release-check' 1
    Write-Host 'Valid signature with wrong publisher pin refused.'
    $exe = Build-Fixture $pin $payload
    Assert-Valid $exe
    Assert-Exit $exe '--release-check' 0
    Assert-Exit $exe '--self-check' 0
    Assert-Exit $exe '--background' 3
    Write-Host 'Matching trusted signature accepted, while GUI/cloud use remains prohibited in fixture.'
    $signCommand = '-SKBPublisher=$q' + $tool + '$q sign /sha1 ' + $thumb + ' /fd SHA256 $f'
    & $iscc '/DKB_PRIVATE_SIGNING_CHECK' $signCommand (Join-Path $PSScriptRoot 'KB-Smart-Print-Production.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Test-signed installer packaging failed' }
    Assert-Valid $fixture
    $dest = Join-Path $temp 'Installed'
    $p = Start-Process -FilePath $fixture -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="' + $dest + '"')) -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw 'Test-signed installer failed' }
    $installed = Join-Path $dest 'KB-Smart-Print.exe'
    Assert-Valid $installed
    Assert-Exit $installed '--release-check' 0
    $uninstallers = @(Get-ChildItem $dest -File -Filter 'unins*.exe')
    if ($uninstallers.Count -ne 1) { throw 'Test-signed uninstaller missing or ambiguous' }
    $uninstaller = $uninstallers[0].FullName
    Assert-Valid $uninstaller
    $p = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw 'Test-signed uninstallation failed' }
    $uninstaller = $null
    $modified = Join-Path $payload 'TamperedFixture.exe'
    $bytes = [System.IO.File]::ReadAllBytes($exe)
    $bytes[64] = $bytes[64] -bxor 1
    [System.IO.File]::WriteAllBytes($modified, $bytes)
    if ((Get-AuthenticodeSignature -LiteralPath $modified).Status -eq 'Valid') { throw 'Modified fixture incorrectly verified' }
    Remove-Item $modified -Force
    Remove-Item "Cert:\LocalMachine\TrustedPublisher\$thumb" -Force
    Remove-Item "Cert:\LocalMachine\Root\$thumb" -Force
    Assert-Exit $exe '--release-check' 1
    Write-Host 'Test-signed installer/uninstaller, tamper refusal and removal of trust verified.'
} finally {
    if ($uninstaller -and (Test-Path $uninstaller)) {
        try { Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -Wait | Out-Null } catch {}
    }
    if ($cert) {
        $thumb = $cert.Thumbprint
        foreach ($store in @('Root','TrustedPublisher')) {
            $path = "Cert:\LocalMachine\$store\$thumb"
            if (Test-Path $path) { Remove-Item $path -Force }
        }
        $path = "Cert:\CurrentUser\My\$thumb"
        if (Test-Path $path) { Remove-Item $path -DeleteKey -Force }
    }
    foreach ($path in @($fixture,$payload,$temp)) {
        if (Test-Path $path) { Remove-Item $path -Recurse -Force }
    }
}
