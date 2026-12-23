const fs = require('node:fs');
const path = require('node:path');
const { app, clipboard, dialog, nativeImage, shell } = require('electron');

const MAX_ITEMS = 10;
const POLL_INTERVAL_MS = 750;

const DEFAULT_ITEMS = [
  { id: 'qs-1', kind: 'file', name: 'Image.png', size: '2.4 MB', ext: 'PNG', type: 'PNG', pinned: false, createdAt: 4 },
  { id: 'qs-2', kind: 'file', name: 'Report.pdf', size: '1.8 MB', ext: 'PDF', type: 'PDF', pinned: true, createdAt: 3 },
  { id: 'qs-3', kind: 'file', name: 'Notes.txt', size: '12 KB', ext: 'TXT', type: 'TXT', pinned: false, createdAt: 2 },
  { id: 'qs-4', kind: 'file', name: 'Diagram.png', size: '1.1 MB', ext: 'PNG', type: 'PNG', pinned: false, createdAt: 1 }
];

let items = [];
let storagePath = null;
let pollTimer = null;
let lastSeenText = '';
let suppressedText = null;
let onUpdateCallback = null;
let fallbackDragIcon = null;

function getFallbackDragIcon() {
  if (!fallbackDragIcon) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <rect x="4" y="2" width="24" height="28" rx="4" fill="#1e293b" stroke="#93c5fd" stroke-width="2"/>
        <path d="M10 12h12M10 17h12M10 22h8" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `.trim();
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    fallbackDragIcon = nativeImage.createFromDataURL(dataUrl).resize({ width: 32, height: 32 });
  }
  return fallbackDragIcon;
}

function getStoragePath() {
  if (!storagePath) {
    storagePath = path.join(app.getPath('userData'), 'quick-share.json');
  }
  return storagePath;
}

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function sortItems() {
  items.sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
  });
}

function loadFromDisk() {
  const filePath = getStoragePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        items = parsed.slice(0, MAX_ITEMS);
        sortItems();
        return;
      }
    }
  } catch (err) {
    console.warn('[QuickShare] Failed to load persisted items:', err.message);
  }
  items = DEFAULT_ITEMS.map((item) => ({ ...item }));
  sortItems();
  saveToDisk();
}

function saveToDisk() {
  const filePath = getStoragePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(items, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.warn('[QuickShare] Failed to save items:', err.message);
  }
}

function emitUpdate() {
  if (typeof onUpdateCallback === 'function') {
    onUpdateCallback(list());
  }
}

function pauseNextClipboardCapture(text) {
  suppressedText = typeof text === 'string' ? text : null;
}

function enforceMaxItems() {
  while (items.length > MAX_ITEMS) {
    let evictIndex = -1;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (!items[i].pinned) {
        evictIndex = i;
        break;
      }
    }
    if (evictIndex === -1) {
      break;
    }
    items.splice(evictIndex, 1);
  }
}

function captureClipboardText(text) {
  if (typeof text !== 'string' || !text.trim()) return;

  const latestUnpinned = items.find((item) => !item.pinned);
  if (latestUnpinned && latestUnpinned.kind === 'text' && latestUnpinned.text === text) {
    return;
  }

  const existingIdx = items.findIndex((item) => item.kind === 'text' && item.text === text);
  if (existingIdx !== -1) {
    if (items[existingIdx].pinned) {
      return;
    }
    items[existingIdx].createdAt = Date.now();
    sortItems();
    saveToDisk();
    emitUpdate();
    return;
  }

  const pinnedCount = items.filter((item) => item.pinned).length;
  if (pinnedCount >= MAX_ITEMS) {
    return;
  }

  const entry = {
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'text',
    text,
    preview: text.replace(/\s+/g, ' ').trim().slice(0, 140),
    createdAt: Date.now(),
    pinned: false
  };

  items.unshift(entry);
  sortItems();
  enforceMaxItems();
  saveToDisk();
  emitUpdate();
}

function pollClipboard() {
  try {
    const currentText = clipboard.readText() || '';
    if (currentText === lastSeenText) return;

    lastSeenText = currentText;

    if (suppressedText !== null && currentText === suppressedText) {
      suppressedText = null;
      return;
    }

    captureClipboardText(currentText);
  } catch (err) {
    console.warn('[QuickShare] Clipboard poll error:', err.message);
  }
}

function init({ onUpdate } = {}) {
  onUpdateCallback = onUpdate || null;
  loadFromDisk();

  try {
    lastSeenText = clipboard.readText() || '';
  } catch {
    lastSeenText = '';
  }

  if (!pollTimer) {
    pollTimer = setInterval(pollClipboard, POLL_INTERVAL_MS);
  }
}

function stopWatcher() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function list() {
  sortItems();
  return { ok: true, maxItems: MAX_ITEMS, items: items.map((item) => ({ ...item })) };
}

function addFiles(filePaths) {
  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    return { ok: false, message: 'No files provided' };
  }

  let addedCount = 0;
  const now = Date.now();

  filePaths.forEach((rawPath, offset) => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return;
    const resolved = path.resolve(rawPath);

    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      return;
    }

    const existing = items.find((entry) => entry.kind === 'file' && entry.path === resolved);
    if (existing) {
      if (!existing.pinned) {
        existing.createdAt = now + offset;
        existing.addedAt = now + offset;
      }
      addedCount += 1;
      return;
    }

    const pinnedCount = items.filter((entry) => entry.pinned).length;
    if (pinnedCount >= MAX_ITEMS) {
      return;
    }

    const ext = stat.isDirectory()
      ? 'DIR'
      : (path.extname(resolved).slice(1) || 'FILE').toUpperCase().slice(0, 6);

    items.unshift({
      id: `file-${now}-${offset}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'file',
      name: path.basename(resolved),
      path: resolved,
      size: stat.isDirectory() ? 'Folder' : formatBytes(stat.size),
      ext,
      type: ext,
      pinned: false,
      addedAt: now + offset,
      createdAt: now + offset
    });
    addedCount += 1;
  });

  if (addedCount === 0) {
    return { ok: false, message: 'Could not add files (shelf may be full of pinned items)' };
  }

  sortItems();
  enforceMaxItems();
  saveToDisk();
  emitUpdate();
  return { ok: true, addedCount, ...list() };
}

async function pickFiles() {
  const result = await dialog.showOpenDialog({
    title: 'Add files to Quick Share',
    properties: ['openFile', 'multiSelections']
  });
  if (result.canceled || !result.filePaths.length) {
    return { ok: false, canceled: true };
  }
  return addFiles(result.filePaths);
}

function copyText(id) {
  const item = items.find((entry) => entry.id === id && entry.kind === 'text');
  if (!item) {
    return { ok: false, message: 'Clipboard item not found' };
  }
  pauseNextClipboardCapture(item.text);
  clipboard.writeText(item.text);
  lastSeenText = item.text;
  return { ok: true, message: 'Copied to clipboard' };
}

function togglePin(id) {
  const item = items.find((entry) => entry.id === id);
  if (!item) {
    return { ok: false, message: 'Item not found' };
  }
  item.pinned = !item.pinned;
  sortItems();
  saveToDisk();
  return { ok: true, ...list() };
}

function remove(id) {
  const prevLen = items.length;
  items = items.filter((entry) => entry.id !== id);
  if (items.length === prevLen) {
    return { ok: false, message: 'Item not found' };
  }
  saveToDisk();
  return { ok: true, ...list() };
}

async function openFile(id) {
  const item = items.find((entry) => entry.id === id);
  if (!item) {
    return { ok: false, message: 'Item not found' };
  }
  if (!item.path) {
    return { ok: false, message: `Placeholder item (${item.name}) — drop a real file to open` };
  }
  if (!fs.existsSync(item.path)) {
    return { ok: false, message: `File missing: ${item.name}` };
  }

  const errMsg = await shell.openPath(item.path);
  if (errMsg) {
    shell.showItemInFolder(item.path);
    return { ok: true, message: `Revealed ${item.name} in folder` };
  }
  return { ok: true, message: `Opened ${item.name}` };
}

async function startDrag(sender, filePath) {
  if (!sender || typeof filePath !== 'string' || !filePath.trim()) return;
  if (!fs.existsSync(filePath)) return;

  let icon = null;
  try {
    icon = await app.getFileIcon(filePath, { size: 'normal' });
  } catch {
    icon = null;
  }

  if (!icon || icon.isEmpty()) {
    icon = getFallbackDragIcon();
  }

  sender.startDrag({
    file: filePath,
    icon
  });
}

module.exports = {
  MAX_ITEMS,
  init,
  stopWatcher,
  pauseNextClipboardCapture,
  list,
  getItems: list,
  addFiles,
  pickFiles,
  copyText,
  togglePin,
  remove,
  removeFile: remove,
  openFile,
  openItem: openFile,
  startDrag
};
