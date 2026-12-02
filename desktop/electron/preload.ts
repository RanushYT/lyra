import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  ConnectionStatus,
  PlaybackCommand,
  PlaybackPayload,
} from './wsServer';
import type { LyricsData, LyricsResultEvent } from '../src/services/lyrics/LyricsProvider';
import type { LyraSettings, MonitorInfo } from '../src/types/settings';

/**
 * Secure preload script.
 * Exposes only specific, controlled APIs to the renderer via contextBridge.
 * No unrestricted Node.js or IPC access is provided.
 */
contextBridge.exposeInMainWorld('lyraAPI', {
  /** Request the application to quit */
  quit: () => ipcRenderer.invoke('app:quit'),

  /** Set the overlay window opacity (0.0 – 1.0) */
  setOpacity: (opacity: number) => ipcRenderer.invoke('window:setOpacity', opacity),

  /** Platform identifier */
  platform: process.platform,

  /** Fetch current WebSocket status, playback state, lyrics, settings, and monitors */
  getInitialState: () => ipcRenderer.invoke('lyra:get-initial-state'),

  /** Subscribe to real-time playback updates from YouTube Music */
  onPlaybackUpdate: (callback: (payload: PlaybackPayload | null) => void) => {
    const listener = (_event: IpcRendererEvent, payload: PlaybackPayload | null) => {
      callback(payload);
    };
    ipcRenderer.on('lyra:playback-update', listener);
    return () => {
      ipcRenderer.removeListener('lyra:playback-update', listener);
    };
  },

  /** Subscribe to WebSocket connection status changes */
  onConnectionStatus: (callback: (status: ConnectionStatus) => void) => {
    const listener = (_event: IpcRendererEvent, status: ConnectionStatus) => {
      callback(status);
    };
    ipcRenderer.on('lyra:connection-status', listener);
    return () => {
      ipcRenderer.removeListener('lyra:connection-status', listener);
    };
  },

  /** Subscribe to automatic lyrics retrieval updates */
  onLyricsUpdate: (callback: (event: LyricsResultEvent) => void) => {
    const listener = (_event: IpcRendererEvent, event: LyricsResultEvent) => {
      callback(event);
    };
    ipcRenderer.on('lyra:lyrics-update', listener);
    return () => {
      ipcRenderer.removeListener('lyra:lyrics-update', listener);
    };
  },

  /** Request a manual retry / refresh for the current track's lyrics */
  retryLyrics: () => ipcRenderer.invoke('lyra:retry-lyrics'),

  /** Manually search lyrics by title and artist across providers */
  searchLyrics: (query: { title: string; artist: string }) =>
    ipcRenderer.invoke('lyra:search-lyrics', query),

  /** Apply manually selected lyrics to the current track */
  selectLyrics: (lyrics: LyricsData) =>
    ipcRenderer.invoke('lyra:select-lyrics', lyrics),

  /** Permanently save the current song's lyrics */
  saveSongLyrics: () => ipcRenderer.invoke('lyra:save-song-lyrics'),

  /** Save per-song audio sync offset (ms) */
  setSongLyricsOffset: (offsetMs: number) =>
    ipcRenderer.invoke('lyra:set-song-offset', offsetMs),

  /** Send a validated playback control command to YouTube Music */
  sendPlaybackCommand: (cmd: PlaybackCommand) =>
    ipcRenderer.invoke('lyra:playback-command', cmd),

  /** Fetch public/unlisted YouTube playlist tracks by playlist ID */
  fetchYouTubePlaylist: (playlistId: string) =>
    ipcRenderer.invoke('lyra:fetch-yt-playlist', playlistId),

  /** Search YouTube music via secure main-process API key & ranking engine */
  searchYouTube: (query: string, mode?: 'original_first' | 'all_versions' | 'audio_only') =>
    ipcRenderer.invoke('lyra:youtube-search', query, mode),

  /** Check whether a YouTube API key is configured (never returns raw key) */
  getApiKeyStatus: () => ipcRenderer.invoke('lyra:get-api-key-status'),

  /** Store or clear an encrypted custom YouTube API key via OS safeStorage */
  setYouTubeApiKey: (rawKey: string) =>
    ipcRenderer.invoke('lyra:set-youtube-api-key', rawKey),

  /** Check Discord Rich Presence connection status */
  getDiscordRpcStatus: () => ipcRenderer.invoke('lyra:get-discord-rpc-status'),

  /** Get play history recorded by the main process (including Chrome extension plays) */
  getPlayHistory: () => ipcRenderer.invoke('lyra:get-play-history'),

  /** Clear main-process play history */
  clearPlayHistory: () => ipcRenderer.invoke('lyra:clear-play-history'),

  /** Get offline cache stats (last 30 songs) */
  getOfflineCacheStats: () => ipcRenderer.invoke('lyra:get-offline-cache-stats'),

  /** Clear offline cache */
  clearOfflineCache: () => ipcRenderer.invoke('lyra:clear-offline-cache'),

  /** Get current Dynamic Atmosphere background state */
  getAtmosphereState: () => ipcRenderer.invoke('lyra:get-atmosphere-state'),

  /** Manually refresh Dynamic Atmosphere background */
  refreshAtmosphere: () => ipcRenderer.invoke('lyra:refresh-atmosphere'),

  /** Subscribe to Dynamic Atmosphere updates */
  onAtmosphereUpdate: (callback: (state: unknown) => void) => {
    const listener = (_event: IpcRendererEvent, state: unknown) => {
      callback(state);
    };
    ipcRenderer.on('lyra:atmosphere-update', listener);
    return () => {
      ipcRenderer.removeListener('lyra:atmosphere-update', listener);
    };
  },

  /** Sync built-in YouTube IFrame playback with LyricsManager and Overlay */
  syncBuiltinPlayback: (payload: Omit<PlaybackPayload, 'type' | 'receivedAt'> | null) =>
    ipcRenderer.invoke('lyra:sync-builtin-playback', payload),

  /** Subscribe to playback control commands routed from Overlay/Fullscreen to built-in player */
  onBuiltinCommand: (callback: (cmd: PlaybackCommand) => void) => {
    const listener = (_event: IpcRendererEvent, cmd: PlaybackCommand) => {
      callback(cmd);
    };
    ipcRenderer.on('lyra:builtin-command', listener);
    return () => {
      ipcRenderer.removeListener('lyra:builtin-command', listener);
    };
  },

  /** Update user customization settings */
  updateSettings: (patch: Partial<LyraSettings>) =>
    ipcRenderer.invoke('lyra:update-settings', patch),

  /** Reset customization settings to defaults */
  resetSettings: () => ipcRenderer.invoke('lyra:reset-settings'),

  /** Open the dedicated Settings window */
  openSettings: () => ipcRenderer.invoke('lyra:open-settings'),

  /** Open or focus the Lyra Music desktop window */
  openMusicApp: () => ipcRenderer.invoke('lyra:open-music-app'),

  /** Toggle the full-screen player window */
  toggleFullscreen: (forceState?: boolean) =>
    ipcRenderer.invoke('lyra:toggle-fullscreen', forceState),
  toggleFullscreenWindowMode: () =>
    ipcRenderer.invoke('lyra:toggle-fullscreen-window-mode'),
  onFullscreenWindowMode: (callback: (isFull: boolean) => void) => {
    const listener = (_event: IpcRendererEvent, isFull: boolean) => {
      callback(isFull);
    };
    ipcRenderer.on('lyra:fullscreen-window-mode', listener);
    return () => {
      ipcRenderer.removeListener('lyra:fullscreen-window-mode', listener);
    };
  },

  /** Fetch connected monitors */
  getMonitors: () => ipcRenderer.invoke('lyra:get-monitors'),

  /** Subscribe to settings changes */
  onSettingsUpdate: (callback: (settings: LyraSettings) => void) => {
    const listener = (_event: IpcRendererEvent, settings: LyraSettings) => {
      callback(settings);
    };
    ipcRenderer.on('lyra:settings-update', listener);
    return () => {
      ipcRenderer.removeListener('lyra:settings-update', listener);
    };
  },

  /** Subscribe to monitor layout changes */
  onMonitorsUpdate: (callback: (monitors: MonitorInfo[]) => void) => {
    const listener = (_event: IpcRendererEvent, monitors: MonitorInfo[]) => {
      callback(monitors);
    };
    ipcRenderer.on('lyra:monitors-update', listener);
    return () => {
      ipcRenderer.removeListener('lyra:monitors-update', listener);
    };
  },
});
