# Build one owner-approved private candidate on a disposable hosted runner.
# The repository is public: the only uploadable files are encrypted transport bytes.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:GITHUB_REPOSITORY -ne 'kbenterprises019-lang/Kb-Smart-print-' -or
    $env:GITHUB_REF -ne 'refs/heads/kb-consolidated-release' -or -not $env:RUNNER_TEMP) {
    throw 'Private candidate must run in the approved disposable release-branch context.'
}
$request = Get-Content (Join-Path $PSScriptRoot 'private-release-request.json') -Raw | ConvertFrom-Json
if ($request.requestId -notmatch '^[a-zA-Z0-9-]{1,64}$') { throw 'Invalid request identity' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$temp = Join-Path $env:RUNNER_TEMP ('KB-Private-' + $request.requestId)
$stage = Join-Path $temp 'package'
$transport = Join-Path $env:RUNNER_TEMP 'KB-Private-Encrypted'
if ((Test-Path $temp) -or (Test-Path $transport)) { throw 'Fresh release directories required' }
New-Item -ItemType Directory $stage -Force | Out-Null
$cert = $null
$success = $false
$setup = Join-Path $PSScriptRoot 'output\KB-Smart-Print-Setup.exe'
$payload = Join-Path $root 'bin\ProductionRelease'
try {
    # One-time non-exportable publisher key; no PFX is ever created.
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=KB Enterprises KB Smart Print Private Release 20261221' -CertStoreLocation 'Cert:\CurrentUser\My' -Provider 'Microsoft Software Key Storage Provider' -KeyExportPolicy NonExportable -KeyUsage DigitalSignature -KeyLength 3072 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddMonths(12)
    $eku = @($cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.37' })
    if ($eku.Count -ne 1) { throw 'Code signing EKU not present' }
    $usage = @($eku[0].EnhancedKeyUsages | ForEach-Object { $_.Value })
    if ($usage.Count -ne 1 -or $usage[0] -ne '1.3.6.1.5.5.7.3.3') { throw 'Publisher certificate must be code-signing only' }
    $constraints = @($cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.19' })
    if ($constraints.Count -gt 0 -and $constraints[0].CertificateAuthority) { throw 'CA certificates not allowed' }
    $thumb = $cert.Thumbprint
    $publicCert = Join-Path $stage 'KB-Smart-Print-Private-Publisher.cer'
    Export-Certificate -Cert $cert -FilePath $publicCert | Out-Null
    if (([System.Security.Cryptography.X509Certificates.X509Certificate2]::new($publicCert)).HasPrivateKey) { throw 'Private key accidentally included' }
    Write-Host 'Trusting only the new code-signing leaf on the disposable hosted runner.'
    Import-Certificate -FilePath $publicCert -CertStoreLocation 'Cert:\LocalMachine\Root' | Out-Null
    $programs = [Environment]::GetFolderPath('ProgramFilesX86')
    $sdk = Join-Path $programs 'Windows Kits\10\bin'
    $tool = Get-ChildItem $sdk -Directory | Sort-Object Name -Descending |
        ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $tool) { throw 'Windows SDK SignTool missing' }
    $iscc = Join-Path $programs 'Inno Setup 6\ISCC.exe'
    # Official signed RFC 3161 timestamp response is independently verified.
    & (Join-Path $PSScriptRoot 'Build-SignedRelease.ps1') -CertificateThumbprint $thumb -TimestampUrl 'http://timestamp.digicert.com' -SignToolPath $tool -InnoCompilerPath $iscc
    $setupHash = (Get-FileHash $setup -Algorithm SHA256).Hash
    & (Join-Path $PSScriptRoot 'Verify-SignedInstaller.ps1') -Installer $setup -CertificateThumbprint $thumb -ExpectedSha256 $setupHash
    Copy-Item $setup (Join-Path $stage 'KB-Smart-Print-Setup.exe')
    $certHash = (Get-FileHash $publicCert -Algorithm SHA256).Hash
    $manifest = [ordered]@{
        requestId = $request.requestId
        sourceCommit = $env:GITHUB_SHA
        buildRun = $env:GITHUB_RUN_ID
        validation = 'Signed installer, installed application, signed uninstaller, startup signature, self-check and disabled Task Scheduler registration passed on isolated Windows runner'
        certificateSubject = $cert.Subject
        certificateThumbprintSha1 = $thumb
        certificateSha256 = $certHash
        certificateNotAfterUtc = $cert.NotAfter.ToUniversalTime().ToString('o')
        installerSha256 = $setupHash
        timestamped = $true
        privatePublisher = $true
        cloudActivation = 'not enabled'
        kasperskyCompatibility = 'not yet independently verified'
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $stage 'RELEASE-MANIFEST.json') -Encoding UTF8
    @"
KB SMART PRINT - PRIVATE SIGNED CANDIDATE
========================================
For the owner of KB Enterprises and their own shop PC only. No purchase.
DO NOT INSTALL OR IMPORT THE CERTIFICATE UNTIL THE RELEASE IS APPROVED.

The certificate is privately signed, not recognized by a public certificate
authority. It is restricted to code signing, and the one-time signing key
is not included in this package. Keep Kaspersky enabled and do not create
exclusions. If it reports a detection, stop and contact support.

Certificate subject: $($cert.Subject)
Certificate SHA-256: $certHash
Certificate Windows thumbprint: $thumb
Installer SHA-256: $setupHash

After final approval, use only this exact certificate and the companion
installer. The Windows certificate trust approval is an explicit separate
action. Select Current User, not Local Machine. Never trust any other
certificate. Remove this certificate from the Current User Trusted Root
store if KB Smart Print is retired. A later signed update using a new key
will need separate publisher approval. Don't install the test certificate
from the development workflow.

No physical print test, customer document, activation key, existing
printer configuration, signing private key or PFX is included.
Cloud activation and Kaspersky compatibility remain pending.
"@ | Set-Content (Join-Path $stage 'READ-ME-FIRST.txt') -Encoding UTF8
    $zip = Join-Path $temp 'KB-Smart-Print-Private-Signed-Candidate.zip'
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
    # Authenticated encryption: RSA-OAEP(SHA-256) wraps a random AES-256-GCM
    # key for the owner's ephemeral delivery key. Never upload a plaintext ZIP.
    $rsa = [System.Security.Cryptography.RSA]::Create()
    $parameters = [System.Security.Cryptography.RSAParameters]::new()
    $parameters.Modulus = [Convert]::FromBase64String($request.modulus)
    $parameters.Exponent = [Convert]::FromBase64String($request.exponent)
    $rsa.ImportParameters($parameters)
    if ($rsa.KeySize -lt 3072) { throw 'Transport key too short' }
    $aesKey = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
    $nonce = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(12)
    $tag = [byte[]]::new(16)
    $plain = [System.IO.File]::ReadAllBytes($zip)
    $cipher = [byte[]]::new($plain.Length)
    $aad = [System.Text.Encoding]::UTF8.GetBytes($request.requestId)
    $aes = [System.Security.Cryptography.AesGcm]::new($aesKey, 16)
    try {
        $aes.Encrypt($nonce, $plain, $cipher, $tag, $aad)
        $wrapped = $rsa.Encrypt($aesKey, [System.Security.Cryptography.RSAEncryptionPadding]::OaepSHA256)
        New-Item -ItemType Directory -Path $transport | Out-Null
        [System.IO.File]::WriteAllBytes((Join-Path $transport 'payload.enc'), $cipher)
        [System.IO.File]::WriteAllBytes((Join-Path $transport 'wrapped-key.bin'), $wrapped)
        [System.IO.File]::WriteAllBytes((Join-Path $transport 'nonce.bin'), $nonce)
        [System.IO.File]::WriteAllBytes((Join-Path $transport 'tag.bin'), $tag)
        $success = $true
    } finally {
        $aes.Dispose()
        $rsa.Dispose()
        [Array]::Clear($aesKey,0,$aesKey.Length)
        [Array]::Clear($plain,0,$plain.Length)
    }
    Write-Host 'Private signed candidate produced and encrypted for owner-only delivery.'
} finally {
    if ($cert) {
        $thumb = $cert.Thumbprint
        $path = "Cert:\LocalMachine\Root\$thumb"
        if (Test-Path $path) { Remove-Item $path -Force }
        $path = "Cert:\CurrentUser\My\$thumb"
        if (Test-Path $path) { Remove-Item $path -DeleteKey -Force }
        if (Test-Path $path) { throw 'Signing certificate cleanup failed' }
    }
    foreach ($path in @($temp,$payload,$setup,"$setup.sha256")) {
        if (Test-Path $path) { Remove-Item $path -Recurse -Force }
    }
    if (-not $success -and (Test-Path $transport)) { Remove-Item $transport -Recurse -Force }
}
