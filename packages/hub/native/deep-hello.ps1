param([Parameter(Mandatory = $true)][ValidateSet('enroll', 'sign')][string]$Mode)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

public static class DeepHello {
  [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] static extern int NCryptOpenStorageProvider(out IntPtr provider, string name, int flags);
  [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] static extern int NCryptCreatePersistedKey(IntPtr provider, out IntPtr key, string algorithm, string name, int spec, int flags);
  [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] static extern int NCryptOpenKey(IntPtr provider, out IntPtr key, string name, int spec, int flags);
  [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] static extern int NCryptSetProperty(IntPtr handle, string property, byte[] value, int size, int flags);
  [DllImport("ncrypt.dll")] static extern int NCryptFinalizeKey(IntPtr key, int flags);
  [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] static extern int NCryptExportKey(IntPtr key, IntPtr wrapping, string type, IntPtr parameters, byte[] output, int size, out int written, int flags);
  [DllImport("ncrypt.dll")] static extern int NCryptSignHash(IntPtr key, ref Padding padding, byte[] hash, int hashSize, byte[] signature, int size, out int written, int flags);
  [DllImport("ncrypt.dll")] static extern int NCryptFreeObject(IntPtr handle);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Padding { public string Algorithm; }

  public class Failed : Exception {
    public Failed(string step, int status) : base(step + " failed") { HResult = status; }
  }

  const string Provider = "Microsoft Passport Key Storage Provider";
  const int OverwriteExistingKey = 0x80, AllowDecrypt = 1, AllowSigning = 2, AuthMandatory = 1, PadPkcs1 = 2;

  static void Check(string step, int status) { if (status != 0) throw new Failed(step, status); }

  static void Set(IntPtr handle, string property, byte[] value) { Check(property, NCryptSetProperty(handle, property, value, value.Length, 0)); }

  static void Ask(IntPtr handle, string words) {
    IntPtr window = GetForegroundWindow();
    Set(handle, "HWND Handle", IntPtr.Size == 8 ? BitConverter.GetBytes(window.ToInt64()) : BitConverter.GetBytes(window.ToInt32()));
    Set(handle, "Use Context", Encoding.Unicode.GetBytes(words + "\0"));
  }

  static IntPtr Open() {
    IntPtr provider;
    Check("opening Windows Hello's key storage", NCryptOpenStorageProvider(out provider, Provider, 0));
    return provider;
  }

  static byte[] Join(params byte[][] parts) {
    int length = 0;
    foreach (byte[] part in parts) length += part.Length;
    byte[] joined = new byte[length];
    int at = 0;
    foreach (byte[] part in parts) { Buffer.BlockCopy(part, 0, joined, at, part.Length); at += part.Length; }
    return joined;
  }

  static byte[] Der(byte tag, byte[] body) {
    int n = body.Length;
    byte[] size = n < 128 ? new byte[] { (byte)n } : n < 256 ? new byte[] { 0x81, (byte)n } : new byte[] { 0x82, (byte)(n >> 8), (byte)n };
    return Join(new byte[] { tag }, size, body);
  }

  static byte[] Integer(byte[] value) { return Der(2, value[0] >= 128 ? Join(new byte[] { 0 }, value) : value); }

  static byte[] Slice(byte[] bytes, int at, int length) {
    byte[] part = new byte[length];
    Buffer.BlockCopy(bytes, at, part, 0, length);
    return part;
  }

  static byte[] PublicKeyInfo(IntPtr key) {
    int written;
    Check("reading the key's size", NCryptExportKey(key, IntPtr.Zero, "RSAPUBLICBLOB", IntPtr.Zero, null, 0, out written, 0));
    byte[] blob = new byte[written];
    Check("reading the public key", NCryptExportKey(key, IntPtr.Zero, "RSAPUBLICBLOB", IntPtr.Zero, blob, blob.Length, out written, 0));
    int exponent = BitConverter.ToInt32(blob, 8), modulus = BitConverter.ToInt32(blob, 12);
    byte[] rsaEncryption = { 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00 };
    byte[] point = Der(0x30, Join(Integer(Slice(blob, 24 + exponent, modulus)), Integer(Slice(blob, 24, exponent))));
    return Der(0x30, Join(rsaEncryption, Der(0x03, Join(new byte[] { 0 }, point))));
  }

  public static byte[] Enroll(string name, string words) {
    IntPtr provider = Open(), key = IntPtr.Zero;
    try {
      Check("making the key", NCryptCreatePersistedKey(provider, out key, "RSA", name, 0, OverwriteExistingKey));
      Set(key, "Length", BitConverter.GetBytes(2048));
      Set(key, "Key Usage", BitConverter.GetBytes(AllowDecrypt | AllowSigning));
      Set(key, "NgcCacheType", BitConverter.GetBytes(AuthMandatory));
      Ask(key, words);
      Check("making the key", NCryptFinalizeKey(key, 0));
      return PublicKeyInfo(key);
    } finally {
      if (key != IntPtr.Zero) NCryptFreeObject(key);
      NCryptFreeObject(provider);
    }
  }

  public static byte[] Sign(string name, string words, byte[] challenge) {
    IntPtr provider = Open(), key = IntPtr.Zero;
    try {
      Ask(provider, words);
      Check("opening the key", NCryptOpenKey(provider, out key, name, 0, 0));
      Ask(key, words);
      Set(key, "PinCacheIsGestureRequired", BitConverter.GetBytes(1));
      byte[] hash = SHA256.Create().ComputeHash(challenge);
      Padding padding = new Padding { Algorithm = "SHA256" };
      int written;
      Check("signing", NCryptSignHash(key, ref padding, hash, hash.Length, null, 0, out written, PadPkcs1));
      byte[] signature = new byte[written];
      Check("signing", NCryptSignHash(key, ref padding, hash, hash.Length, signature, signature.Length, out written, PadPkcs1));
      return signature;
    } finally {
      if (key != IntPtr.Zero) NCryptFreeObject(key);
      NCryptFreeObject(provider);
    }
  }
}
'@

function ConvertTo-Base64Url([byte[]]$bytes) {
  [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Write-Reply($reply) {
  [Console]::Out.WriteLine(($reply | ConvertTo-Json -Compress))
}

$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$digest = [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes(([string]$env:DEEP_CONFIRM_KEY).ToLowerInvariant()))
$name = "$sid//DeepBuild//DeepBuild-" + (($digest[0..7] | ForEach-Object { $_.ToString('x2') }) -join '')

try {
  $sent = New-Object System.IO.MemoryStream
  [Console]::OpenStandardInput().CopyTo($sent)
  [byte[]]$line = $sent.ToArray()
  if ($line.Length -gt 0 -and $line[$line.Length - 1] -eq 10) { $line = $line[0..($line.Length - 2)] }
  $words = [string](([System.Text.Encoding]::UTF8.GetString($line) | ConvertFrom-Json).words)
  if (-not $words) { Write-Reply @{ error = 'no words on stdin to show at the prompt' }; exit 0 }
  if ($Mode -eq 'enroll') { Write-Reply @{ public_key = (ConvertTo-Base64Url ([DeepHello]::Enroll($name, $words))) } }
  else { Write-Reply @{ signature = (ConvertTo-Base64Url ([DeepHello]::Sign($name, $words, $line))) } }
} catch {
  $failure = $_.Exception
  while ($failure.InnerException) { $failure = $failure.InnerException }
  $status = '{0:x8}' -f $failure.HResult
  if ($status -in '80090036', '800704c7') { Write-Reply @{ error = 'cancelled' } }
  elseif ($status -in '8009000d', '80090016') { Write-Reply @{ error = 'Windows Hello holds no key for DeepBuild here' } }
  else { Write-Reply @{ error = "$($failure.Message) (0x$status)" } }
}
