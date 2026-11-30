import type {
  PlaybackMetadata,
  PlaybackSnapshot,
  PlaybackSource,
} from './PlaybackSource';

interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  loadVideoById(videoId: string): void;
  destroy(): void;
}

interface YTGlobal {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_IFRAME_API_URL = 'https://www.youtube.com/iframe_api';

function mapYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID.';
    case 5:
      return 'HTML5 player error occurred.';
    case 100:
      return 'Requested YouTube video was not found or is private.';
    case 101:
    case 150:
      return 'Playback blocked: owner disabled embedding for this track.';
    default:
      return `YouTube IFrame playback error (code ${code}).`;
  }
}

/**
 * Official YouTube IFrame Player API adapter.
 * Respects YouTube embedding restrictions and never scrapes or extracts audio.
 */
export class YouTubePlaybackAdapter implements PlaybackSource {
  public readonly id = 'youtube_iframe' as const;
  public readonly label = 'Built-in YouTube IFrame Player';

  private listeners = new Set<(snapshot: PlaybackSnapshot) => void>();
  private player: YTPlayerInstance | null = null;
  private containerEl: HTMLDivElement | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private apiLoadPromise: Promise<boolean> | null = null;
  private queue: PlaybackMetadata[] = [];
  private queueIndex = -1;

  private snapshot: PlaybackSnapshot = {
    source: 'youtube_iframe',
    status: 'idle',
    metadata: null,
    currentTime: 0,
    duration: 0,
    volume: 0.85,
    isMuted: false,
    connected: false,
  };

  private updateSnapshot(patch: Partial<PlaybackSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private ensureContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (this.containerEl && this.containerEl.isConnected) return this.containerEl;

    const el = document.createElement('div');
    el.id = 'lyra-yt-iframe-host';
    el.style.position = 'fixed';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.opacity = '0.001';
    el.style.pointerEvents = 'none';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    this.containerEl = el;
    return el;
  }

  private loadIframeApi(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return Promise.resolve(false);
    }
    if (window.YT?.Player) {
      return Promise.resolve(true);
    }
    if (this.apiLoadPromise) {
      return this.apiLoadPromise;
    }

    this.apiLoadPromise = new Promise<boolean>((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false);
      }, 8000);

      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        prevReady?.();
        resolve(Boolean(window.YT?.Player));
      };

      const script = document.createElement('script');
      script.src = YT_IFRAME_API_URL;
      script.async = true;
      script.onerror = () => {
        clearTimeout(timeout);
        resolve(false);
      };
      document.head.appendChild(script);
    });

    return this.apiLoadPromise;
  }

  private startProgressPolling(): void {
    this.stopProgressPolling();
    this.pollTimer = setInterval(() => {
      if (!this.player) return;
      try {
        const currentTime = this.player.getCurrentTime();
        const duration = this.player.getDuration();
        if (Number.isFinite(currentTime) && currentTime >= 0) {
          this.updateSnapshot({
            currentTime,
            duration: Number.isFinite(duration) && duration > 0 ? duration : this.snapshot.duration,
          });
        }
      } catch {
        // Ignore transient player read errors
      }
    }, 250);
  }

  private stopProgressPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public async loadTrack(track: PlaybackMetadata, queueList?: PlaybackMetadata[]): Promise<void> {
    if (queueList && queueList.length > 0) {
      this.queue = queueList;
      this.queueIndex = queueList.findIndex((t) => t.trackId === track.trackId);
    }

    if (!track.videoId) {
      this.updateSnapshot({
        status: 'error',
        metadata: track,
        errorMessage:
          'No YouTube videoId attached to this sample track. Connect YouTube Music or provide a valid videoId.',
      });
      return;
    }

    this.updateSnapshot({
      status: 'loading',
      metadata: track,
      currentTime: 0,
      duration: track.duration || 0,
      errorMessage: undefined,
    });

    const apiReady = await this.loadIframeApi();
    if (!apiReady || !window.YT?.Player) {
      this.updateSnapshot({
        status: 'error',
        connected: false,
        errorMessage:
          'YouTube IFrame API failed to load (check network connection or CSP settings).',
      });
      return;
    }

    const host = this.ensureContainer();
    if (!host) return;

    if (this.player) {
      this.player.loadVideoById(track.videoId);
      return;
    }

    const YT = window.YT;
    this.player = new YT.Player(host, {
      height: 1,
      width: 1,
      videoId: track.videoId,
      playerVars: {
        autoplay: 1,
        controls: 0,
        enablejsapi: 1,
        rel: 0,
        playsinline: 1,
        ...(typeof window !== 'undefined' && window.location.origin.startsWith('http')
          ? { origin: window.location.origin }
          : {}),
      },
      events: {
        onReady: () => {
          this.updateSnapshot({ connected: true, errorMessage: undefined });
          this.player?.setVolume(Math.round(this.snapshot.volume * 100));
          this.player?.playVideo();
        },
        onStateChange: (event) => {
          const st = YT.PlayerState;
          if (event.data === st.PLAYING) {
            this.startProgressPolling();
            this.updateSnapshot({
              status: 'playing',
              connected: true,
              duration: this.player?.getDuration() || this.snapshot.duration,
              errorMessage: undefined,
            });
          } else if (event.data === st.PAUSED) {
            this.stopProgressPolling();
            this.updateSnapshot({
              status: 'paused',
              currentTime: this.player?.getCurrentTime() ?? this.snapshot.currentTime,
            });
          } else if (event.data === st.BUFFERING) {
            this.updateSnapshot({ status: 'buffering' });
          } else if (event.data === st.ENDED) {
            this.stopProgressPolling();
            this.updateSnapshot({
              status: 'ended',
              currentTime: this.snapshot.duration,
            });
          }
        },
        onError: (event) => {
          this.stopProgressPolling();
          this.updateSnapshot({
            status: 'error',
            errorMessage: mapYouTubeError(event.data),
          });
        },
      },
    });
  }

  public isAvailable(): boolean {
    return this.snapshot.connected || Boolean(this.snapshot.metadata?.videoId);
  }

  public play(): void {
    if (!this.player) {
      this.updateSnapshot({
        status: 'error',
        errorMessage: 'No YouTube track loaded in built-in player.',
      });
      return;
    }
    this.player.playVideo();
  }

  public pause(): void {
    this.player?.pauseVideo();
  }

  public stop(): void {
    this.stopProgressPolling();
    try {
      this.player?.stopVideo();
    } catch {
      // Ignore if player not initialized
    }
    this.updateSnapshot({
      status: 'idle',
      metadata: null,
      currentTime: 0,
      duration: 0,
      connected: false,
      errorMessage: undefined,
    });
  }

  public async next(): Promise<void> {
    if (this.queue.length === 0) return;
    const nextIdx = (this.queueIndex + 1) % this.queue.length;
    this.queueIndex = nextIdx;
    await this.loadTrack(this.queue[nextIdx]);
  }

  public async previous(): Promise<void> {
    if (this.queue.length === 0) return;
    const prevIdx = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
    this.queueIndex = prevIdx;
    await this.loadTrack(this.queue[prevIdx]);
  }

  public seekTo(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) {
      this.updateSnapshot({ errorMessage: 'Invalid seek position.' });
      return;
    }
    const maxDur = this.snapshot.duration > 0 ? this.snapshot.duration : seconds;
    const clamped = Math.min(seconds, maxDur);
    this.player?.seekTo(clamped, true);
    this.updateSnapshot({ currentTime: clamped });
  }

  public setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    const clamped = Math.max(0, Math.min(1, volume));
    this.player?.setVolume(Math.round(clamped * 100));
    if (clamped > 0 && this.snapshot.isMuted) {
      this.player?.unMute();
      this.updateSnapshot({ volume: clamped, isMuted: false });
    } else {
      this.updateSnapshot({ volume: clamped });
    }
  }

  public toggleMute(): void {
    const nextMuted = !this.snapshot.isMuted;
    if (nextMuted) {
      this.player?.mute();
    } else {
      this.player?.unMute();
    }
    this.updateSnapshot({ isMuted: nextMuted });
  }

  public getState(): PlaybackSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: (snapshot: PlaybackSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public destroy(): void {
    this.stopProgressPolling();
    try {
      this.player?.destroy();
    } catch {
      // Ignore cleanup errors
    }
    this.player = null;
    if (this.containerEl) {
      this.containerEl.remove();
      this.containerEl = null;
    }
    this.listeners.clear();
  }
}
