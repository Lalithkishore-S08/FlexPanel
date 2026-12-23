const { execFile } = require('node:child_process');

const WINRT_PRELUDE = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$session = $mgr.GetCurrentSession()
`.trim();

function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 4000, maxBuffer: 1024 * 256 },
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

function formatAppName(appId) {
  if (!appId || typeof appId !== 'string') return '';
  const cleaned = appId.split('!')[0].replace(/\.exe$/i, '');
  const parts = cleaned.split('.');
  return parts[parts.length - 1] || cleaned;
}

let pendingStatePromise = null;

async function getNowPlaying() {
  if (pendingStatePromise) return pendingStatePromise;

  const script = `
${WINRT_PRELUDE}
if (-not $session) {
  @{ hasMedia = $false } | ConvertTo-Json -Compress
  exit 0
}
$props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
$playback = $session.GetPlaybackInfo()
$timeline = $session.GetTimelineProperties()
$durMs = [math]::Max(0, [math]::Round(($timeline.EndTime - $timeline.StartTime).TotalMilliseconds))
$posMs = [math]::Max(0, [math]::Round(($timeline.Position - $timeline.StartTime).TotalMilliseconds))
if ($durMs -gt 0 -and $posMs -gt $durMs) { $posMs = $durMs }
$canSeek = ($durMs -gt 0 -and [bool]$playback.Controls.IsPlaybackPositionEnabled)
@{
  hasMedia = $true
  title = [string]$props.Title
  artist = [string]$props.Artist
  album = [string]$props.AlbumTitle
  app = [string]$session.SourceAppUserModelId
  isPlaying = ($playback.PlaybackStatus.ToString() -eq 'Playing')
  positionMs = $posMs
  durationMs = $durMs
  canSeek = $canSeek
} | ConvertTo-Json -Compress
`.trim();

  pendingStatePromise = (async () => {
    try {
      const out = await runPowerShell(script);
      if (!out) return { hasMedia: false };
      const data = JSON.parse(out);
      if (!data.hasMedia) return { hasMedia: false };
      return {
        hasMedia: true,
        title: data.title || 'Unknown Title',
        artist: data.artist || '',
        album: data.album || '',
        app: formatAppName(data.app),
        isPlaying: Boolean(data.isPlaying),
        positionMs: Number(data.positionMs) || 0,
        durationMs: Number(data.durationMs) || 0,
        canSeek: Boolean(data.canSeek)
      };
    } catch (err) {
      console.warn('[Media] getNowPlaying error:', err.message);
      return { hasMedia: false };
    } finally {
      pendingStatePromise = null;
    }
  })();

  return pendingStatePromise;
}

async function controlMedia(action) {
  const methodMap = {
    playPause: 'TryTogglePlayPauseAsync',
    next: 'TrySkipNextAsync',
    previous: 'TrySkipPreviousAsync'
  };
  const method = methodMap[action];
  if (!method) {
    return { ok: false, message: `Unsupported media action: ${action}` };
  }

  const script = `
${WINRT_PRELUDE}
if (-not $session) {
  @{ ok = $false; hasMedia = $false } | ConvertTo-Json -Compress
  exit 0
}
$result = Await ($session.${method}()) ([bool])
@{ ok = [bool]$result; hasMedia = $true } | ConvertTo-Json -Compress
`.trim();

  try {
    const out = await runPowerShell(script);
    return out ? JSON.parse(out) : { ok: false };
  } catch (err) {
    console.warn(`[Media] controlMedia(${action}) error:`, err.message);
    return { ok: false, message: err.message };
  }
}

async function seekMedia(positionMs) {
  const targetMs = Math.max(0, Math.round(Number(positionMs) || 0));
  const script = `
${WINRT_PRELUDE}
if (-not $session) {
  @{ ok = $false; reason = 'no-session' } | ConvertTo-Json -Compress
  exit 0
}
$playback = $session.GetPlaybackInfo()
$timeline = $session.GetTimelineProperties()
$durMs = [math]::Round(($timeline.EndTime - $timeline.StartTime).TotalMilliseconds)
if ($durMs -le 0 -or -not $playback.Controls.IsPlaybackPositionEnabled) {
  @{ ok = $false; reason = 'seek-unsupported' } | ConvertTo-Json -Compress
  exit 0
}
$clampedMs = [math]::Min([math]::Max(0, ${targetMs}), $durMs)
$ticks = [int64]($timeline.StartTime.Ticks + ($clampedMs * 10000))
$result = Await ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
@{ ok = [bool]$result; positionMs = $clampedMs } | ConvertTo-Json -Compress
`.trim();

  try {
    const out = await runPowerShell(script);
    return out ? JSON.parse(out) : { ok: false };
  } catch (err) {
    console.warn('[Media] seekMedia error:', err.message);
    return { ok: false, message: err.message };
  }
}

module.exports = {
  getNowPlaying,
  controlMedia,
  seekMedia
};
