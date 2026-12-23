const { execFile } = require('node:child_process');

function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 2500, maxBuffer: 1024 * 64 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
          return;
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

async function isForegroundWindowFullscreen() {
  const ownPid = process.pid;
  const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Win32Fs {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
}
"@
$hwnd = [Win32Fs]::GetForegroundWindow()
if ($hwnd -eq [IntPtr]::Zero) { 'false'; exit 0 }
$cls = New-Object System.Text.StringBuilder 256
[void][Win32Fs]::GetClassName($hwnd, $cls, $cls.Capacity)
$className = $cls.ToString()
if ($className -eq 'Progman' -or $className -eq 'WorkerW' -or $className -eq 'Shell_TrayWnd') {
  'false'; exit 0
}
[uint32]$fgPid = 0
[void][Win32Fs]::GetWindowThreadProcessId($hwnd, [ref]$fgPid)
if ($fgPid -eq ${ownPid}) {
  'false'; exit 0
}
$rect = New-Object Win32Fs+RECT
if (-not [Win32Fs]::GetWindowRect($hwnd, [ref]$rect)) {
  'false'; exit 0
}
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$isFull = ($rect.Left -le $bounds.Left) -and ($rect.Top -le $bounds.Top) -and ($rect.Right -ge $bounds.Right) -and ($rect.Bottom -ge $bounds.Bottom) -and (($rect.Right - $rect.Left) -gt 0) -and (($rect.Bottom - $rect.Top) -gt 0)
if ($isFull) { 'true' } else { 'false' }
`.trim();

  try {
    const out = await runPowerShell(script);
    return out === 'true';
  } catch (err) {
    console.warn('[Fullscreen] Detection failed, assuming false:', err.message);
    return false;
  }
}

let cachedFullscreen = false;
let cacheTimer = null;
let refreshInFlight = false;

async function refreshFullscreenCache() {
  if (refreshInFlight) return cachedFullscreen;
  refreshInFlight = true;
  try {
    cachedFullscreen = await isForegroundWindowFullscreen();
  } finally {
    refreshInFlight = false;
  }
  return cachedFullscreen;
}

function startFullscreenCache(intervalMs = 1200) {
  if (cacheTimer) return;
  refreshFullscreenCache();
  cacheTimer = setInterval(refreshFullscreenCache, intervalMs);
}

function stopFullscreenCache() {
  if (cacheTimer) {
    clearInterval(cacheTimer);
    cacheTimer = null;
  }
}

function getCachedFullscreen() {
  return cachedFullscreen;
}

module.exports = {
  isForegroundWindowFullscreen,
  startFullscreenCache,
  stopFullscreenCache,
  getCachedFullscreen
};
