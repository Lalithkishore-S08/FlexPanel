const fs = require('node:fs');
const path = require('node:path');
const { app, clipboard, dialog } = require('electron');
const kdbxweb = require('kdbxweb');
const quickShare = require('./quickShare');

const CLIPBOARD_CLEAR_MS = 20000;

let configPath = null;
let savedFilePath = '';
let unlockedDb = null;
let cachedEntries = [];
let clipboardClearTimer = null;
let lastCopiedPassword = null;

function getConfigPath() {
  if (!configPath) {
    configPath = path.join(app.getPath('userData'), 'vault-config.json');
  }
  return configPath;
}

function loadConfig() {
  const filePath = getConfigPath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed.filePath === 'string') {
        savedFilePath = parsed.filePath;
      }
    }
  } catch (err) {
    console.warn('[Vault] Failed to read vault-config.json:', err.message);
  }
  return { filePath: savedFilePath };
}

function saveFilePath(nextPath) {
  savedFilePath = typeof nextPath === 'string' ? nextPath : '';
  const cfgPath = getConfigPath();
  try {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    const tmpPath = `${cfgPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ filePath: savedFilePath }, null, 2), 'utf8');
    fs.renameSync(tmpPath, cfgPath);
  } catch (err) {
    console.warn('[Vault] Failed to save vault-config.json:', err.message);
  }
}

function getFieldText(entry, key) {
  if (!entry || !entry.fields) return '';
  const val = typeof entry.fields.get === 'function' ? entry.fields.get(key) : entry.fields[key];
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val.getText === 'function') return val.getText();
  return String(val);
}

function collectEntries(group, recycleBinUuid, out) {
  if (!group) return;
  if (recycleBinUuid && group.uuid && typeof group.uuid.equals === 'function' && group.uuid.equals(recycleBinUuid)) {
    return;
  }

  const groupName = group.name || 'Root';
  for (const entry of group.entries || []) {
    const id = entry.uuid && entry.uuid.id ? entry.uuid.id : `entry-${out.length}`;
    out.push({
      id,
      title: getFieldText(entry, 'Title') || 'Untitled',
      username: getFieldText(entry, 'UserName'),
      password: getFieldText(entry, 'Password'),
      url: getFieldText(entry, 'URL'),
      group: groupName
    });
  }

  for (const subGroup of group.groups || []) {
    collectEntries(subGroup, recycleBinUuid, out);
  }
}

function getState() {
  if (!savedFilePath) loadConfig();
  return {
    ok: true,
    unlocked: Boolean(unlockedDb),
    filePath: savedFilePath
  };
}

async function pickFile() {
  const result = await dialog.showOpenDialog({
    title: 'Select KeePass Database (.kdbx)',
    filters: [{ name: 'KeePass Database', extensions: ['kdbx'] }],
    properties: ['openFile']
  });

  if (result.canceled || !result.filePaths.length) {
    return { ok: false, canceled: true };
  }

  saveFilePath(result.filePaths[0]);
  return { ok: true, filePath: savedFilePath };
}

async function unlock(filePath, masterPassword) {
  const targetPath = (typeof filePath === 'string' && filePath.trim()) ? filePath.trim() : savedFilePath;
  if (!targetPath) {
    return { ok: false, message: 'Select a .kdbx database file first' };
  }
  if (!fs.existsSync(targetPath)) {
    return { ok: false, message: 'Database file not found' };
  }
  if (typeof masterPassword !== 'string' || !masterPassword) {
    return { ok: false, message: 'Enter your master password' };
  }

  try {
    const buf = fs.readFileSync(targetPath);
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const credentials = new kdbxweb.Credentials(kdbxweb.ProtectedValue.fromString(masterPassword));
    const db = await kdbxweb.Kdbx.load(arrayBuffer, credentials);

    const entries = [];
    const recycleBinUuid = db.meta?.recycleBinEnabled ? db.meta.recycleBinUuid : null;
    for (const group of db.groups || []) {
      collectEntries(group, recycleBinUuid, entries);
    }

    unlockedDb = db;
    cachedEntries = entries;
    saveFilePath(targetPath);

    return {
      ok: true,
      count: cachedEntries.length,
      filePath: savedFilePath
    };
  } catch (err) {
    unlockedDb = null;
    cachedEntries = [];
    return {
      ok: false,
      message: err?.message ? `Unlock failed: ${err.message}` : 'Invalid master password or database'
    };
  }
}

function lock() {
  unlockedDb = null;
  cachedEntries = [];
  return { ok: true };
}

function search(query) {
  if (!unlockedDb) {
    return { ok: false, locked: true, entries: [] };
  }

  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const filtered = q
    ? cachedEntries.filter((entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.username.toLowerCase().includes(q) ||
        entry.url.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q)
      )
    : cachedEntries;

  // Never send plaintext passwords to the renderer
  return {
    ok: true,
    entries: filtered.map(({ id, title, username, url, group }) => ({
      id,
      title,
      username,
      url,
      group
    }))
  };
}

function copyField(entryId, field) {
  if (!unlockedDb) {
    return { ok: false, message: 'Vault is locked' };
  }

  const entry = cachedEntries.find((item) => item.id === entryId);
  if (!entry) {
    return { ok: false, message: 'Entry not found' };
  }

  if (field !== 'username' && field !== 'password') {
    return { ok: false, message: 'Unsupported field' };
  }

  const value = entry[field] || '';
  if (!value) {
    return { ok: false, message: `No ${field} set for ${entry.title}` };
  }

  quickShare.pauseNextClipboardCapture(value);
  clipboard.writeText(value);

  if (field === 'password') {
    if (clipboardClearTimer) {
      clearTimeout(clipboardClearTimer);
      clipboardClearTimer = null;
    }
    lastCopiedPassword = value;
    clipboardClearTimer = setTimeout(() => {
      try {
        if (clipboard.readText() === lastCopiedPassword) {
          quickShare.pauseNextClipboardCapture('');
          clipboard.writeText('');
        }
      } catch {
        // Ignore clipboard access error during background clear
      }
      lastCopiedPassword = null;
      clipboardClearTimer = null;
    }, CLIPBOARD_CLEAR_MS);

    return { ok: true, message: 'Copied — auto-clears in 20s' };
  }

  return { ok: true, message: 'Username copied to clipboard' };
}

module.exports = {
  getState,
  pickFile,
  unlock,
  lock,
  search,
  copyField
};
