import type { LyricsData, LyricsResultEvent } from './services/lyrics/LyricsProvider';
import type { LyraSettings, MonitorInfo } from './types/settings';

declare global {
  type ConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';

  interface LivePlaybackPayload {
    type: 'TRACK_CHANGED' | 'PLAYBACK_UPDATE' | 'PLAYBACK_PAUSED' | 'PLAYBACK_RESUMED';
    videoId?: string;
    title: string;
    artist: string;
    album?: string;
    artwork?: string;
    currentTime: number;
    duration: number;
    paused: boolean;
    buffering?: boolean;
    volume?: number;
    muted?: boolean;
    receivedAt: number;
  }

  interface InitialLyraState {
    connectionStatus: ConnectionStatus;
    playback: LivePlaybackPayload | null;
    lyricsState: LyricsResultEvent;
    settings?: LyraSettings;
    monitors?: MonitorInfo[];
  }

  /** Types exposed by the Electron preload script */
  interface LyraAPI {
    quit: () => Promise<void>;
    setOpacity: (opacity: number) => Promise<void>;
    platform: string;
    getInitialState: () => Promise<InitialLyraState>;
    onPlaybackUpdate: (callback: (payload: LivePlaybackPayload | null) => void) => () => void;
    onConnectionStatus: (callback: (status: ConnectionStatus) => void) => () => void;
    onLyricsUpdate: (callback: (event: LyricsResultEvent) => void) => () => void;
    retryLyrics: () => Promise<LyricsResultEvent | null>;
    searchLyrics: (query: { title: string; artist: string }) => Promise<LyricsData[]>;
    selectLyrics: (lyrics: LyricsData) => Promise<LyricsResultEvent | null>;
    saveSongLyrics: () => Promise<LyricsResultEvent | null>;
    setSongLyricsOffset: (offsetMs: number) => Promise<LyricsResultEvent | null>;
    sendPlaybackCommand: (cmd: {
      action: 'TOGGLE_PLAY' | 'NEXT_TRACK' | 'PREV_TRACK' | 'SEEK' | 'SET_VOLUME' | 'TOGGLE_MUTE';
      value?: number;
    }) => Promise<boolean>;
    fetchYouTubePlaylist: (playlistId: string) => Promise<{
      playlistId: string;
      title: string;
      subtitle: string;
      artworkUrl?: string;
      tracks: Array<{
        id: string;
        videoId: string;
        title: string;
        artist: string;
        album: string;
        durationSec: number;
        artworkUrl?: string;
      }>;
    }>;
    searchYouTube: (
      query: string,
      mode?: 'original_first' | 'all_versions' | 'audio_only',
    ) => Promise<
      Array<{
        id: string;
        videoId: string;
        title: string;
        artist: string;
        album: string;
        channelTitle?: string;
        durationSec: number;
        artworkUrl?: string;
        score?: number;
        confidence?: 'high' | 'medium' | 'low';
        isOfficial?: boolean;
        versionTag?: string;
      }>
    >;
    getApiKeyStatus: () => Promise<{
      configured: boolean;
      source: 'custom' | 'env' | 'none';
    }>;
    setYouTubeApiKey: (rawKey: string) => Promise<{
      configured: boolean;
      source: 'custom' | 'env' | 'none';
    }>;
    getDiscordRpcStatus: () => Promise<{
      enabled: boolean;
      connected: boolean;
    }>;
    getPlayHistory: () => Promise<
      Array<{
        id: string;
        videoId?: string;
        title: string;
        artist: string;
        album: string;
        durationSec: number;
        artworkUrl?: string;
      }>
    >;
    clearPlayHistory: () => Promise<boolean>;
    getOfflineCacheStats: () => Promise<{
      enabled: boolean;
      count: number;
      maxCount: number;
      totalBytes: number;
    }>;
    clearOfflineCache: () => Promise<{
      enabled: boolean;
      count: number;
      maxCount: number;
      totalBytes: number;
    }>;
    getAtmosphereState: () => Promise<{
      enabled: boolean;
      trackKey: string;
      mood: string;
      style: string;
      imageUrl: string;
      fallbackUrl: string;
      albumArtwork?: string;
      sceneLabel: string;
      analysisSource: 'lyrics+metadata' | 'metadata_only';
      updatedAt: number;
    } | null>;
    refreshAtmosphere: () => Promise<{
      enabled: boolean;
      trackKey: string;
      mood: string;
      style: string;
      imageUrl: string;
      fallbackUrl: string;
      albumArtwork?: string;
      sceneLabel: string;
      analysisSource: 'lyrics+metadata' | 'metadata_only';
      updatedAt: number;
    } | null>;
    onAtmosphereUpdate: (
      callback: (
        state: {
          enabled: boolean;
          trackKey: string;
          mood: string;
          style: string;
          imageUrl: string;
          fallbackUrl: string;
          albumArtwork?: string;
          sceneLabel: string;
          analysisSource: 'lyrics+metadata' | 'metadata_only';
          updatedAt: number;
        } | null,
      ) => void,
    ) => () => void;
    syncBuiltinPlayback: (
      payload: Omit<LivePlaybackPayload, 'type' | 'receivedAt'> | null,
    ) => Promise<boolean>;
    onBuiltinCommand: (
      callback: (cmd: {
        action: 'TOGGLE_PLAY' | 'NEXT_TRACK' | 'PREV_TRACK' | 'SEEK' | 'SET_VOLUME' | 'TOGGLE_MUTE';
        value?: number;
      }) => void,
    ) => () => void;
    updateSettings: (patch: Partial<LyraSettings>) => Promise<LyraSettings | null>;
    resetSettings: () => Promise<LyraSettings | null>;
    openSettings: () => Promise<void>;
    openMusicApp: () => Promise<void>;
    toggleFullscreen: (forceState?: boolean) => Promise<boolean>;
    toggleFullscreenWindowMode: () => Promise<boolean>;
    onFullscreenWindowMode: (callback: (isFull: boolean) => void) => () => void;
    getMonitors: () => Promise<MonitorInfo[]>;
    onSettingsUpdate: (callback: (settings: LyraSettings) => void) => () => void;
    onMonitorsUpdate: (callback: (monitors: MonitorInfo[]) => void) => () => void;
  }

  interface Window {
    lyraAPI?: LyraAPI;
  }

  /** A single timed word in a lyrics line */
  interface TimedWord {
    text: string;
    /** Start time in seconds */
    start: number;
    /** End time in seconds */
    end: number;
  }

  /** Song metadata */
  interface SongInfo {
    title: string;
    artist: string;
    duration: number;
  }

  /** Playback state returned by the usePlayback hook */
  interface PlaybackState {
    /** Current playback position in seconds */
    currentTime: number;
    /** Whether playback is paused */
    isPaused: boolean;
    /** Whether live playback is buffering */
    isBuffering: boolean;
    /** Song duration in seconds */
    duration: number;
    /** Active song metadata (live YouTube Music or mock fallback) */
    song: SongInfo & { artwork?: string };
    /** Current volume (0..1) and mute state */
    volume: number;
    isMuted: boolean;
    /** WebSocket connection status */
    connectionStatus: ConnectionStatus;
    /** True when displaying live YouTube Music playback */
    isLive: boolean;
    /** Current Stage 3 lyrics retrieval state and normalized lyrics */
    lyricsState: LyricsResultEvent;
    /** Toggle pause / resume (mock or live YTM) */
    togglePause: () => void;
    /** Seek to target time in seconds */
    seekTo: (seconds: number) => void;
    /** Skip to next/previous track on YouTube Music */
    nextTrack: () => void;
    prevTrack: () => void;
    /** Set volume or toggle mute on YouTube Music */
    setVolume: (vol: number) => void;
    toggleMute: () => void;
    /** Manually retry / refresh lyrics retrieval for the current track */
    retryLyrics: () => void;
    /** Search lyrics manually across providers */
    searchLyrics: (title: string, artist: string) => Promise<LyricsData[]>;
    /** Apply manually chosen lyrics */
    selectLyrics: (lyrics: LyricsData) => Promise<void>;
    /** Permanently save the current song's lyrics */
    saveCurrentLyrics: () => Promise<void>;
    /** Save per-song audio sync offset in ms */
    setSongOffset: (offsetMs: number) => Promise<void>;
  }
}

export {};
