param([Parameter(Mandatory = $true)][ValidateSet('enroll', 'sign')][string]$Mode)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.KeyCredentialManager, Windows.Security.Credentials, ContentType = WindowsRuntime]
$null = [Windows.Security.Cryptography.CryptographicBuffer, Windows.Security.Cryptography, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1

function Wait-For($operation, [type]$result) {
  $task = $asTask.MakeGenericMethod($result).Invoke($null, @($operation))
  $task.Wait() | Out-Null
  $task.Result
}

function ConvertTo-Base64Url([byte[]]$bytes) {
  [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Read-Buffer($buffer) {
  [byte[]]$bytes = $null
  [Windows.Security.Cryptography.CryptographicBuffer]::CopyToByteArray($buffer, [ref]$bytes)
  $bytes
}

function Write-Reply($reply) {
  [Console]::Out.WriteLine(($reply | ConvertTo-Json -Compress))
}

$status = [Windows.Security.Credentials.KeyCredentialStatus]
$digest = [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes(([string]$env:DEEP_CONFIRM_KEY).ToLowerInvariant()))
$name = 'DeepBuild-' + (($digest[0..7] | ForEach-Object { $_.ToString('x2') }) -join '')

try {
  if ($Mode -eq 'enroll') {
    $made = Wait-For ([Windows.Security.Credentials.KeyCredentialManager]::RequestCreateAsync($name, [Windows.Security.Credentials.KeyCredentialCreationOption]::ReplaceExisting)) ([Windows.Security.Credentials.KeyCredentialRetrievalResult])
    if ($made.Status -eq $status::UserCanceled) { Write-Reply @{ error = 'cancelled' }; exit 0 }
    if ($made.Status -ne $status::Success) { Write-Reply @{ error = "Windows Hello made no key: $($made.Status)" }; exit 0 }
    Write-Reply @{ public_key = (ConvertTo-Base64Url (Read-Buffer $made.Credential.RetrievePublicKey())) }
    exit 0
  }
  $sent = New-Object System.IO.MemoryStream
  [Console]::OpenStandardInput().CopyTo($sent)
  [byte[]]$challenge = $sent.ToArray()
  if ($challenge.Length -gt 0 -and $challenge[$challenge.Length - 1] -eq 10) { $challenge = $challenge[0..($challenge.Length - 2)] }
  $opened = Wait-For ([Windows.Security.Credentials.KeyCredentialManager]::OpenAsync($name)) ([Windows.Security.Credentials.KeyCredentialRetrievalResult])
  if ($opened.Status -ne $status::Success) { Write-Reply @{ error = "Windows Hello holds no key for DeepBuild here: $($opened.Status)" }; exit 0 }
  $signed = Wait-For ($opened.Credential.RequestSignAsync([Windows.Security.Cryptography.CryptographicBuffer]::CreateFromByteArray($challenge))) ([Windows.Security.Credentials.KeyCredentialOperationResult])
  if ($signed.Status -eq $status::UserCanceled) { Write-Reply @{ error = 'cancelled' }; exit 0 }
  if ($signed.Status -ne $status::Success) { Write-Reply @{ error = "Windows Hello signed nothing: $($signed.Status)" }; exit 0 }
  Write-Reply @{ signature = (ConvertTo-Base64Url (Read-Buffer $signed.Result)) }
} catch {
  Write-Reply @{ error = $_.Exception.Message }
}
