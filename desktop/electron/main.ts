import {
  app,
  BrowserWindow,
  desktopCapturer,
  screen,
  ipcMain,
  session,
  globalShortcut,
  type Display,
} from 'electron';
import path from 'path';
import fs from 'fs';
import http from 'http';
import {
  LyraWebSocketServer,
  type ConnectionStatus,
  type PlaybackCommand,
  type PlaybackPayload,
} from './wsServer';
import { LyricsCache } from '../src/services/lyrics/lyricsCache';
import { SavedLyricsStore } from '../src/services/lyrics/savedLyricsStore';
import { LyricsManager } from '../src/services/lyrics/LyricsManager';
import type { LyricsData, LyricsResultEvent } from '../src/services/lyrics/LyricsProvider';
import {
  buildSearchQueries,
  deduplicateCandidates,
  rankAndScoreResults,
  type RawYouTubeCandidate,
  type SearchMode,
} from '../src/services/youtube/songDiscoveryEngine';
import { SettingsStore } from './settingsStore';
import { SecretStore, loadEnvFile } from './secretStore';
import { DiscordRpcService } from './discordRpc';
import { AtmosphereService } from './atmosphereService';
import { OfflineCacheService } from './offlineCacheService';
import { LyraTrayManager } from './tray';
import type {
  DisplayMode,
  LyraSettings,
  MonitorInfo,
} from '../src/types/settings';

const isDev = !app.isPackaged;
const MARGIN = 48;

// Ensure YouTube IFrame & Web Audio playback never get blocked by autoplay policy in packaged builds
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let packagedRendererUrl: string | null = null;
let staticServer: http.Server | null = null;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
};

function startPackagedRendererServer(): Promise<string> {
  if (packagedRendererUrl) return Promise.resolve(packagedRendererUrl);
  const distDir = path.resolve(__dirname, '../dist');

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(decodeURIComponent(reqPath)).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(distDir, safeRel === '/' || safeRel === '\\' ? 'index.html' : safeRel);

      if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        staticServer = server;
        packagedRendererUrl = `http://127.0.0.1:${addr.port}`;
        resolve(packagedRendererUrl);
      } else {
        reject(new Error('Failed to bind local renderer server'));
      }
    });
  });
}

let mainWindow: BrowserWindow | null = null;
let musicWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let fullscreenWindow: BrowserWindow | null = null;
let latestConnectionStatus: ConnectionStatus = 'DISCONNECTED';
let latestPlayback: PlaybackPayload | null = null;
let lastChromePlayback: PlaybackPayload | null = null;
let builtinPlayback: PlaybackPayload | null = null;
let lyricsManager: LyricsManager | null = null;
let settingsStore: SettingsStore | null = null;
let secretStore: SecretStore | null = null;
let discordRpc: DiscordRpcService | null = null;
let atmosphereService: AtmosphereService | null = null;
let offlineCacheService: OfflineCacheService | null = null;
let trayManager: LyraTrayManager | null = null;
let historyFilePath: string | null = null;
let playHistory: Array<{
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl?: string;
}> = [];
let lastHistoryKey = '';

function loadPlayHistoryFromDisk(): void {
  if (!historyFilePath) return;
  try {
    if (!fs.existsSync(historyFilePath)) return;
    const parsed = JSON.parse(fs.readFileSync(historyFilePath, 'utf8'));
    if (Array.isArray(parsed)) playHistory = parsed.slice(0, 50);
  } catch {
    playHistory = [];
  }
}

function savePlayHistoryToDisk(): void {
  if (!historyFilePath) return;
  try {
    fs.writeFileSync(historyFilePath, JSON.stringify(playHistory), 'utf8');
  } catch {
    // Ignore write errors
  }
}

function recordMainPlayHistory(payload: PlaybackPayload | null): void {
  if (!payload || payload.paused) return;
  const key = payload.videoId
    ? `vid:${payload.videoId}`
    : `meta:${payload.title.toLowerCase()}::${payload.artist.toLowerCase()}`;
  if (key === lastHistoryKey) return;
  lastHistoryKey = key;

  const entry = {
    id: payload.videoId ? `yt-${payload.videoId}` : `ytm-${Date.now()}`,
    videoId: payload.videoId,
    title: payload.title,
    artist: payload.artist,
    album: payload.album || 'YouTube Music',
    durationSec: payload.duration || 0,
    artworkUrl: payload.artwork,
  };

  playHistory = [
    entry,
    ...playHistory.filter((item) => {
      const itemKey = item.videoId
        ? `vid:${item.videoId}`
        : `meta:${item.title.toLowerCase()}::${item.artist.toLowerCase()}`;
      return itemKey !== key;
    }),
  ].slice(0, 50);
  savePlayHistoryToDisk();

  void offlineCacheService?.recordTrack({
    key,
    title: payload.title,
    artist: payload.artist,
    videoId: payload.videoId,
    artworkUrl: payload.artwork,
  });
}
let isApplyingBounds = false;
let moveDebounceTimer: NodeJS.Timeout | null = null;

function getAvailableMonitors(): MonitorInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => ({
    id: d.id,
    label: d.label
      ? `${d.label}${d.id === primaryId ? ' (Primary)' : ''} — ${d.bounds.width}×${d.bounds.height}`
      : `Display ${idx + 1}${d.id === primaryId ? ' (Primary)' : ''} — ${d.bounds.width}×${d.bounds.height}`,
    isPrimary: d.id === primaryId,
    bounds: { ...d.bounds },
    workArea: { ...d.workArea },
  }));
}

function resolveTargetDisplay(settings: LyraSettings): Display {
  const displays = screen.getAllDisplays();
  if (settings.selectedMonitorId !== null) {
    const found = displays.find((d) => d.id === settings.selectedMonitorId);
    if (found) return found;
  }
  return screen.getPrimaryDisplay();
}

function computeOverlayBounds(settings: LyraSettings): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const display = resolveTargetDisplay(settings);
  const { workArea } = display;
  const width = Math.min(settings.width, workArea.width);
  const height = Math.min(settings.height, workArea.height);

  if (
    settings.positionPreset === 'custom' &&
    typeof settings.customX === 'number' &&
    typeof settings.customY === 'number'
  ) {
    const clampedX = Math.max(
      workArea.x,
      Math.min(settings.customX, workArea.x + workArea.width - width),
    );
    const clampedY = Math.max(
      workArea.y,
      Math.min(settings.customY, workArea.y + workArea.height - height),
    );
    return { x: Math.round(clampedX), y: Math.round(clampedY), width, height };
  }

  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  let y = workArea.y + workArea.height - height - MARGIN;

  if (settings.positionPreset === 'top') {
    y = workArea.y + MARGIN;
  } else if (settings.positionPreset === 'center') {
    y = Math.round(workArea.y + (workArea.height - height) / 2);
  }

  return { x, y, width, height };
}

function broadcastToWindows(channel: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
  if (musicWindow && !musicWindow.isDestroyed()) {
    musicWindow.webContents.send(channel, data);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send(channel, data);
  }
  if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
    fullscreenWindow.webContents.send(channel, data);
  }
}

function applySettingsToOverlay(
  prev: LyraSettings | null,
  next: LyraSettings,
): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  mainWindow.setAlwaysOnTop(next.alwaysOnTop, 'screen-saver');
  mainWindow.setResizable(!next.locked);
  mainWindow.setMovable(!next.locked);
  mainWindow.setIgnoreMouseEvents(next.clickThrough, { forward: true });

  const geometryChanged =
    !prev ||
    prev.width !== next.width ||
    prev.height !== next.height ||
    prev.positionPreset !== next.positionPreset ||
    prev.selectedMonitorId !== next.selectedMonitorId ||
    (next.positionPreset === 'custom' &&
      (prev.customX !== next.customX || prev.customY !== next.customY));

  if (geometryChanged) {
    const bounds = computeOverlayBounds(next);
    isApplyingBounds = true;
    mainWindow.setBounds(bounds);
    setTimeout(() => {
      isApplyingBounds = false;
    }, 100);
  }

  if (next.visible && !mainWindow.isVisible()) {
    mainWindow.showInactive();
  } else if (!next.visible && mainWindow.isVisible()) {
    mainWindow.hide();
  }
}

function registerShortcuts(settings: LyraSettings): void {
  globalShortcut.unregisterAll();

  const tryRegister = (accelerator: string, handler: () => void) => {
    if (!accelerator || !accelerator.trim()) return;
    try {
      globalShortcut.register(accelerator.trim(), handler);
    } catch {
      // Ignore invalid accelerator strings gracefully
    }
  };

  tryRegister(settings.shortcuts.toggleVisibility, () => {
    if (!settingsStore) return;
    const prev = settingsStore.get();
    const next = settingsStore.update({ visible: !prev.visible });
    applySettingsAndNotify(prev, next);
  });

  tryRegister(settings.shortcuts.toggleLock, () => {
    if (!settingsStore) return;
    const prev = settingsStore.get();
    const next = settingsStore.update({ locked: !prev.locked });
    applySettingsAndNotify(prev, next);
  });

  tryRegister(settings.shortcuts.cycleMode, () => {
    if (!settingsStore) return;
    const prev = settingsStore.get();
    const order: DisplayMode[] = ['compact', 'expanded', 'karaoke'];
    const idx = order.indexOf(prev.displayMode);
    const nextMode = order[(idx + 1) % order.length];
    const next = settingsStore.update({ displayMode: nextMode });
    applySettingsAndNotify(prev, next);
  });
}

function applyStartupSetting(startWithWindows: boolean): void {
  try {
    app.setLoginItemSettings({ openAtLogin: startWithWindows });
  } catch {
    // Ignore on unsupported environments
  }
}

function syncDiscordPresence(): void {
  const activePayload =
    builtinPlayback !== null
      ? builtinPlayback
      : wsServer.getStatus() === 'CONNECTED' && lastChromePlayback
        ? lastChromePlayback
        : null;

  atmosphereService?.handlePlayback(activePayload);

  if (!discordRpc) return;
  if (builtinPlayback !== null) {
    discordRpc.updatePlayback(builtinPlayback, 'LYRA Studio Player');
  } else if (wsServer.getStatus() === 'CONNECTED' && lastChromePlayback) {
    discordRpc.updatePlayback(lastChromePlayback, 'YouTube Music (Chrome)');
  } else {
    discordRpc.updatePlayback(null, 'LYRA');
  }
}

function applySettingsAndNotify(
  prev: LyraSettings | null,
  next: LyraSettings,
): void {
  applySettingsToOverlay(prev, next);
  trayManager?.updateMenu(next);

  if (
    !prev ||
    prev.shortcuts.toggleVisibility !== next.shortcuts.toggleVisibility ||
    prev.shortcuts.toggleLock !== next.shortcuts.toggleLock ||
    prev.shortcuts.cycleMode !== next.shortcuts.cycleMode
  ) {
    registerShortcuts(next);
  }

  if (!prev || prev.startWithWindows !== next.startWithWindows) {
    applyStartupSetting(next.startWithWindows);
  }

  if (!prev || prev.discordRpcEnabled !== next.discordRpcEnabled) {
    discordRpc?.setEnabled(next.discordRpcEnabled);
    if (next.discordRpcEnabled) {
      syncDiscordPresence();
    }
  }

  atmosphereService?.applySettings(next);

  broadcastToWindows('lyra:settings-update', next);
}

const wsServer = new LyraWebSocketServer({
  onStatusChange: (status) => {
    if (status === 'DISCONNECTED') {
      lastChromePlayback = null;
    }
    // Priority 1: Built-in player always takes precedence over Chrome extension
    if (builtinPlayback !== null) {
      return;
    }
    latestConnectionStatus = status;
    if (status === 'DISCONNECTED') {
      latestPlayback = null;
      lyricsManager?.reset();
      syncDiscordPresence();
    }
    broadcastToWindows('lyra:connection-status', status);
  },
  onPlaybackEvent: (payload) => {
    lastChromePlayback = payload;
    recordMainPlayHistory(payload);
    // Priority 1: Do not let Chrome extension override active built-in playback
    if (builtinPlayback !== null) {
      return;
    }
    latestPlayback = payload;
    broadcastToWindows('lyra:playback-update', payload);
    syncDiscordPresence();
    if (!payload) {
      lyricsManager?.reset();
    } else {
      void lyricsManager?.handleTrack({
        videoId: payload.videoId,
        title: payload.title,
        artist: payload.artist,
        duration: payload.duration,
      });
    }
  },
});

function loadRendererUrl(win: BrowserWindow, view?: 'settings' | 'fullscreen' | 'music'): void {
  const query = view ? `?view=${view}` : '';
  if (isDev) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    const base = devServerUrl.replace(/\/$/, '');
    win.loadURL(`${base}/${query}`);
  } else if (packagedRendererUrl) {
    win.loadURL(`${packagedRendererUrl}/${query}`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), {
      search: view ? `view=${view}` : undefined,
    });
  }
}

function createOverlayWindow(): void {
  const settings = settingsStore!.get();
  const bounds = computeOverlayBounds(settings);

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    frame: false,
    transparent: true,
    alwaysOnTop: settings.alwaysOnTop,
    resizable: !settings.locked,
    movable: !settings.locked,
    minWidth: 480,
    minHeight: 140,
    maxWidth: 1400,
    maxHeight: 820,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    applySettingsToOverlay(null, settingsStore!.get());
  });

  const handleBoundsPersist = () => {
    if (isApplyingBounds || !mainWindow || mainWindow.isDestroyed() || !settingsStore) return;
    if (moveDebounceTimer) clearTimeout(moveDebounceTimer);
    moveDebounceTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || !settingsStore) return;
      const b = mainWindow.getBounds();
      const matchedDisplay = screen.getDisplayMatching(b);
      const prev = settingsStore.get();
      const next = settingsStore.update({
        width: b.width,
        height: b.height,
        customX: b.x,
        customY: b.y,
        positionPreset: 'custom',
        selectedMonitorId: matchedDisplay.id,
      });
      if (
        prev.customX !== next.customX ||
        prev.customY !== next.customY ||
        prev.width !== next.width ||
        prev.height !== next.height
      ) {
        broadcastToWindows('lyra:settings-update', next);
      }
    }, 250);
  };

  mainWindow.on('moved', handleBoundsPersist);
  mainWindow.on('resized', handleBoundsPersist);

  loadRendererUrl(mainWindow);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 780,
    height: 680,
    minWidth: 640,
    minHeight: 540,
    title: 'Lyrix Settings',
    backgroundColor: '#0e0c18',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  settingsWindow.once('ready-to-show', () => {
    settingsWindow?.show();
  });

  loadRendererUrl(settingsWindow, 'settings');

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function createMusicWindow(): void {
  if (musicWindow && !musicWindow.isDestroyed()) {
    if (musicWindow.isMinimized()) musicWindow.restore();
    musicWindow.show();
    musicWindow.focus();
    return;
  }

  musicWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 780,
    minHeight: 540,
    title: 'Lyrix Music',
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  musicWindow.once('ready-to-show', () => {
    musicWindow?.show();
  });

  loadRendererUrl(musicWindow, 'music');

  musicWindow.on('closed', () => {
    musicWindow = null;
    if (builtinPlayback !== null) {
      builtinPlayback = null;
      if (wsServer.getStatus() === 'CONNECTED' && lastChromePlayback) {
        latestConnectionStatus = 'CONNECTED';
        latestPlayback = lastChromePlayback;
        broadcastToWindows('lyra:connection-status', 'CONNECTED');
        broadcastToWindows('lyra:playback-update', lastChromePlayback);
        void lyricsManager?.handleTrack({
          videoId: lastChromePlayback.videoId,
          title: lastChromePlayback.title,
          artist: lastChromePlayback.artist,
          duration: lastChromePlayback.duration,
        });
      } else {
        latestConnectionStatus = wsServer.getStatus();
        latestPlayback = null;
        lyricsManager?.reset();
        broadcastToWindows('lyra:connection-status', latestConnectionStatus);
        broadcastToWindows('lyra:playback-update', null);
      }
      syncDiscordPresence();
    }
  });
}

function toggleFullscreenPlayer(forceState?: boolean): boolean {
  const shouldOpen =
    typeof forceState === 'boolean'
      ? forceState
      : !(fullscreenWindow && !fullscreenWindow.isDestroyed());

  if (!shouldOpen) {
    if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
      fullscreenWindow.close();
      fullscreenWindow = null;
    }
    if (mainWindow && !mainWindow.isDestroyed() && settingsStore?.get().visible) {
      mainWindow.showInactive();
    }
    return false;
  }

  if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
    fullscreenWindow.focus();
    return true;
  }

  const display = settingsStore ? resolveTargetDisplay(settingsStore.get()) : screen.getPrimaryDisplay();

  const isDarkBg = settingsStore?.get().backgroundMode === 'dark_solid';

  fullscreenWindow = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    fullscreen: true,
    frame: false,
    resizable: true,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: isDarkBg ? '#0B0B0D' : '#FFFFFF',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  fullscreenWindow.once('ready-to-show', () => {
    if (!fullscreenWindow || fullscreenWindow.isDestroyed()) return;
    fullscreenWindow.setOpacity(0);
    fullscreenWindow.show();
    let step = 0;
    const steps = 10;
    const fadeTimer = setInterval(() => {
      step++;
      if (!fullscreenWindow || fullscreenWindow.isDestroyed()) {
        clearInterval(fadeTimer);
        return;
      }
      fullscreenWindow.setOpacity(Math.min(1, step / steps));
      if (step >= steps) {
        clearInterval(fadeTimer);
      }
    }, 18);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  });

  loadRendererUrl(fullscreenWindow, 'fullscreen');

  fullscreenWindow.on('enter-full-screen', () => {
    fullscreenWindow?.webContents.send('lyra:fullscreen-window-mode', true);
  });

  fullscreenWindow.on('leave-full-screen', () => {
    fullscreenWindow?.webContents.send('lyra:fullscreen-window-mode', false);
  });

  fullscreenWindow.on('closed', () => {
    fullscreenWindow = null;
    if (mainWindow && !mainWindow.isDestroyed() && settingsStore?.get().visible) {
      mainWindow.showInactive();
    }
  });

  return true;
}

// IPC Handlers
ipcMain.handle('app:quit', () => {
  app.quit();
});

ipcMain.handle('window:setOpacity', (_event, opacity: number) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setOpacity(Math.max(0.2, Math.min(1, opacity)));
  }
});

ipcMain.handle('lyra:get-initial-state', () => {
  return {
    connectionStatus: latestConnectionStatus,
    playback: latestPlayback,
    lyricsState: lyricsManager?.getLastResult() ?? {
      state: 'idle',
      trackKey: '',
      lyrics: null,
    },
    settings: settingsStore?.get(),
    monitors: getAvailableMonitors(),
  };
});

ipcMain.handle('lyra:retry-lyrics', async () => {
  if (!lyricsManager) return null;
  return lyricsManager.retryCurrentTrack();
});

ipcMain.handle(
  'lyra:search-lyrics',
  async (_event, query: { title?: string; artist?: string }) => {
    if (!lyricsManager || !query || typeof query.title !== 'string') return [];
    const title = query.title.trim().slice(0, 200);
    const artist = typeof query.artist === 'string' ? query.artist.trim().slice(0, 200) : '';
    if (!title) return [];
    return lyricsManager.searchCandidates({ title, artist });
  },
);

ipcMain.handle('lyra:select-lyrics', (_event, lyrics: LyricsData) => {
  if (!lyricsManager || !lyrics || typeof lyrics !== 'object') return null;
  return lyricsManager.applyManualLyrics(lyrics);
});

ipcMain.handle('lyra:save-song-lyrics', () => {
  if (!lyricsManager) return null;
  return lyricsManager.saveCurrentLyrics();
});

ipcMain.handle('lyra:set-song-offset', (_event, offsetMs: number) => {
  if (!lyricsManager || typeof offsetMs !== 'number' || !Number.isFinite(offsetMs)) return null;
  return lyricsManager.setCurrentSongOffset(offsetMs);
});

ipcMain.handle('lyra:update-settings', (_event, patch: Partial<LyraSettings>) => {
  if (!settingsStore) return null;
  const prev = settingsStore.get();
  const next = settingsStore.update(patch);
  offlineCacheService?.setEnabled(next.offlineCacheEnabled);
  applySettingsAndNotify(prev, next);
  return next;
});

ipcMain.handle('lyra:reset-settings', () => {
  if (!settingsStore) return null;
  const prev = settingsStore.get();
  const next = settingsStore.reset();
  applySettingsAndNotify(prev, next);
  return next;
});

ipcMain.handle('lyra:open-settings', () => {
  createSettingsWindow();
});

ipcMain.handle('lyra:open-music-app', () => {
  createMusicWindow();
});

ipcMain.handle('lyra:toggle-fullscreen', (_event, forceState?: boolean) => {
  return toggleFullscreenPlayer(forceState);
});

ipcMain.handle('lyra:toggle-fullscreen-window-mode', () => {
  if (!fullscreenWindow || fullscreenWindow.isDestroyed()) return true;
  const currentlyFull = fullscreenWindow.isFullScreen();
  if (currentlyFull) {
    fullscreenWindow.setFullScreen(false);
    const display = screen.getDisplayMatching(fullscreenWindow.getBounds());
    const targetW = Math.min(1180, Math.round(display.workArea.width * 0.82));
    const targetH = Math.min(760, Math.round(display.workArea.height * 0.82));
    const targetX = Math.round(display.workArea.x + (display.workArea.width - targetW) / 2);
    const targetY = Math.round(display.workArea.y + (display.workArea.height - targetH) / 2);
    fullscreenWindow.setBounds({ x: targetX, y: targetY, width: targetW, height: targetH });
    return false;
  } else {
    fullscreenWindow.setFullScreen(true);
    return true;
  }
});

ipcMain.handle('lyra:get-monitors', () => {
  return getAvailableMonitors();
});

const VALID_COMMAND_ACTIONS = new Set([
  'TOGGLE_PLAY',
  'NEXT_TRACK',
  'PREV_TRACK',
  'SEEK',
  'SET_VOLUME',
  'TOGGLE_MUTE',
]);

ipcMain.handle('lyra:playback-command', (_event, cmd: PlaybackCommand) => {
  if (!cmd || typeof cmd.action !== 'string' || !VALID_COMMAND_ACTIONS.has(cmd.action)) {
    return false;
  }
  if (cmd.value !== undefined && (typeof cmd.value !== 'number' || !Number.isFinite(cmd.value))) {
    return false;
  }
  // Route commands exclusively to the active priority source
  if (builtinPlayback !== null && musicWindow && !musicWindow.isDestroyed()) {
    musicWindow.webContents.send('lyra:builtin-command', cmd);
    return true;
  }
  return wsServer.sendCommand(cmd);
});

ipcMain.handle(
  'lyra:sync-builtin-playback',
  (_event, payload: Omit<PlaybackPayload, 'type' | 'receivedAt'> | null) => {
    if (!payload) {
      builtinPlayback = null;
      // Fallback to Chrome extension if it is connected with active playback
      if (wsServer.getStatus() === 'CONNECTED' && lastChromePlayback) {
        latestConnectionStatus = 'CONNECTED';
        latestPlayback = lastChromePlayback;
        broadcastToWindows('lyra:connection-status', 'CONNECTED');
        broadcastToWindows('lyra:playback-update', lastChromePlayback);
        void lyricsManager?.handleTrack({
          videoId: lastChromePlayback.videoId,
          title: lastChromePlayback.title,
          artist: lastChromePlayback.artist,
          duration: lastChromePlayback.duration,
        });
      } else {
        latestConnectionStatus = wsServer.getStatus();
        latestPlayback = null;
        lyricsManager?.reset();
        broadcastToWindows('lyra:connection-status', latestConnectionStatus);
        broadcastToWindows('lyra:playback-update', null);
      }
      syncDiscordPresence();
      return true;
    }

    if (typeof payload.title !== 'string' || !payload.title.trim()) {
      return false;
    }

    const fullPayload: PlaybackPayload = {
      type: 'PLAYBACK_UPDATE',
      videoId: typeof payload.videoId === 'string' ? payload.videoId : undefined,
      title: payload.title.trim().slice(0, 300),
      artist: typeof payload.artist === 'string' ? payload.artist.trim().slice(0, 300) : 'YouTube',
      album: typeof payload.album === 'string' && payload.album.trim() ? payload.album.trim().slice(0, 300) : undefined,
      artwork: typeof payload.artwork === 'string' ? payload.artwork : undefined,
      currentTime: Number.isFinite(payload.currentTime) && payload.currentTime >= 0 ? payload.currentTime : 0,
      duration: Number.isFinite(payload.duration) && payload.duration >= 0 ? payload.duration : 0,
      paused: Boolean(payload.paused),
      buffering: Boolean(payload.buffering),
      volume: typeof payload.volume === 'number' ? payload.volume : 1,
      muted: Boolean(payload.muted),
      receivedAt: Date.now(),
    };

    // Priority 1: Built-in playback always overrides Chrome extension
    builtinPlayback = fullPayload;
    recordMainPlayHistory(fullPayload);
    latestConnectionStatus = 'CONNECTED';
    latestPlayback = fullPayload;
    broadcastToWindows('lyra:connection-status', 'CONNECTED');
    broadcastToWindows('lyra:playback-update', fullPayload);
    syncDiscordPresence();

    void lyricsManager?.handleTrack({
      videoId: fullPayload.videoId,
      title: fullPayload.title,
      artist: fullPayload.artist,
      duration: fullPayload.duration,
    });

    return true;
  },
);

function extractYtInitialData(html: string): Record<string, unknown> | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf('{', idx + marker.length);
    if (start === -1) continue;
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            try {
              return JSON.parse(html.slice(start, i + 1)) as Record<string, unknown>;
            } catch {
              return null;
            }
          }
        }
      }
    }
  }
  return null;
}

function collectPlaylistVideoRenderers(node: unknown, out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectPlaylistVideoRenderers(item, out);
    return;
  }
  const rec = node as Record<string, unknown>;
  if (rec.playlistVideoRenderer && typeof rec.playlistVideoRenderer === 'object') {
    out.push(rec.playlistVideoRenderer as Record<string, unknown>);
    return;
  }
  for (const val of Object.values(rec)) {
    collectPlaylistVideoRenderers(val, out);
  }
}

function readYtText(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const rec = obj as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof rec.simpleText === 'string') return rec.simpleText;
  if (Array.isArray(rec.runs)) return rec.runs.map((r) => r.text ?? '').join('');
  return '';
}

ipcMain.handle('lyra:fetch-yt-playlist', async (_event, playlistId: string) => {
  if (typeof playlistId !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(playlistId.trim())) {
    throw new Error('Invalid YouTube playlist ID');
  }
  const cleanId = playlistId.trim();
  const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(cleanId)}`;
  const apiKey = secretStore?.getYouTubeApiKey() || '';

  if (apiKey) {
    try {
      const metaParams = new URLSearchParams({
        part: 'snippet',
        id: cleanId,
        key: apiKey,
      });
      const itemsParams = new URLSearchParams({
        part: 'snippet,contentDetails',
        playlistId: cleanId,
        maxResults: '50',
        key: apiKey,
      });
      const [metaRes, itemsRes] = await Promise.all([
        fetch(`${YT_DATA_API_BASE}/playlists?${metaParams.toString()}`),
        fetch(`${YT_DATA_API_BASE}/playlistItems?${itemsParams.toString()}`),
      ]);
      if (itemsRes.ok) {
        const metaJson = metaRes.ok
          ? ((await metaRes.json()) as {
              items?: Array<{
                snippet?: {
                  title?: string;
                  channelTitle?: string;
                  thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
                };
              }>;
            })
          : { items: [] };
        const itemsJson = (await itemsRes.json()) as {
          items?: Array<{
            snippet?: {
              title?: string;
              videoOwnerChannelTitle?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              resourceId?: { videoId?: string };
            };
            contentDetails?: { videoId?: string };
          }>;
        };

        const plSnippet = metaJson.items?.[0]?.snippet;
        const plTitle = plSnippet?.title?.trim() || 'Imported YouTube Playlist';
        const plAuthor = plSnippet?.channelTitle?.trim();
        const rawItems = itemsJson.items ?? [];
        const videoIds = rawItems
          .map((i) => i.contentDetails?.videoId || i.snippet?.resourceId?.videoId)
          .filter((id): id is string => Boolean(id));

        const durationMap = new Map<string, number>();
        if (videoIds.length > 0) {
          try {
            const vidParams = new URLSearchParams({
              part: 'contentDetails',
              id: videoIds.slice(0, 50).join(','),
              key: apiKey,
            });
            const vidRes = await fetch(`${YT_DATA_API_BASE}/videos?${vidParams.toString()}`);
            if (vidRes.ok) {
              const vidJson = (await vidRes.json()) as {
                items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
              };
              for (const v of vidJson.items ?? []) {
                if (v.id && v.contentDetails?.duration) {
                  durationMap.set(v.id, parseIsoDurationSec(v.contentDetails.duration));
                }
              }
            }
          } catch {
            // Optional duration enrichment
          }
        }

        const apiTracks = rawItems
          .map((item) => {
            const vid = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
            const title = item.snippet?.title?.trim();
            if (!vid || !title || title === 'Deleted video' || title === 'Private video') {
              return null;
            }
            const artist = (item.snippet?.videoOwnerChannelTitle || plAuthor || 'YouTube')
              .replace(/\s*-\s*Topic$/i, '')
              .trim();
            const artworkUrl =
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
            return {
              id: `yt-${vid}`,
              videoId: vid,
              title,
              artist,
              album: plTitle,
              durationSec: durationMap.get(vid) ?? 0,
              artworkUrl,
            };
          })
          .filter((t): t is NonNullable<typeof t> => t !== null);

        if (apiTracks.length > 0) {
          return {
            playlistId: cleanId,
            title: plTitle,
            subtitle: plAuthor ? `By ${plAuthor}` : 'YouTube Playlist',
            artworkUrl:
              plSnippet?.thumbnails?.high?.url ||
              plSnippet?.thumbnails?.medium?.url ||
              apiTracks[0]?.artworkUrl,
            tracks: apiTracks,
          };
        }
      }
    } catch {
      // Fall through to public resolver
    }
  }

  let oembedTitle = '';
  let oembedAuthor = '';
  let oembedThumb: string | undefined;
  try {
    const oRes = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(playlistUrl)}&format=json`,
    );
    if (oRes.ok) {
      const oJson = (await oRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      oembedTitle = oJson.title?.trim() ?? '';
      oembedAuthor = oJson.author_name?.trim() ?? '';
      oembedThumb = oJson.thumbnail_url;
    }
  } catch {
    // Optional metadata
  }

  const pageRes = await fetch(playlistUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!pageRes.ok) {
    throw new Error(`Failed to load YouTube playlist (${pageRes.status})`);
  }
  const html = await pageRes.text();
  const initialData = extractYtInitialData(html);
  if (!initialData) {
    throw new Error('Could not parse playlist data. Make sure the playlist is public or unlisted.');
  }

  const renderers: Array<Record<string, unknown>> = [];
  collectPlaylistVideoRenderers(initialData, renderers);

  const seen = new Set<string>();
  const tracks = renderers
    .map((r) => {
      const videoId = typeof r.videoId === 'string' ? r.videoId : '';
      if (!videoId || seen.has(videoId)) return null;
      seen.add(videoId);
      const title = readYtText(r.title).trim() || `YouTube Video (${videoId})`;
      const artist =
        readYtText(r.shortBylineText).replace(/\s*-\s*Topic$/i, '').trim() ||
        oembedAuthor ||
        'YouTube';
      const lenSec = parseInt(String(r.lengthSeconds ?? '0'), 10);
      const durationSec = Number.isFinite(lenSec) && lenSec > 0 ? lenSec : 0;
      const thumbs = (r.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)
        ?.thumbnails;
      const artworkUrl =
        thumbs?.[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      return {
        id: `yt-${videoId}`,
        videoId,
        title,
        artist,
        album: oembedTitle || 'YouTube Playlist',
        durationSec,
        artworkUrl,
      };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  if (tracks.length === 0) {
    throw new Error('No playable tracks found in this playlist.');
  }

  return {
    playlistId: cleanId,
    title: oembedTitle || 'Imported YouTube Playlist',
    subtitle: oembedAuthor ? `By ${oembedAuthor}` : 'YouTube Playlist',
    artworkUrl: oembedThumb || tracks[0]?.artworkUrl,
    tracks,
  };
});

const YT_DATA_API_BASE = 'https://www.googleapis.com/youtube/v3';

function parseIsoDurationSec(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}

ipcMain.handle('lyra:get-api-key-status', () => {
  return secretStore?.getStatus() ?? { configured: false, source: 'none' as const };
});

ipcMain.handle('lyra:get-discord-rpc-status', () => {
  return discordRpc?.getStatus() ?? { enabled: false, connected: false };
});

ipcMain.handle('lyra:get-play-history', () => {
  return playHistory;
});

ipcMain.handle('lyra:clear-play-history', () => {
  playHistory = [];
  lastHistoryKey = '';
  savePlayHistoryToDisk();
  return true;
});

ipcMain.handle('lyra:get-atmosphere-state', () => {
  return atmosphereService?.getState() ?? null;
});

ipcMain.handle('lyra:refresh-atmosphere', () => {
  return atmosphereService?.refresh() ?? null;
});

ipcMain.handle('lyra:set-youtube-api-key', (_event, rawKey: string) => {
  if (!secretStore || typeof rawKey !== 'string') {
    return { configured: false, source: 'none' as const };
  }
  return secretStore.setCustomYouTubeApiKey(rawKey);
});

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const rawSearchCache = new Map<string, { candidates: RawYouTubeCandidate[]; expiresAt: number }>();

async function fetchYouTubeSearchQuery(
  q: string,
  apiKey: string,
): Promise<RawYouTubeCandidate[]> {
  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10',
    maxResults: '10',
    q,
    key: apiKey,
  });

  const searchRes = await fetch(`${YT_DATA_API_BASE}/search?${searchParams.toString()}`);
  if (!searchRes.ok) {
    const errBody = (await searchRes.json().catch(() => ({}))) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    const reason = errBody.error?.errors?.[0]?.reason || '';
    if (searchRes.status === 403 && /quota|limit/i.test(reason + (errBody.error?.message || ''))) {
      throw new Error('YouTube API daily quota exceeded. Try again later or paste a direct URL.');
    }
    if (searchRes.status === 429) {
      throw new Error('YouTube API rate limit reached. Please wait a moment.');
    }
    throw new Error(errBody.error?.message || `YouTube API error (${searchRes.status})`);
  }

  const searchJson = (await searchRes.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        description?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };

  return (searchJson.items ?? [])
    .filter((i) => Boolean(i.id?.videoId))
    .map((i) => {
      const vid = i.id!.videoId!;
      return {
        videoId: vid,
        title: i.snippet?.title || 'Untitled',
        channelTitle: i.snippet?.channelTitle || 'YouTube',
        description: i.snippet?.description || '',
        artworkUrl:
          i.snippet?.thumbnails?.high?.url ||
          i.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        durationSec: 0,
        querySource: q,
      };
    });
}

ipcMain.handle('lyra:get-offline-cache-stats', () => {
  return (
    offlineCacheService?.getStats() ?? {
      enabled: true,
      count: 0,
      maxCount: 30,
      totalBytes: 0,
    }
  );
});

ipcMain.handle('lyra:clear-offline-cache', () => {
  return (
    offlineCacheService?.clear() ?? {
      enabled: true,
      count: 0,
      maxCount: 30,
      totalBytes: 0,
    }
  );
});

ipcMain.handle(
  'lyra:youtube-search',
  async (_event, query: string, mode: SearchMode = 'original_first') => {
    const apiKey = secretStore?.getYouTubeApiKey() || '';
    if (!apiKey) {
      throw new Error('NO_API_KEY');
    }
    if (typeof query !== 'string' || !query.trim()) {
      return [];
    }

    const cleanQuery = query.trim();
    const safeMode: SearchMode =
      mode === 'all_versions' || mode === 'audio_only' ? mode : 'original_first';
    const cacheKey = cleanQuery.toLowerCase().replace(/\s+/g, ' ');
    const cached = rawSearchCache.get(cacheKey);

    let uniqueCandidates: RawYouTubeCandidate[];
    if (cached && cached.expiresAt > Date.now()) {
      uniqueCandidates = cached.candidates;
    } else {
      const queries = buildSearchQueries(cleanQuery, safeMode);
      const settled = await Promise.allSettled(
        queries.map((q) => fetchYouTubeSearchQuery(q, apiKey)),
      );

      const collected: RawYouTubeCandidate[] = [];
      let firstError: Error | null = null;
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          collected.push(...res.value);
        } else if (!firstError) {
          firstError = res.reason instanceof Error ? res.reason : new Error(String(res.reason));
        }
      }

      if (collected.length === 0 && firstError) {
        throw firstError;
      }

      uniqueCandidates = deduplicateCandidates(collected);
      const videoIds = uniqueCandidates.map((c) => c.videoId).slice(0, 50);

      if (videoIds.length > 0) {
        const durationMap = new Map<string, number>();
        try {
          const vidParams = new URLSearchParams({
            part: 'contentDetails',
            id: videoIds.join(','),
            key: apiKey,
          });
          const vidRes = await fetch(`${YT_DATA_API_BASE}/videos?${vidParams.toString()}`);
          if (vidRes.ok) {
            const vidJson = (await vidRes.json()) as {
              items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
            };
            for (const v of vidJson.items ?? []) {
              if (v.id && v.contentDetails?.duration) {
                durationMap.set(v.id, parseIsoDurationSec(v.contentDetails.duration));
              }
            }
          }
        } catch {
          // Duration enrichment optional
        }

        uniqueCandidates = uniqueCandidates.map((c) => ({
          ...c,
          durationSec: durationMap.get(c.videoId) ?? c.durationSec,
        }));
      }

      if (rawSearchCache.size >= 80) {
        const oldestKey = rawSearchCache.keys().next().value;
        if (oldestKey) rawSearchCache.delete(oldestKey);
      }
      rawSearchCache.set(cacheKey, {
        candidates: uniqueCandidates,
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      });
    }

    return rankAndScoreResults(uniqueCandidates, cleanQuery, safeMode);
  },
);

app.whenReady().then(async () => {
  if (!isDev) {
    try {
      await startPackagedRendererServer();
    } catch (err) {
      console.error('[Lyrix] Failed to start local renderer server:', err);
    }
  }
  const userDataDir = app.getPath('userData');
  loadEnvFile([app.getAppPath(), process.cwd(), process.resourcesPath]);
  secretStore = new SecretStore(path.join(userDataDir, 'lyra-secrets.bin'));
  settingsStore = new SettingsStore(path.join(userDataDir, 'lyra-settings.json'));
  historyFilePath = path.join(userDataDir, 'lyra-play-history.json');
  loadPlayHistoryFromDisk();
  discordRpc = new DiscordRpcService(
    process.env.LYRA_DISCORD_CLIENT_ID || '1577209542092263465',
  );
  discordRpc.setEnabled(settingsStore.get().discordRpcEnabled);

  const cachePath = path.join(userDataDir, 'lyra-lyrics-cache.json');
  const savedLyricsPath = path.join(userDataDir, 'lyra-saved-lyrics.json');
  atmosphereService = new AtmosphereService((state) => {
    broadcastToWindows('lyra:atmosphere-update', state);
  });
  atmosphereService.applySettings(settingsStore.get());
  offlineCacheService = new OfflineCacheService(
    userDataDir,
    settingsStore.get().offlineCacheEnabled,
  );

  lyricsManager = new LyricsManager({
    cache: new LyricsCache(cachePath),
    savedStore: new SavedLyricsStore(savedLyricsPath),
    onStateChange: (event: LyricsResultEvent) => {
      broadcastToWindows('lyra:lyrics-update', event);
      atmosphereService?.handleLyrics(event);
    },
  });

  trayManager = new LyraTrayManager({
    onToggleVisibility: () => {
      if (!settingsStore) return;
      const prev = settingsStore.get();
      const next = settingsStore.update({ visible: !prev.visible });
      applySettingsAndNotify(prev, next);
    },
    onToggleLock: () => {
      if (!settingsStore) return;
      const prev = settingsStore.get();
      const next = settingsStore.update({ locked: !prev.locked });
      applySettingsAndNotify(prev, next);
    },
    onToggleClickThrough: () => {
      if (!settingsStore) return;
      const prev = settingsStore.get();
      const next = settingsStore.update({ clickThrough: !prev.clickThrough });
      applySettingsAndNotify(prev, next);
    },
    onSetDisplayMode: (mode) => {
      if (!settingsStore) return;
      const prev = settingsStore.get();
      const next = settingsStore.update({ displayMode: mode });
      applySettingsAndNotify(prev, next);
    },
    onOpenSettings: () => createSettingsWindow(),
    onOpenMusicApp: () => createMusicWindow(),
    onToggleFullscreen: () => {
      toggleFullscreenPlayer();
    },
    onQuit: () => app.quit(),
  });

  if (!isDev && packagedRendererUrl) {
    const appOrigin = packagedRendererUrl;
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      // Only apply our app CSP to our own local renderer server, never to YouTube embed/media responses
      if (!details.url.startsWith(appOrigin)) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' https: data:; media-src 'self' https: blob:; connect-src 'self' https: wss:; frame-src https://www.youtube.com https://www.youtube-nocookie.com;",
          ],
        },
      });
    });
  }

  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      const origin = (request as { securityOrigin?: string }).securityOrigin ?? '';
      const isTrustedAppOrigin =
        origin.startsWith('http://localhost') ||
        origin.startsWith('http://127.0.0.1') ||
        origin.startsWith('file://');

      if (!isTrustedAppOrigin) {
        callback({});
        return;
      }

      desktopCapturer
        .getSources({ types: ['screen'] })
        .then((sources) => {
          if (sources.length > 0) {
            callback({ video: sources[0], audio: 'loopback' });
          } else {
            callback({});
          }
        })
        .catch(() => {
          callback({});
        });
    },
    { useSystemPicker: false },
  );

  wsServer.start();
  createMusicWindow();
  createOverlayWindow();

  const initialSettings = settingsStore.get();
  trayManager.init(initialSettings);
  registerShortcuts(initialSettings);
  applyStartupSetting(initialSettings.startWithWindows);

  const handleDisplayChange = () => {
    if (!settingsStore) return;
    const monitors = getAvailableMonitors();
    broadcastToWindows('lyra:monitors-update', monitors);

    const current = settingsStore.get();
    const stillExists =
      current.selectedMonitorId === null ||
      monitors.some((m) => m.id === current.selectedMonitorId);
    if (!stillExists) {
      const next = settingsStore.update({
        selectedMonitorId: screen.getPrimaryDisplay().id,
        positionPreset: current.positionPreset === 'custom' ? 'bottom' : current.positionPreset,
      });
      applySettingsAndNotify(current, next);
    } else {
      applySettingsToOverlay(null, current);
    }
  };

  screen.on('display-added', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
  screen.on('display-metrics-changed', handleDisplayChange);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  discordRpc?.destroy();
  trayManager?.destroy();
  wsServer.stop();
});

app.on('window-all-closed', () => {
  if (!settingsStore?.get().minimizeToTray) {
    app.quit();
  }
});

app.on('activate', () => {
  if (!mainWindow) {
    createOverlayWindow();
  }
});
