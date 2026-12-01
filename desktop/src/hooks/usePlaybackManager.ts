import { useCallback, useEffect, useRef, useState } from 'react';
import { PlaybackManager } from '../services/playback/PlaybackManager';
import { ChromeExtensionAdapter } from '../services/playback/ChromeExtensionAdapter';
import { YouTubePlaybackAdapter } from '../services/playback/YouTubePlaybackAdapter';
import type {
  PlaybackMetadata,
  PlaybackSnapshot,
  PlaybackSourceId,
} from '../services/playback/PlaybackSource';

const INITIAL_SNAPSHOT: PlaybackSnapshot = {
  source: 'chrome_extension',
  status: 'idle',
  metadata: null,
  currentTime: 0,
  duration: 0,
  volume: 1,
  isMuted: false,
  connected: false,
};

export function usePlaybackManager() {
  const managerRef = useRef<PlaybackManager | null>(null);
  const ytAdapterRef = useRef<YouTubePlaybackAdapter | null>(null);

  const ensureManager = (): PlaybackManager => {
    if (!managerRef.current) {
      const manager = new PlaybackManager();
      const chromeAdapter = new ChromeExtensionAdapter();
      const ytAdapter = new YouTubePlaybackAdapter();

      manager.registerSource(chromeAdapter, true);
      manager.registerSource(ytAdapter, false);

      managerRef.current = manager;
      ytAdapterRef.current = ytAdapter;
    }
    return managerRef.current;
  };

  ensureManager();

  const [snapshot, setSnapshot] = useState<PlaybackSnapshot>(() =>
    managerRef.current ? managerRef.current.getCurrentState() : INITIAL_SNAPSHOT,
  );
  const [activeSourceId, setActiveSourceId] = useState<PlaybackSourceId>(() =>
    managerRef.current ? managerRef.current.getActiveSourceId() : 'chrome_extension',
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    // Re-create manager and adapters if StrictMode cleanup destroyed them before remount
    const manager = ensureManager();

    const sync = () => {
      setSnapshot({ ...manager.getCurrentState() });
      setActiveSourceId(manager.getActiveSourceId());
    };

    sync();

    const unsubs = [
      // Subscribe to authoritative stateChanged so loading/buffering/playing/paused/ended/error all react immediately
      manager.on('stateChanged', sync),
      manager.on('sourceChanged', () => {
        setErrorBanner(null);
        if (manager.getActiveSourceId() !== 'youtube_iframe') {
          void window.lyraAPI?.syncBuiltinPlayback(null);
        }
        sync();
      }),
      manager.on('playbackError', ({ message }) => {
        setErrorBanner(message);
        sync();
      }),
    ];

    // Execute remote playback commands sent from FullscreenPlayer / LyricsOverlay
    const unsubCmd = window.lyraAPI?.onBuiltinCommand((cmd) => {
      if (manager.getActiveSourceId() !== 'youtube_iframe') return;
      switch (cmd.action) {
        case 'TOGGLE_PLAY':
          void manager.togglePlayPause();
          break;
        case 'NEXT_TRACK':
          void manager.next();
          break;
        case 'PREV_TRACK':
          void manager.previous();
          break;
        case 'SEEK':
          if (typeof cmd.value === 'number') void manager.seekTo(cmd.value);
          break;
        case 'SET_VOLUME':
          if (typeof cmd.value === 'number') void manager.setVolume(cmd.value);
          break;
        case 'TOGGLE_MUTE':
          void manager.toggleMute();
          break;
      }
    });

    return () => {
      for (const u of unsubs) u();
      unsubCmd?.();
      manager.destroy();
      managerRef.current = null;
      ytAdapterRef.current = null;
    };
  }, []);

  // Bridge built-in YouTube IFrame playback to LyricsManager, FullscreenPlayer, and Overlay
  useEffect(() => {
    const isBuiltinActive =
      activeSourceId === 'youtube_iframe' &&
      snapshot.metadata !== null &&
      snapshot.status !== 'idle' &&
      snapshot.status !== 'ended' &&
      snapshot.status !== 'error';

    if (!isBuiltinActive) {
      if (activeSourceId === 'youtube_iframe') {
        // Brief delay on 'ended' so auto-recommended next track can transition seamlessly
        const delayMs = snapshot.status === 'ended' ? 200 : 0;
        const timer = setTimeout(() => {
          void window.lyraAPI?.syncBuiltinPlayback(null);
        }, delayMs);
        return () => clearTimeout(timer);
      }
      return;
    }

    void window.lyraAPI?.syncBuiltinPlayback({
      videoId: snapshot.metadata!.videoId,
      title: snapshot.metadata!.title,
      artist: snapshot.metadata!.artist,
      album: snapshot.metadata!.album,
      artwork: snapshot.metadata!.artwork,
      currentTime: snapshot.currentTime,
      duration: snapshot.duration,
      paused: snapshot.status !== 'playing' && snapshot.status !== 'buffering',
      buffering: snapshot.status === 'buffering' || snapshot.status === 'loading',
      volume: snapshot.volume,
      muted: snapshot.isMuted,
    });
  }, [activeSourceId, snapshot]);

  const setActiveSource = useCallback((id: PlaybackSourceId) => {
    setErrorBanner(null);
    managerRef.current?.setActiveSource(id, true);
  }, []);

  const play = useCallback(() => {
    void managerRef.current?.play();
  }, []);

  const pause = useCallback(() => {
    void managerRef.current?.pause();
  }, []);

  const stopActiveSource = useCallback(() => {
    void managerRef.current?.stopActiveSource();
  }, []);

  const togglePlayPause = useCallback(() => {
    void managerRef.current?.togglePlayPause();
  }, []);

  const next = useCallback(() => {
    void managerRef.current?.next();
  }, []);

  const previous = useCallback(() => {
    void managerRef.current?.previous();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    void managerRef.current?.seekTo(seconds);
  }, []);

  const setVolume = useCallback((volume: number) => {
    void managerRef.current?.setVolume(volume);
  }, []);

  const toggleMute = useCallback(() => {
    void managerRef.current?.toggleMute();
  }, []);

  const loadYouTubeTrack = useCallback(
    async (track: PlaybackMetadata, queueList?: PlaybackMetadata[]) => {
      const manager = managerRef.current;
      const yt = ytAdapterRef.current;
      if (!manager || !yt) return;
      manager.setActiveSource('youtube_iframe', true);
      await yt.loadTrack(track, queueList);
    },
    [],
  );

  const dismissError = useCallback(() => {
    setErrorBanner(null);
  }, []);

  return {
    snapshot,
    activeSourceId,
    errorBanner,
    setActiveSource,
    play,
    pause,
    stopActiveSource,
    togglePlayPause,
    next,
    previous,
    seekTo,
    setVolume,
    toggleMute,
    loadYouTubeTrack,
    dismissError,
  };
}
