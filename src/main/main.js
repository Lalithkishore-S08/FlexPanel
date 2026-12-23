const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, Tray, Menu, screen, nativeImage, globalShortcut } = require('electron');
const { registerIpcHandlers } = require('./ipcHandlers');
const quickShare = require('./modules/quickShare');
const settings = require('./modules/settings');
const {
  startFullscreenCache,
  stopFullscreenCache,
  getCachedFullscreen
} = require('./modules/fullscreen');

const AUTO_HIDE_POLL_MS = 150;
const AUTO_HIDE_DELAY_MS = 250;
const HIDE_ANIMATION_MS = 210;
const HANDLE_HIDE_MS = 140;

let mainWindow = null;
let handleWindow = null;
let tray = null;
let autoHideTimer = null;
let hideAnimTimer = null;
let handleHideTimer = null;
let isAnimatingHide = false;
let outsideSince = null;
let autoHidePaused = false;
let isStayOpen = false;
let isSettingsOpen = false;
let isDraggingFile = false;
let lastHotkeyAt = 0;

function loadDefaults() {
  const defaultsPath = path.join(__dirname, '..', 'config', 'defaults.json');
  try {
    return JSON.parse(fs.readFileSync(defaultsPath, 'utf8'));
  } catch (err) {
    console.warn('[Main] Failed to read defaults.json, using fallback:', err.message);
    return { panel: { width: 420, alwaysOnTop: true, startMinimized: false } };
  }
}

function getAppIconPath() {
  return path.join(__dirname, '..', 'renderer', 'assets', 'logo.png');
}

function createTrayIcon() {
  const iconPath = getAppIconPath();
  const img = nativeImage.createFromPath(iconPath);
  if (!img.isEmpty()) {
    return img.resize({ width: 16, height: 16 });
  }
  // Fallback if image missing
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#1b2636" stroke="#8fb3d9" stroke-width="2"/>
      <path d="M11 9h11v3.2h-7.4v3.4h6.2v3.1h-6.2V23H11V9z" fill="#eef4fb"/>
    </svg>
  `.trim();
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 16, height: 16 });
}

function getRightEdgeBounds(panelWidth) {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.workArea;
  return {
    x: x + width - panelWidth,
    y,
    width: panelWidth,
    height
  };
}

function getHandleBounds() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.workArea;
  const handleWidth = 10;
  const handleHeight = 110;
  return {
    x: x + width - handleWidth,
    y: Math.round(y + height * 0.4 - handleHeight / 2),
    width: handleWidth,
    height: handleHeight
  };
}

function buildLeftRoundedRects(width, height, radius) {
  const r = Math.min(radius, Math.floor(width), Math.floor(height / 2));
  if (r <= 0) {
    return [{ x: 0, y: 0, width, height }];
  }

  const rects = [];
  for (let y = 0; y < r; y += 1) {
    const dy = r - (y + 0.5);
    const dx = Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
    rects.push({ x: dx, y, width: Math.max(1, width - dx), height: 1 });
  }

  const middleHeight = height - 2 * r;
  if (middleHeight > 0) {
    rects.push({ x: 0, y: r, width, height: middleHeight });
  }

  for (let y = height - r; y < height; y += 1) {
    const dy = y + 0.5 - (height - r);
    const dx = Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
    rects.push({ x: dx, y, width: Math.max(1, width - dx), height: 1 });
  }

  return rects;
}

function applyWindowShape(win, width, height, radius) {
  if (!win || win.isDestroyed() || typeof win.setShape !== 'function') return;
  win.setShape(buildLeftRoundedRects(width, height, radius));
}

function createMainWindow() {
  const config = loadDefaults();
  const panelWidth = config.panel?.width || 420;
  const bounds = getRightEdgeBounds(panelWidth);

  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: bounds.width,
    maxWidth: bounds.width,
    minHeight: bounds.height,
    maxHeight: bounds.height,
    type: 'toolbar',
    frame: false,
    title: '',
    icon: getAppIconPath(),
    transparent: true,
    roundedCorners: false,
    alwaysOnTop: config.panel?.alwaysOnTop !== false,
    resizable: false,
    thickFrame: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  applyWindowShape(mainWindow, bounds.width, bounds.height, 18);

  mainWindow.once('ready-to-show', () => {
    if (!config.panel?.startMinimized && mainWindow && !mainWindow.isDestroyed()) {
      applyWindowShape(mainWindow, bounds.width, bounds.height, 18);
      mainWindow.show();
      mainWindow.webContents.send('flex:panel-animate', 'enter');
      startAutoHideWatcher();
    }
  });

  mainWindow.on('page-title-updated', (e) => e.preventDefault());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createHandleWindow() {
  const config = loadDefaults();
  const bounds = getHandleBounds();

  handleWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: bounds.width,
    maxWidth: bounds.width,
    minHeight: bounds.height,
    maxHeight: bounds.height,
    type: 'toolbar',
    frame: false,
    title: '',
    icon: getAppIconPath(),
    transparent: true,
    roundedCorners: false,
    alwaysOnTop: true,
    resizable: false,
    thickFrame: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  handleWindow.loadFile(path.join(__dirname, '..', 'renderer', 'handle.html'));
  handleWindow.setIgnoreMouseEvents(false);
  applyWindowShape(handleWindow, bounds.width, bounds.height, 10);

  handleWindow.once('ready-to-show', () => {
    if (config.panel?.startMinimized && handleWindow && !handleWindow.isDestroyed()) {
      applyWindowShape(handleWindow, bounds.width, bounds.height, 10);
      handleWindow.showInactive();
      startFullscreenCache(1200);
    }
  });

  handleWindow.on('page-title-updated', (e) => e.preventDefault());

  handleWindow.on('closed', () => {
    handleWindow = null;
  });
}

function setAutoHidePaused(paused) {
  autoHidePaused = Boolean(paused);
  if (autoHidePaused) {
    outsideSince = null;
  }
}

function setStayOpen(enabled) {
  isStayOpen = Boolean(enabled);
  if (isStayOpen) {
    outsideSince = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('flex:stay-open-changed', isStayOpen);
  }
  console.log(`[Main] Stay Open ${isStayOpen ? 'enabled' : 'disabled'}`);
  return isStayOpen;
}

function toggleStayOpen() {
  return setStayOpen(!isStayOpen);
}

function setSettingsOpen(open) {
  isSettingsOpen = Boolean(open);
  if (isSettingsOpen) {
    outsideSince = null;
  }
  return isSettingsOpen;
}

function setDraggingFile(active) {
  isDraggingFile = Boolean(active);
  if (isDraggingFile) {
    outsideSince = null;
  }
  return isDraggingFile;
}

function stopAutoHideWatcher() {
  if (autoHideTimer) {
    clearInterval(autoHideTimer);
    autoHideTimer = null;
  }
  outsideSince = null;
}

function startAutoHideWatcher() {
  outsideSince = null;
  if (autoHideTimer) return;

  autoHideTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
      stopAutoHideWatcher();
      return;
    }

    if (autoHidePaused || isStayOpen || isSettingsOpen || isDraggingFile) {
      outsideSince = null;
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    const isInside =
      cursor.x >= bounds.x &&
      cursor.x <= bounds.x + bounds.width &&
      cursor.y >= bounds.y &&
      cursor.y <= bounds.y + bounds.height;

    if (isInside) {
      outsideSince = null;
      return;
    }

    if (!outsideSince) {
      outsideSince = Date.now();
    } else if (Date.now() - outsideSince >= AUTO_HIDE_DELAY_MS) {
      hidePanelToEdge();
    }
  }, AUTO_HIDE_POLL_MS);
}

function finishHideToEdge() {
  isAnimatingHide = false;
  hideAnimTimer = null;
  autoHidePaused = false;
  isSettingsOpen = false;
  isDraggingFile = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('flex:panel-visibility', false);
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    }
  }
  if (handleHideTimer) {
    clearTimeout(handleHideTimer);
    handleHideTimer = null;
  }
  if (handleWindow && !handleWindow.isDestroyed()) {
    const bounds = getHandleBounds();
    handleWindow.setBounds(bounds);
    applyWindowShape(handleWindow, bounds.width, bounds.height, 10);
    handleWindow.webContents.send('flex:panel-animate', 'enter');
    handleWindow.showInactive();
    startFullscreenCache(1200);
  }
  console.log('[Main] Panel hidden to edge handle');
}

function hidePanelToEdge() {
  stopAutoHideWatcher();
  if (isAnimatingHide) return;

  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
    finishHideToEdge();
    return;
  }

  isAnimatingHide = true;
  mainWindow.webContents.send('flex:panel-animate', 'exit');
  hideAnimTimer = setTimeout(finishHideToEdge, HIDE_ANIMATION_MS);
}

function showPanel() {
  stopFullscreenCache();
  if (hideAnimTimer) {
    clearTimeout(hideAnimTimer);
    hideAnimTimer = null;
  }
  isAnimatingHide = false;

  if (handleHideTimer) {
    clearTimeout(handleHideTimer);
    handleHideTimer = null;
  }
  if (handleWindow && !handleWindow.isDestroyed() && handleWindow.isVisible()) {
    handleWindow.webContents.send('flex:panel-animate', 'exit');
    handleHideTimer = setTimeout(() => {
      handleHideTimer = null;
      if (handleWindow && !handleWindow.isDestroyed() && handleWindow.isVisible()) {
        handleWindow.hide();
        handleWindow.webContents.send('flex:panel-animate', 'enter');
      }
    }, HANDLE_HIDE_MS);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    const config = loadDefaults();
    const bounds = getRightEdgeBounds(config.panel?.width || 420);
    mainWindow.setBounds(bounds);
    applyWindowShape(mainWindow, bounds.width, bounds.height, 18);
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('flex:panel-animate', 'enter');
    mainWindow.webContents.send('flex:panel-visibility', true);
    startAutoHideWatcher();
  }
  console.log('[Main] Panel shown');
}

function handleHoverExpand() {
  if (getCachedFullscreen()) {
    console.log('[Main] Hover expand suppressed: foreground window is fullscreen');
    return { ok: false, reason: 'fullscreen' };
  }
  showPanel();
  return { ok: true };
}

function handleDragExpand() {
  setDraggingFile(true);
  showPanel();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('flex:drag-highlight', true);
  }
  return { ok: true };
}

function togglePanelVisibility() {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) {
    hidePanelToEdge();
  } else {
    showPanel();
  }
}

function togglePanelFromHotkey() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const now = Date.now();
  if (now - lastHotkeyAt < 150) return;
  lastHotkeyAt = now;

  if (mainWindow.isVisible() && !isAnimatingHide) {
    setStayOpen(false);
    hidePanelToEdge();
  } else {
    setStayOpen(true);
    showPanel();
  }
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('FlexPanel');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show/Hide Panel',
      click: () => togglePanelVisibility()
    },
    {
      label: 'Settings (placeholder)',
      click: () => {
        console.log('[Tray] Settings (placeholder) clicked');
        if (mainWindow) {
          if (!mainWindow.isVisible()) togglePanelVisibility();
          mainWindow.webContents.send('flex:tray-action', { action: 'settings-placeholder' });
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        if (hideAnimTimer) {
          clearTimeout(hideAnimTimer);
          hideAnimTimer = null;
        }
        if (handleHideTimer) {
          clearTimeout(handleHideTimer);
          handleHideTimer = null;
        }
        stopAutoHideWatcher();
        stopFullscreenCache();
        quickShare.stopWatcher();
        if (handleWindow && !handleWindow.isDestroyed()) {
          handleWindow.destroy();
          handleWindow = null;
        }
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => togglePanelVisibility());
}

app.whenReady().then(() => {
  quickShare.init({
    onUpdate: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('quick-share:updated', payload);
      }
    }
  });

  registerIpcHandlers({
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
  });

  createMainWindow();
  createHandleWindow();
  createTray();
  settings.initHotkey(togglePanelFromHotkey);

  screen.on('display-metrics-changed', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const config = loadDefaults();
      const bounds = getRightEdgeBounds(config.panel?.width || 420);
      mainWindow.setBounds(bounds);
      applyWindowShape(mainWindow, bounds.width, bounds.height, 18);
    }
    if (handleWindow && !handleWindow.isDestroyed()) {
      const bounds = getHandleBounds();
      handleWindow.setBounds(bounds);
      applyWindowShape(handleWindow, bounds.width, bounds.height, 10);
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // Keep app running in system tray on Windows unless explicitly quit
  if (app.isQuitting) {
    app.quit();
  }
});
