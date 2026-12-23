const { ipcMain } = require('electron');
const quickShare = require('./modules/quickShare');
const quickAccess = require('./modules/quickAccess');
const vault = require('./modules/vault');
const tools = require('./modules/tools');
const localMesh = require('./modules/localMesh');
const media = require('./modules/media');
const settings = require('./modules/settings');

function registerIpcHandlers({
  showPanel,
  handleHoverExpand,
  handleDragExpand,
  hidePanelToEdge,
  setAutoHidePaused,
  setDraggingFile,
  setStayOpen,
  toggleStayOpen,
  setSettingsOpen,
  loadDefaults
}) {
  ipcMain.handle('panel:minimize-to-edge', () => {
    hidePanelToEdge();
    console.log('[IPC] Panel minimized to edge');
    return { ok: true };
  });

  ipcMain.handle('panel:expand', () => {
    showPanel();
    console.log('[IPC] Panel expanded from edge handle');
    return { ok: true };
  });

  ipcMain.handle('panel:hover-expand', () => handleHoverExpand());

  ipcMain.handle('panel:drag-expand', () => handleDragExpand());

  ipcMain.handle('panel:set-dragging-file', (_event, active) => {
    const dragging = setDraggingFile(Boolean(active));
    return { ok: true, dragging };
  });

  ipcMain.handle('panel:set-auto-hide-paused', (_event, paused) => {
    setAutoHidePaused(Boolean(paused));
    return { ok: true };
  });

  ipcMain.handle('panel:set-stay-open', (_event, enabled) => {
    const stayOpen = setStayOpen(Boolean(enabled));
    return { ok: true, stayOpen };
  });

  ipcMain.handle('panel:toggle-stay-open', () => {
    const stayOpen = toggleStayOpen();
    return { ok: true, stayOpen };
  });

  ipcMain.handle('panel:set-settings-open', (_event, open) => {
    const settingsOpen = setSettingsOpen(Boolean(open));
    return { ok: true, settingsOpen };
  });

  ipcMain.handle('panel:open-settings', () => {
    console.log('[IPC] Settings Manager window not implemented yet');
    return { ok: false, message: 'Settings Manager not implemented yet' };
  });

  ipcMain.handle('panel:get-defaults', () => {
    return loadDefaults();
  });

  ipcMain.handle('settings:get', () => settings.getSettings());
  ipcMain.handle('settings:pick-background-media', () => settings.pickBackgroundMedia());
  ipcMain.handle('settings:update-background', (_event, patch) => settings.updateBackground(patch));
  ipcMain.handle('settings:reset-background', () => settings.resetBackground());
  ipcMain.handle('settings:set-hotkey', (_event, hotkey) => settings.setHotkey(hotkey));
  ipcMain.handle('settings:set-open-at-login', (_event, enabled) => settings.setOpenAtLogin(enabled));

  ipcMain.handle('quick-access:list', () => quickAccess.list());
  ipcMain.handle('quick-access:list-installed-apps', () => quickAccess.listInstalledApps());
  ipcMain.handle('quick-access:pick-target', (_event, kind) => quickAccess.pickTarget(kind));
  ipcMain.handle('quick-access:assign-from-path', (_event, id, filePath) => quickAccess.assignFromPath(id, filePath));
  ipcMain.handle('quick-access:save-tile', (_event, tile) => quickAccess.saveTile(tile));
  ipcMain.handle('quick-access:clear-tile', (_event, id) => quickAccess.clearTile(id));
  ipcMain.handle('quick-access:open-tile', (_event, id) => quickAccess.openTile(id));
  ipcMain.handle('quick-access:save-contact', (_event, contact) => quickAccess.saveContact(contact));
  ipcMain.handle('quick-access:delete-contact', (_event, id) => quickAccess.deleteContact(id));
  ipcMain.handle('quick-access:open-whatsapp', (_event, id) => quickAccess.openWhatsApp(id));

  ipcMain.handle('quick-access:launch', (_event, payload) => quickAccess.openTile(payload?.id));

  ipcMain.handle('quick-access:open-contact', (_event, payload) => quickAccess.openWhatsApp(payload?.id));

  ipcMain.handle('quick-share:list', () => quickShare.list());
  ipcMain.handle('quick-share:get-items', () => quickShare.getItems());
  ipcMain.handle('quick-share:add-files', (_event, filePaths) => quickShare.addFiles(filePaths));
  ipcMain.handle('quick-share:pick-files', () => quickShare.pickFiles());
  ipcMain.handle('quick-share:copy-text', (_event, id) => quickShare.copyText(id));
  ipcMain.handle('quick-share:toggle-pin', (_event, id) => quickShare.togglePin(id));
  ipcMain.handle('quick-share:remove', (_event, id) => quickShare.remove(id));
  ipcMain.handle('quick-share:remove-file', (_event, id) => quickShare.removeFile(id));
  ipcMain.handle('quick-share:open-file', (_event, id) => quickShare.openFile(id));
  ipcMain.handle('quick-share:open-item', (_event, id) => quickShare.openItem(id));
  ipcMain.on('quick-share:start-drag', (event, filePath) => quickShare.startDrag(event.sender, filePath));

  ipcMain.handle('tools:list-todos', () => tools.listTodos());
  ipcMain.handle('tools:save-todo', (_event, todo) => tools.saveTodo(todo));
  ipcMain.handle('tools:toggle-todo', (_event, id) => tools.toggleTodo(id));
  ipcMain.handle('tools:delete-todo', (_event, id) => tools.deleteTodo(id));
  ipcMain.handle('tools:list-workspaces', () => tools.listWorkspaces());
  ipcMain.handle('tools:save-workspace', (_event, ws) => tools.saveWorkspace(ws));
  ipcMain.handle('tools:delete-workspace', (_event, id) => tools.deleteWorkspace(id));
  ipcMain.handle('tools:launch-workspace', (_event, id) => tools.launchWorkspace(id));
  ipcMain.handle('tools:localmesh', (_event, action) => localMesh.handleAction(action));

  ipcMain.handle('vault:get-state', () => vault.getState());
  ipcMain.handle('vault:pick-file', () => vault.pickFile());
  ipcMain.handle('vault:unlock', (_event, filePath, masterPassword) => vault.unlock(filePath, masterPassword));
  ipcMain.handle('vault:lock', () => vault.lock());
  ipcMain.handle('vault:search', (_event, query) => vault.search(query));
  ipcMain.handle('vault:copy-field', (_event, entryId, field) => vault.copyField(entryId, field));

  ipcMain.handle('media:get-state', () => media.getNowPlaying());
  ipcMain.handle('media:control', (_event, action) => media.controlMedia(action));
  ipcMain.handle('media:seek', (_event, positionMs) => media.seekMedia(positionMs));
}

module.exports = { registerIpcHandlers };
