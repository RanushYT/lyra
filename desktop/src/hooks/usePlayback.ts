import { useRef, useCallback, useEffect, useState } from 'react';
import { mockSong, MOCK_LINE_DURATION } from '../data/mockLyrics';
import type { LyricsData, LyricsResultEvent } from '../services/lyrics/LyricsProvider';

interface LiveAnchor {
  baseTime: number;
  anchorPerfMs: number;
  paused: boolean;
  buffering: boolean;
  duration: number;
}

const INITIAL_LYRICS_STATE: LyricsResultEvent = {
  state: 'idle',
  trackKey: '',
  lyrics: null,
};

/**
 * Playback & lyrics synchronization hook.
 *
 * - Uses real YouTube Music playback data as the source of truth when connected.
 * - Supports bidirectional controls (play/pause, seek, next/prev, volume/mute).
 * - Preserves Stage 1 mock playback when disconnected.
 */
export function usePlayback(): PlaybackState {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('DISCONNECTED');
  const [livePayload, setLivePayload] = useState<LivePlaybackPayload | null>(null);
  const [lyricsState, setLyricsState] = useState<LyricsResultEvent>(INITIAL_LYRICS_STATE);

  // Live playback state
  const [liveTime, setLiveTime] = useState(0);
  const liveAnchorRef = useRef<LiveAnchor | null>(null);
  const liveRafRef = useRef<number>(0);

  // Mock playback state (Stage 1 fallback when disconnected)
  const [mockTime, setMockTime] = useState(0);
  const [mockPaused, setMockPaused] = useState(false);
  const mockStartRef = useRef<number | null>(null);
  const mockPausedAtRef = useRef<number>(0);
  const mockRafRef = useRef<number>(0);

  const isLive = connectionStatus === 'CONNECTED' && livePayload !== null;

  useEffect(() => {
    const api = window.lyraAPI;
    if (!api) return;

    let mounted = true;

    api.getInitialState().then((initial) => {
      if (!mounted) return;
      setConnectionStatus(initial.connectionStatus);
      setLivePayload(initial.playback);
      if (initial.lyricsState) {
        setLyricsState(initial.lyricsState);
      }
      if (initial.playback) {
        liveAnchorRef.current = {
          baseTime: initial.playback.currentTime,
          anchorPerfMs: performance.now(),
          paused: initial.playback.paused,
          buffering: Boolean(initial.playback.buffering),
          duration: initial.playback.duration,
        };
        setLiveTime(initial.playback.currentTime);
      }
    });

    const unsubStatus = api.onConnectionStatus((status) => {
      setConnectionStatus(status);
      if (status === 'DISCONNECTED') {
        setLivePayload(null);
        setLyricsState(INITIAL_LYRICS_STATE);
        liveAnchorRef.current = null;
      }
    });

    const unsubPlayback = api.onPlaybackUpdate((payload) => {
      setLivePayload(payload);
      if (payload) {
        if (payload.type === 'TRACK_CHANGED') {
          cancelAnimationFrame(liveRafRef.current);
          liveAnchorRef.current = {
            baseTime: payload.currentTime,
            anchorPerfMs: performance.now(),
            paused: payload.paused,
            buffering: Boolean(payload.buffering),
            duration: payload.duration,
          };
          setLiveTime(payload.currentTime);
        } else {
          const prev = liveAnchorRef.current;
          const nowPerf = performance.now();
          let estimated = payload.currentTime;
          if (prev && !prev.paused && !prev.buffering) {
            estimated = prev.baseTime + (nowPerf - prev.anchorPerfMs) / 1000;
          }
          const drift = Math.abs(payload.currentTime - estimated);
          const stateChanged =
            !prev ||
            prev.paused !== payload.paused ||
            prev.buffering !== Boolean(payload.buffering);

          // Avoid snapping backwards/forwards on small heartbeat jitter while playing
          if (stateChanged || drift > 0.45) {
            liveAnchorRef.current = {
              baseTime: payload.currentTime,
              anchorPerfMs: nowPerf,
              paused: payload.paused,
              buffering: Boolean(payload.buffering),
              duration: payload.duration,
            };
            setLiveTime(payload.currentTime);
          } else if (prev) {
            prev.duration = payload.duration;
          }
        }
      } else {
        cancelAnimationFrame(liveRafRef.current);
        liveAnchorRef.current = null;
        setLiveTime(0);
      }
    });

    const unsubLyrics = api.onLyricsUpdate((nextLyrics) => {
      setLyricsState(nextLyrics);
    });

    return () => {
      mounted = false;
      unsubStatus();
      unsubPlayback();
      unsubLyrics();
    };
  }, []);

  // Live playback smooth interpolation loop (stops immediately when paused/buffering)
  useEffect(() => {
    cancelAnimationFrame(liveRafRef.current);

    if (!isLive || !livePayload) return;

    if (livePayload.paused || livePayload.buffering) {
      setLiveTime(livePayload.currentTime);
      return;
    }

    const tickLive = () => {
      const anchor = liveAnchorRef.current;
      if (!anchor || anchor.paused || anchor.buffering) return;

      const deltaSec = (performance.now() - anchor.anchorPerfMs) / 1000;
      const nextTime =
        anchor.duration > 0
          ? Math.min(anchor.baseTime + deltaSec, anchor.duration)
          : anchor.baseTime + deltaSec;

      setLiveTime(nextTime);
      liveRafRef.current = requestAnimationFrame(tickLive);
    };

    liveRafRef.current = requestAnimationFrame(tickLive);

    return () => {
      cancelAnimationFrame(liveRafRef.current);
    };
  }, [isLive, livePayload]);

  // Stage 1 Mock playback loop (active only when NOT live)
  const tickMock = useCallback((timestamp: number) => {
    if (mockStartRef.current === null) {
      mockStartRef.current = timestamp;
    }
    const elapsed = (timestamp - mockStartRef.current) / 1000;
    setMockTime(elapsed % MOCK_LINE_DURATION);
    mockRafRef.current = requestAnimationFrame(tickMock);
  }, []);

  useEffect(() => {
    cancelAnimationFrame(mockRafRef.current);
    if (isLive) return;

    if (!mockPaused) {
      mockStartRef.current = null;
      const savedTime = mockPausedAtRef.current;

      const startTick = (timestamp: number) => {
        mockStartRef.current = timestamp - savedTime * 1000;
        mockRafRef.current = requestAnimationFrame(tickMock);
      };

      mockRafRef.current = requestAnimationFrame(startTick);
    } else {
      mockPausedAtRef.current = mockTime;
    }

    return () => {
      cancelAnimationFrame(mockRafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, mockPaused, tickMock]);

  const togglePause = useCallback(() => {
    if (isLive) {
      void window.lyraAPI?.sendPlaybackCommand({ action: 'TOGGLE_PLAY' });
    } else {
      setMockPaused((prev) => !prev);
    }
  }, [isLive]);

  const seekTo = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, seconds);
      if (isLive) {
        if (liveAnchorRef.current) {
          liveAnchorRef.current.baseTime = clamped;
          liveAnchorRef.current.anchorPerfMs = performance.now();
        }
        setLiveTime(clamped);
        void window.lyraAPI?.sendPlaybackCommand({ action: 'SEEK', value: clamped });
      } else {
        const mockSeek = Math.min(clamped, MOCK_LINE_DURATION);
        mockPausedAtRef.current = mockSeek;
        mockStartRef.current = performance.now() - mockSeek * 1000;
        setMockTime(mockSeek);
      }
    },
    [isLive],
  );

  const nextTrack = useCallback(() => {
    if (isLive) {
      void window.lyraAPI?.sendPlaybackCommand({ action: 'NEXT_TRACK' });
    }
  }, [isLive]);

  const prevTrack = useCallback(() => {
    if (isLive) {
      void window.lyraAPI?.sendPlaybackCommand({ action: 'PREV_TRACK' });
    }
  }, [isLive]);

  const setVolume = useCallback(
    (vol: number) => {
      if (isLive) {
        void window.lyraAPI?.sendPlaybackCommand({
          action: 'SET_VOLUME',
          value: Math.max(0, Math.min(1, vol)),
        });
      }
    },
    [isLive],
  );

  const toggleMute = useCallback(() => {
    if (isLive) {
      void window.lyraAPI?.sendPlaybackCommand({ action: 'TOGGLE_MUTE' });
    }
  }, [isLive]);

  const retryLyrics = useCallback(() => {
    window.lyraAPI?.retryLyrics();
  }, []);

  const searchLyrics = useCallback(async (title: string, artist: string): Promise<LyricsData[]> => {
    if (!window.lyraAPI) return [];
    return window.lyraAPI.searchLyrics({ title, artist });
  }, []);

  const selectLyrics = useCallback(async (lyrics: LyricsData): Promise<void> => {
    await window.lyraAPI?.selectLyrics(lyrics);
  }, []);

  const saveCurrentLyrics = useCallback(async (): Promise<void> => {
    await window.lyraAPI?.saveSongLyrics();
  }, []);

  const setSongOffset = useCallback(async (offsetMs: number): Promise<void> => {
    await window.lyraAPI?.setSongLyricsOffset(offsetMs);
  }, []);

  if (isLive && livePayload) {
    return {
      currentTime: liveTime,
      isPaused: livePayload.paused,
      isBuffering: Boolean(livePayload.buffering),
      duration: livePayload.duration,
      song: {
        title: livePayload.title,
        artist: livePayload.artist,
        duration: livePayload.duration,
        artwork: livePayload.artwork,
      },
      volume: livePayload.volume ?? 1,
      isMuted: Boolean(livePayload.muted),
      connectionStatus,
      isLive: true,
      lyricsState,
      togglePause,
      seekTo,
      nextTrack,
      prevTrack,
      setVolume,
      toggleMute,
      retryLyrics,
      searchLyrics,
      selectLyrics,
      saveCurrentLyrics,
      setSongOffset,
    };
  }

  return {
    currentTime: mockTime,
    isPaused: mockPaused,
    isBuffering: false,
    duration: mockSong.duration,
    song: mockSong,
    volume: 1,
    isMuted: false,
    connectionStatus,
    isLive: false,
    lyricsState: INITIAL_LYRICS_STATE,
    togglePause,
    seekTo,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    retryLyrics,
    searchLyrics,
    selectLyrics,
    saveCurrentLyrics,
    setSongOffset,
  };
}
