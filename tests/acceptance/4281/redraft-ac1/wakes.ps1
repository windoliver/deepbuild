param([int]$ProcessId, [double]$Seconds)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Wakes {
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int infoClass, IntPtr info, int length, out int returned);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfoW(IntPtr monitor, ref MonitorInfo info);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string device, int mode, ref DevMode devMode);
  [DllImport("kernel32.dll")] static extern IntPtr OpenThread(uint access, bool inherit, uint tid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern int GetThreadDescription(IntPtr thread, out IntPtr description);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct MonitorInfo { public int cbSize; public int l, t, r, b, wl, wt, wr, wb; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string device; }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DevMode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public int dmFields;
    public int dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels; public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
  }

  public static int RefreshHz(int pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hwnd, _) => { uint owner; GetWindowThreadProcessId(hwnd, out owner); if (owner == (uint)pid && IsWindowVisible(hwnd)) { found = hwnd; return false; } return true; }, IntPtr.Zero);
    if (found == IntPtr.Zero) return 0;
    MonitorInfo info = new MonitorInfo(); info.cbSize = Marshal.SizeOf(typeof(MonitorInfo));
    if (!GetMonitorInfoW(MonitorFromWindow(found, 2), ref info)) return -1;
    DevMode mode = new DevMode(); mode.dmSize = (short)Marshal.SizeOf(typeof(DevMode));
    if (!EnumDisplaySettingsW(info.device, -1, ref mode)) return -1;
    return mode.dmDisplayFrequency;
  }

  public static string Name(uint tid) {
    IntPtr thread = OpenThread(0x0800, false, tid);
    if (thread == IntPtr.Zero) return "";
    IntPtr text;
    string name = GetThreadDescription(thread, out text) >= 0 ? Marshal.PtrToStringUni(text) : "";
    if (text != IntPtr.Zero) LocalFree(text);
    CloseHandle(thread);
    return name ?? "";
  }

  public static Dictionary<long, long> Switches(int pid) {
    int size = 1 << 22;
    while (true) {
      IntPtr buffer = Marshal.AllocHGlobal(size);
      try {
        int returned;
        int status = NtQuerySystemInformation(5, buffer, size, out returned);
        if (status == unchecked((int)0xC0000004)) { size = Math.Max(size * 2, returned + 65536); continue; }
        if (status != 0) throw new Exception("NtQuerySystemInformation status " + status);
        Dictionary<long, long> threads = new Dictionary<long, long>();
        long offset = 0;
        while (true) {
          IntPtr entry = new IntPtr(buffer.ToInt64() + offset);
          int next = Marshal.ReadInt32(entry, 0);
          int count = Marshal.ReadInt32(entry, 4);
          if (Marshal.ReadIntPtr(entry, 80).ToInt64() == pid) {
            for (int i = 0; i < count; i++) {
              IntPtr thread = new IntPtr(entry.ToInt64() + 256 + i * 80);
              threads[Marshal.ReadIntPtr(thread, 48).ToInt64()] = (uint)Marshal.ReadInt32(thread, 64);
            }
            return threads;
          }
          if (next == 0) return null;
          offset += next;
        }
      } finally { Marshal.FreeHGlobal(buffer); }
    }
  }
}
'@
$hz = [Wakes]::RefreshHz($ProcessId)
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$before = [Wakes]::Switches($ProcessId)
if ($null -eq $before) { throw "no process $ProcessId" }
Start-Sleep -Milliseconds ([int]($Seconds * 1000))
$after = [Wakes]::Switches($ProcessId)
$held = $clock.Elapsed.TotalSeconds
if ($null -eq $after) { throw "process $ProcessId ended in the hold" }
$threads = foreach ($tid in $after.Keys) {
  $from = if ($before.ContainsKey($tid)) { $before[$tid] } else { 0 }
  [pscustomobject]@{ tid = $tid; name = [Wakes]::Name([uint32]$tid); wakes = $after[$tid] - $from }
}
[pscustomobject]@{ refresh_hz = $hz; seconds = $held; threads = @($threads) } | ConvertTo-Json -Compress -Depth 4
