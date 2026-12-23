const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, dialog, globalShortcut } = require('electron');

const VIDEO_EXTS = new Set(['.mp4', '.webm']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const DEFAULT_HOTKEY = 'CommandOrControl+Shift+F';

const DEFAULT_BACKGROUND = {
  type: 'default',
  path: null,
  blur: 12,
  opacity: 85,
  videoMuted: true
};

let storagePath = null;
let store = null;
let registeredHotkey = '';
let hotkeyToggleCallback = null;

function getStoragePath() {
  if (!storagePath) {
    storagePath = path.join(app.getPath('userData'), 'settings.json');
  }
  return storagePath;
}

function clamp(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function writeAtomic(data) {
  const filePath = getStoragePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function normalizeBackground(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const type = ['default', 'image', 'video'].includes(src.type) ? src.type : 'default';
  const filePath = typeof src.path === 'string' && src.path.trim() ? src.path.trim() : null;
  return {
    type: filePath ? type : 'default',
    path: filePath,
    blur: clamp(src.blur, 0, 40, DEFAULT_BACKGROUND.blur),
    opacity: clamp(src.opacity, 0, 100, DEFAULT_BACKGROUND.opacity),
    videoMuted: true
  };
}

function ensureLoaded() {
  if (store) return store;

  const filePath = getStoragePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        store = {
          ...parsed,
          background: normalizeBackground(parsed.background),
          hotkey: typeof parsed.hotkey === 'string' ? parsed.hotkey : DEFAULT_HOTKEY,
          openAtLogin: typeof parsed.openAtLogin === 'boolean' ? parsed.openAtLogin : false
        };
        return store;
      }
    }
  } catch (err) {
    console.warn('[Settings] Failed to read settings.json, seeding defaults:', err.message);
  }

  store = {
    background: { ...DEFAULT_BACKGROUND },
    hotkey: DEFAULT_HOTKEY,
    openAtLogin: false
  };
  try {
    writeAtomic(store);
  } catch (err) {
    console.warn('[Settings] Failed to seed settings.json:', err.message);
  }
  return store;
}

function formatBackgroundResponse(bg) {
  let url = null;
  let exists = false;
  if (bg.path) {
    try {
      exists = fs.existsSync(bg.path);
      if (exists) {
        url = pathToFileURL(bg.path).href;
      }
    } catch {
      exists = false;
      url = null;
    }
  }
  return {
    type: exists ? bg.type : 'default',
    selectedType: bg.type,
    path: bg.path,
    name: bg.path ? path.basename(bg.path) : '',
    url,
    blur: bg.blur,
    opacity: bg.opacity,
    videoMuted: true
  };
}

function getOpenAtLogin() {
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return Boolean(ensureLoaded().openAtLogin);
  }
}

function getSettings() {
  const data = ensureLoaded();
  return {
    ok: true,
    background: formatBackgroundResponse(data.background),
    hotkey: typeof data.hotkey === 'string' ? data.hotkey : DEFAULT_HOTKEY,
    openAtLogin: getOpenAtLogin()
  };
}

function initHotkey(toggleCallback) {
  hotkeyToggleCallback = typeof toggleCallback === 'function' ? toggleCallback : null;
  const data = ensureLoaded();
  const combo = typeof data.hotkey === 'string' ? data.hotkey.trim() : DEFAULT_HOTKEY;
  if (!combo || !hotkeyToggleCallback) return false;

  try {
    const ok = globalShortcut.register(combo, hotkeyToggleCallback);
    if (ok) {
      registeredHotkey = combo;
      console.log(`[Settings] Registered global hotkey: ${combo}`);
      return true;
    }
    console.warn(`[Settings] Could not register hotkey: ${combo}`);
    return false;
  } catch (err) {
    console.warn(`[Settings] Invalid hotkey "${combo}":`, err.message);
    return false;
  }
}

function setHotkey(newHotkey) {
  const data = ensureLoaded();
  const combo = typeof newHotkey === 'string' ? newHotkey.trim() : '';
  const prevCombo = registeredHotkey;

  if (prevCombo) {
    try {
      globalShortcut.unregister(prevCombo);
    } catch {
      // Ignore unregister errors
    }
    registeredHotkey = '';
  }

  if (!combo) {
    data.hotkey = '';
    writeAtomic(data);
    return { ok: true, hotkey: '' };
  }

  let ok = false;
  try {
    ok = hotkeyToggleCallback ? globalShortcut.register(combo, hotkeyToggleCallback) : false;
  } catch (err) {
    if (prevCombo && hotkeyToggleCallback) {
      try {
        if (globalShortcut.register(prevCombo, hotkeyToggleCallback)) {
          registeredHotkey = prevCombo;
        }
      } catch {
        // Ignore rollback failure
      }
    }
    return { ok: false, error: `Invalid hotkey: ${err.message}`, hotkey: registeredHotkey };
  }

  if (!ok) {
    if (prevCombo && hotkeyToggleCallback) {
      try {
        if (globalShortcut.register(prevCombo, hotkeyToggleCallback)) {
          registeredHotkey = prevCombo;
        }
      } catch {
        // Ignore rollback failure
      }
    }
    return {
      ok: false,
      error: 'Shortcut is already in use by another app or invalid',
      hotkey: registeredHotkey
    };
  }

  registeredHotkey = combo;
  data.hotkey = combo;
  writeAtomic(data);
  return { ok: true, hotkey: combo };
}

function setOpenAtLogin(enabled) {
  const flag = Boolean(enabled);
  const data = ensureLoaded();
  try {
    app.setLoginItemSettings({ openAtLogin: flag });
  } catch (err) {
    return { ok: false, error: err.message, openAtLogin: getOpenAtLogin() };
  }
  data.openAtLogin = flag;
  writeAtomic(data);
  return { ok: true, openAtLogin: getOpenAtLogin() };
}

function updateBackground(patch) {
  const data = ensureLoaded();
  const next = normalizeBackground({
    ...data.background,
    ...(patch && typeof patch === 'object' ? patch : {})
  });
  data.background = next;
  writeAtomic(data);
  return {
    ok: true,
    background: formatBackgroundResponse(data.background)
  };
}

function resetBackground() {
  const data = ensureLoaded();
  data.background = { ...DEFAULT_BACKGROUND };
  writeAtomic(data);
  return {
    ok: true,
    background: formatBackgroundResponse(data.background)
  };
}

async function pickBackgroundMedia() {
  const result = await dialog.showOpenDialog({
    title: 'Select Background Image or Video',
    filters: [
      { name: 'Images & Videos', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: 'Videos', extensions: ['mp4', 'webm'] }
    ],
    properties: ['openFile']
  });

  if (result.canceled || !result.filePaths.length) {
    return { ok: false, canceled: true };
  }

  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  let type = 'image';
  if (VIDEO_EXTS.has(ext)) {
    type = 'video';
  } else if (!IMAGE_EXTS.has(ext)) {
    return { ok: false, message: 'Unsupported media format. Choose PNG, JPG, WEBP, GIF, MP4, or WEBM.' };
  }

  return updateBackground({ type, path: filePath });
}

module.exports = {
  getSettings,
  updateBackground,
  resetBackground,
  pickBackgroundMedia,
  initHotkey,
  setHotkey,
  setOpenAtLogin
};
