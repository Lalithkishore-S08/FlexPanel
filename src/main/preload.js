const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('flexAPI', {
  panel: {
    minimizeToEdge: () => ipcRenderer.invoke('panel:minimize-to-edge'),
    expand: () => ipcRenderer.invoke('panel:expand'),
    hoverExpand: () => ipcRenderer.invoke('panel:hover-expand'),
    dragExpand: () => ipcRenderer.invoke('panel:drag-expand'),
    setDraggingFile: (active) => ipcRenderer.invoke('panel:set-dragging-file', Boolean(active)),
    onDragHighlight: (callback) => {
      const listener = (_event, active) => callback(Boolean(active));
      ipcRenderer.on('flex:drag-highlight', listener);
      return () => ipcRenderer.removeListener('flex:drag-highlight', listener);
    },
    setAutoHidePaused: (paused) => ipcRenderer.invoke('panel:set-auto-hide-paused', Boolean(paused)),
    setStayOpen: (enabled) => ipcRenderer.invoke('panel:set-stay-open', Boolean(enabled)),
    toggleStayOpen: () => ipcRenderer.invoke('panel:toggle-stay-open'),
    onStayOpenChanged: (callback) => {
      const listener = (_event, active) => callback(Boolean(active));
      ipcRenderer.on('flex:stay-open-changed', listener);
      return () => ipcRenderer.removeListener('flex:stay-open-changed', listener);
    },
    setSettingsOpen: (open) => ipcRenderer.invoke('panel:set-settings-open', Boolean(open)),
    openSettings: () => ipcRenderer.invoke('panel:open-settings'),
    getDefaults: () => ipcRenderer.invoke('panel:get-defaults')
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    pickBackgroundMedia: () => ipcRenderer.invoke('settings:pick-background-media'),
    updateBackground: (patch) => ipcRenderer.invoke('settings:update-background', patch),
    resetBackground: () => ipcRenderer.invoke('settings:reset-background'),
    setHotkey: (hotkey) => ipcRenderer.invoke('settings:set-hotkey', hotkey),
    setOpenAtLogin: (enabled) => ipcRenderer.invoke('settings:set-open-at-login', Boolean(enabled))
  },
  quickAccess: {
    list: () => ipcRenderer.invoke('quick-access:list'),
    getPathForFile: (file) => webUtils.getPathForFile(file),
    listInstalledApps: () => ipcRenderer.invoke('quick-access:list-installed-apps'),
    pickTarget: (kind) => ipcRenderer.invoke('quick-access:pick-target', kind),
    assignFromPath: (id, filePath) => ipcRenderer.invoke('quick-access:assign-from-path', id, filePath),
    saveTile: (tile) => ipcRenderer.invoke('quick-access:save-tile', tile),
    clearTile: (id) => ipcRenderer.invoke('quick-access:clear-tile', id),
    openTile: (id) => ipcRenderer.invoke('quick-access:open-tile', id),
    saveContact: (contact) => ipcRenderer.invoke('quick-access:save-contact', contact),
    deleteContact: (id) => ipcRenderer.invoke('quick-access:delete-contact', id),
    openWhatsApp: (id) => ipcRenderer.invoke('quick-access:open-whatsapp', id),
    launchShortcut: (payload) => ipcRenderer.invoke('quick-access:launch', payload),
    openContact: (payload) => ipcRenderer.invoke('quick-access:open-contact', payload)
  },
  quickShare: {
    list: () => ipcRenderer.invoke('quick-share:list'),
    getItems: () => ipcRenderer.invoke('quick-share:get-items'),
    getPathForFile: (file) => webUtils.getPathForFile(file),
    addFiles: (filePaths) => ipcRenderer.invoke('quick-share:add-files', filePaths),
    pickFiles: () => ipcRenderer.invoke('quick-share:pick-files'),
    copyText: (id) => ipcRenderer.invoke('quick-share:copy-text', id),
    togglePin: (id) => ipcRenderer.invoke('quick-share:toggle-pin', id),
    remove: (id) => ipcRenderer.invoke('quick-share:remove', id),
    removeFile: (id) => ipcRenderer.invoke('quick-share:remove-file', id),
    openFile: (id) => ipcRenderer.invoke('quick-share:open-file', id),
    openItem: (id) => ipcRenderer.invoke('quick-share:open-item', id),
    startDrag: (filePath) => ipcRenderer.send('quick-share:start-drag', filePath),
    onUpdate: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('quick-share:updated', listener);
      return () => ipcRenderer.removeListener('quick-share:updated', listener);
    }
  },
  tools: {
    listTodos: () => ipcRenderer.invoke('tools:list-todos'),
    saveTodo: (todo) => ipcRenderer.invoke('tools:save-todo', todo),
    toggleTodo: (id) => ipcRenderer.invoke('tools:toggle-todo', id),
    deleteTodo: (id) => ipcRenderer.invoke('tools:delete-todo', id),
    listWorkspaces: () => ipcRenderer.invoke('tools:list-workspaces'),
    saveWorkspace: (ws) => ipcRenderer.invoke('tools:save-workspace', ws),
    deleteWorkspace: (id) => ipcRenderer.invoke('tools:delete-workspace', id),
    launchWorkspace: (id) => ipcRenderer.invoke('tools:launch-workspace', id),
    localMeshAction: (action) => ipcRenderer.invoke('tools:localmesh', action)
  },
  vault: {
    getState: () => ipcRenderer.invoke('vault:get-state'),
    pickFile: () => ipcRenderer.invoke('vault:pick-file'),
    unlock: (filePath, masterPassword) => ipcRenderer.invoke('vault:unlock', filePath, masterPassword),
    lock: () => ipcRenderer.invoke('vault:lock'),
    search: (query) => ipcRenderer.invoke('vault:search', query),
    copyField: (entryId, field) => ipcRenderer.invoke('vault:copy-field', entryId, field)
  },
  media: {
    getState: () => ipcRenderer.invoke('media:get-state'),
    control: (action) => ipcRenderer.invoke('media:control', action),
    seek: (positionMs) => ipcRenderer.invoke('media:seek', positionMs)
  },
  onPanelVisibility: (callback) => {
    const listener = (_event, isVisible) => callback(isVisible);
    ipcRenderer.on('flex:panel-visibility', listener);
    return () => ipcRenderer.removeListener('flex:panel-visibility', listener);
  },
  onPanelAnimate: (callback) => {
    const listener = (_event, phase) => callback(phase);
    ipcRenderer.on('flex:panel-animate', listener);
    return () => ipcRenderer.removeListener('flex:panel-animate', listener);
  },
  onTrayAction: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('flex:tray-action', listener);
    return () => ipcRenderer.removeListener('flex:tray-action', listener);
  }
});
