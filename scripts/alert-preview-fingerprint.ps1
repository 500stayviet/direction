# Run locally in a private PowerShell session. No network, file or environment access.
$ErrorActionPreference = 'Stop'
function Read-AlertTrialInput([string]$Prompt) {
    $value = Read-Host -Prompt $Prompt -AsSecureString
    try {
        $plain = [System.Net.NetworkCredential]::new('', $value).Password
        if ([string]::IsNullOrWhiteSpace($plain) -or $plain.Trim() -ne $plain -or $plain -match '[\r\n]') {
            throw 'Empty input or unexpected whitespace. Start again.'
        }
        return $plain
    } finally {
        $plain = $null
        $value.Dispose()
    }
}
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
    $url = Read-Host -Prompt 'Approved QA Supabase URL (no trailing slash)'
    if ($url -cnotmatch '^https://[a-z0-9]{20}\.supabase\.co$') { throw 'Check QA URL' }
    $values = @(
        $url
        Read-AlertTrialInput 'QA Supabase browser key'
        Read-AlertTrialInput 'QA Supabase server key'
        Read-AlertTrialInput 'QA VAPID public key'
        Read-AlertTrialInput 'QA VAPID private key'
    )
    $bytes = [Text.Encoding]::UTF8.GetBytes(($values -join "`n"))
    [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
} finally {
    if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
    $values = $null
    $sha.Dispose()
}
