const fs = require('node:fs');
const path = require('node:path');
const { app, dialog, shell } = require('electron');

const DEFAULT_DATA = {
  tiles: [
    { id: 'qa-1', label: 'VS Code', icon: 'VS', kind: 'app', target: '', empty: false },
    { id: 'qa-2', label: 'Projects', icon: 'DIR', kind: 'folder', target: '', empty: false },
    { id: 'qa-3', label: 'Notes.txt', icon: 'TXT', kind: 'file', target: '', empty: false },
    { id: 'qa-4', label: 'Browser', icon: 'WEB', kind: 'app', target: '', empty: false },
    { id: 'qa-5', label: 'GitHub', icon: 'GH', kind: 'url', target: '', empty: false },
    { id: 'qa-6', label: 'Image.png', icon: 'IMG', kind: 'file', target: '', empty: false },
    { id: 'qa-7', label: 'Downloads', icon: 'DIR', kind: 'folder', target: '', empty: false },
    { id: 'qa-8', label: 'Terminal', icon: '>_', kind: 'app', target: '', empty: false },
    { id: 'qa-9', label: 'Report.pdf', icon: 'PDF', kind: 'file', target: '', empty: false }
  ],
  contacts: [
    { id: 'c-1', name: 'Aaryan', initials: 'A', phone: '+910000000001' },
    { id: 'c-2', name: 'Mom', initials: 'M', phone: '+910000000002' }
  ]
};

let storagePath = null;
let store = null;

function getStoragePath() {
  if (!storagePath) {
    storagePath = path.join(app.getPath('userData'), 'quick-access.json');
  }
  return storagePath;
}

function computeInitials(name, explicitInitials) {
  const custom = typeof explicitInitials === 'string' ? explicitInitials.trim() : '';
  if (custom) {
    return custom.slice(0, 2).toUpperCase();
  }
  const words = (typeof name === 'string' ? name : '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function writeAtomic(data) {
  const filePath = getStoragePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function normalizeTiles(rawTiles) {
  const byId = new Map();
  if (Array.isArray(rawTiles)) {
    rawTiles.forEach((t) => {
      if (t && typeof t.id === 'string') byId.set(t.id, t);
    });
  }
  return DEFAULT_DATA.tiles.map((def) => {
    const existing = byId.get(def.id);
    if (!existing) return { ...def };
    const isEmpty = Boolean(existing.empty) || existing.kind === 'empty';
    return {
      id: def.id,
      label: isEmpty ? '' : (typeof existing.label === 'string' ? existing.label : def.label),
      icon: isEmpty ? '+' : (typeof existing.icon === 'string' && existing.icon ? existing.icon : def.icon),
      kind: isEmpty ? 'empty' : (existing.kind || def.kind),
      target: typeof existing.target === 'string' ? existing.target : '',
      empty: isEmpty
    };
  });
}

function ensureLoaded() {
  if (store) return store;

  const filePath = getStoragePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && Array.isArray(parsed.tiles) && Array.isArray(parsed.contacts)) {
        store = {
          tiles: normalizeTiles(parsed.tiles),
          contacts: parsed.contacts.map((c) => ({
            ...c,
            initials: computeInitials(c.name, c.initials)
          }))
        };
        return store;
      }
    }
  } catch (err) {
    console.warn('[QuickAccess] Invalid or unreadable quick-access.json, re-seeding:', err.message);
  }

  store = {
    tiles: DEFAULT_DATA.tiles.map((t) => ({ ...t })),
    contacts: DEFAULT_DATA.contacts.map((c) => ({ ...c }))
  };
  try {
    writeAtomic(store);
  } catch (err) {
    console.warn('[QuickAccess] Failed to seed quick-access.json:', err.message);
  }
  return store;
}

function list() {
  const data = ensureLoaded();
  return {
    ok: true,
    tiles: data.tiles.map((t) => ({ ...t })),
    contacts: data.contacts.map((c) => ({ ...c }))
  };
}

function scanStartMenuDir(dirPath, depth, seen) {
  if (depth > 4 || !dirPath) return;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      scanStartMenuDir(fullPath, depth + 1, seen);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
      const name = entry.name.slice(0, -4).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, { name, path: fullPath });
      }
    }
  }
}

function listInstalledApps() {
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];
  const seen = new Map();
  dirs.forEach((dir) => scanStartMenuDir(dir, 0, seen));

  const apps = Array.from(seen.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
  return { ok: true, apps };
}

async function pickTarget(kind) {
  if (kind === 'folder') {
    const result = await dialog.showOpenDialog({
      title: 'Select Folder',
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    return { ok: true, filePath: result.filePaths[0] };
  }

  if (kind === 'app') {
    const result = await dialog.showOpenDialog({
      title: 'Select Application',
      filters: [
        { name: 'Applications & Shortcuts', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    return { ok: true, filePath: result.filePaths[0] };
  }

  const result = await dialog.showOpenDialog({
    title: 'Select File',
    filters: [
      { name: 'Documents & Images', extensions: ['pdf', 'doc', 'docx', 'txt', 'md', 'xlsx', 'pptx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] },
      { name: 'PDFs', extensions: ['pdf'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, filePath: result.filePaths[0] };
}

function deriveBadgeFromExt(extLower) {
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(extLower)) return 'IMG';
  if (['doc', 'docx', 'rtf', 'odt'].includes(extLower)) return 'DOC';
  if (['txt', 'md', 'log'].includes(extLower)) return 'TXT';
  if (extLower === 'pdf') return 'PDF';
  if (['xls', 'xlsx', 'csv'].includes(extLower)) return 'XLS';
  if (['ppt', 'pptx'].includes(extLower)) return 'PPT';
  return (extLower.slice(0, 3) || 'FILE').toUpperCase();
}

function assignFromPath(id, filePath) {
  const data = ensureLoaded();
  const idx = data.tiles.findIndex((t) => t.id === id);
  if (idx === -1) {
    return { ok: false, message: 'Slot not found' };
  }
  if (typeof filePath !== 'string' || !filePath.trim()) {
    return { ok: false, message: 'File path is required' };
  }

  const resolved = path.resolve(filePath.trim());
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return { ok: false, message: 'Target path does not exist' };
  }

  let kind = 'file';
  let label = '';
  let icon = 'FILE';

  if (stat.isDirectory()) {
    kind = 'folder';
    label = path.basename(resolved) || resolved;
    icon = 'DIR';
  } else {
    const ext = path.extname(resolved);
    const extLower = ext.slice(1).toLowerCase();
    label = path.basename(resolved, ext) || path.basename(resolved);
    if (['exe', 'lnk', 'bat', 'cmd', 'msi'].includes(extLower)) {
      kind = 'app';
      icon = 'APP';
    } else {
      kind = 'file';
      icon = deriveBadgeFromExt(extLower);
    }
  }

  const updated = {
    id,
    label: label.slice(0, 32),
    icon: icon.slice(0, 4),
    kind,
    target: resolved,
    empty: false
  };

  data.tiles[idx] = updated;
  writeAtomic(data);
  return {
    ok: true,
    tile: { ...updated },
    ...list()
  };
}

function saveTile(tile) {
  const data = ensureLoaded();
  const idx = data.tiles.findIndex((t) => t.id === tile?.id);
  if (idx === -1) {
    return { ok: false, message: 'Slot not found' };
  }

  const label = typeof tile?.label === 'string' ? tile.label.trim() : '';
  const target = typeof tile?.target === 'string' ? tile.target.trim() : '';
  const kind = ['app', 'folder', 'url', 'file'].includes(tile?.kind) ? tile.kind : 'file';

  if (!label) {
    return { ok: false, message: 'Slot label is required' };
  }

  let icon = typeof tile?.icon === 'string' ? tile.icon.trim().toUpperCase().slice(0, 4) : '';
  if (!icon) {
    icon = kind === 'folder' ? 'DIR' : kind === 'url' ? 'WEB' : kind === 'app' ? 'APP' : label.slice(0, 3).toUpperCase();
  }

  const updated = {
    id: tile.id,
    label: label.slice(0, 32),
    icon,
    kind,
    target,
    empty: false
  };

  data.tiles[idx] = updated;
  writeAtomic(data);
  return {
    ok: true,
    tile: { ...updated },
    ...list()
  };
}

function clearTile(id) {
  const data = ensureLoaded();
  const idx = data.tiles.findIndex((t) => t.id === id);
  if (idx === -1) {
    return { ok: false, message: 'Slot not found' };
  }

  const cleared = {
    id,
    label: '',
    icon: '+',
    kind: 'empty',
    target: '',
    empty: true
  };
  data.tiles[idx] = cleared;
  writeAtomic(data);
  return {
    ok: true,
    tile: { ...cleared },
    ...list()
  };
}

async function openTile(id) {
  const data = ensureLoaded();
  const tile = data.tiles.find((t) => t.id === id);
  if (!tile || tile.empty || tile.kind === 'empty' || !tile.target) {
    return { ok: false, empty: true, id, message: 'Empty slot — assign an app, file, folder, or URL' };
  }

  try {
    if (tile.kind === 'url' || /^https?:\/\//i.test(tile.target)) {
      await shell.openExternal(tile.target);
      return { ok: true, message: `Opened ${tile.label}` };
    }
    const errMsg = await shell.openPath(tile.target);
    if (errMsg) {
      return { ok: false, message: `Could not open ${tile.label}: ${errMsg}` };
    }
    return { ok: true, message: `Launched ${tile.label}` };
  } catch (err) {
    return { ok: false, message: `Failed to open ${tile.label}: ${err.message}` };
  }
}

function saveContact(contact) {
  const data = ensureLoaded();
  const name = typeof contact?.name === 'string' ? contact.name.trim() : '';
  const phone = typeof contact?.phone === 'string' ? contact.phone.trim() : '';
  const digits = phone.replace(/\D/g, '');

  if (!name) {
    return { ok: false, message: 'Contact name is required' };
  }
  if (!digits) {
    return { ok: false, message: 'Phone number with digits is required' };
  }

  const id = typeof contact?.id === 'string' && contact.id.trim() ? contact.id.trim() : `c-${Date.now()}`;
  const normalized = {
    id,
    name,
    phone,
    initials: computeInitials(name, contact?.initials)
  };

  const existingIndex = data.contacts.findIndex((c) => c.id === id);
  if (existingIndex !== -1) {
    data.contacts[existingIndex] = normalized;
  } else {
    data.contacts.push(normalized);
  }

  writeAtomic(data);
  return {
    ok: true,
    contact: { ...normalized },
    ...list()
  };
}

function deleteContact(id) {
  const data = ensureLoaded();
  const prevLen = data.contacts.length;
  data.contacts = data.contacts.filter((c) => c.id !== id);
  if (data.contacts.length === prevLen) {
    return { ok: false, message: 'Contact not found' };
  }
  writeAtomic(data);
  return {
    ok: true,
    ...list()
  };
}

async function openWhatsApp(id) {
  const data = ensureLoaded();
  const contact = data.contacts.find((c) => c.id === id);
  if (!contact) {
    return { ok: false, message: 'Contact not found' };
  }

  const digits = String(contact.phone || '').replace(/\D/g, '');
  if (!digits) {
    return { ok: false, message: `No valid phone number for ${contact.name}` };
  }

  const deepLink = `whatsapp://send?phone=${digits}`;
  const fallbackUrl = `https://wa.me/${digits}`;

  try {
    await shell.openExternal(deepLink);
    return { ok: true, message: `Opening WhatsApp for ${contact.name}` };
  } catch (err) {
    console.warn('[QuickAccess] whatsapp:// failed, trying wa.me fallback:', err.message);
    try {
      await shell.openExternal(fallbackUrl);
      return { ok: true, message: `Opening WhatsApp web for ${contact.name}` };
    } catch (fallbackErr) {
      return { ok: false, message: `Failed to open WhatsApp: ${fallbackErr.message}` };
    }
  }
}

module.exports = {
  list,
  listInstalledApps,
  pickTarget,
  assignFromPath,
  saveTile,
  clearTile,
  openTile,
  saveContact,
  deleteContact,
  openWhatsApp
};
