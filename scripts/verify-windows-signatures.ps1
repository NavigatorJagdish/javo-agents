<# Verify the publisher and timestamp on finished Windows release executables. #>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [ValidateNotNullOrEmpty()]
    [string[]]$Files,

    [Parameter(Mandatory=$true)]
    [ValidateNotNullOrEmpty()]
    [string]$PublisherSubject,

    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string]$CertificateThumbprint
)

$ErrorActionPreference = 'Stop'

foreach ($file in $Files) {
    $path = (Resolve-Path -LiteralPath $file).Path
    $name = Split-Path -Leaf $path
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate) {
        throw "$name has no valid Authenticode signature ($($signature.Status))."
    }
    if ($signature.SignerCertificate.Subject -cne $PublisherSubject) {
        throw "$name was signed by an unexpected publisher."
    }
    if ($CertificateThumbprint -and $signature.SignerCertificate.Thumbprint -ine $CertificateThumbprint) {
        throw "$name was signed by an unexpected certificate."
    }
    if (-not $signature.TimeStamperCertificate) {
        throw "$name has no signature timestamp."
    }
    Write-Output "Verified Authenticode signature and timestamp for $name"
}
