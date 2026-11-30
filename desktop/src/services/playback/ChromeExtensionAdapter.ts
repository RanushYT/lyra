import type {
  PlaybackMetadata,
  PlaybackSnapshot,
  PlaybackSource,
  PlaybackStatus,
} from './PlaybackSource';

/**
 * Adapter bridging the existing Electron IPC + Chrome Extension WebSocket
 * (127.0.0.1:8765) into the unified PlaybackSource interface.
 */
export class ChromeExtensionAdapter implements PlaybackSource {
  public readonly id = 'chrome_extension' as const;
  public readonly label = 'Chrome Extension (YouTube Music)';

  private listeners = new Set<(snapshot: PlaybackSnapshot) => void>();
  private unsubStatus: (() => void) | null = null;
  private unsubPlayback: (() => void) | null = null;

  private snapshot: PlaybackSnapshot = {
    source: 'chrome_extension',
    status: 'idle',
    metadata: null,
    currentTime: 0,
    duration: 0,
    volume: 1,
    isMuted: false,
    connected: false,
  };

  constructor() {
    this.initIpc();
  }

  private initIpc(): void {
    const api = typeof window !== 'undefined' ? window.lyraAPI : undefined;
    if (!api) return;

    void api.getInitialState().then((initial) => {
      const connected = initial.connectionStatus === 'CONNECTED';
      this.applyPayload(initial.playback, connected);
    });

    this.unsubStatus = api.onConnectionStatus((status) => {
      const connected = status === 'CONNECTED';
      if (!connected) {
        this.updateSnapshot({
          connected: false,
          status: 'idle',
          metadata: null,
          currentTime: 0,
          duration: 0,
          errorMessage:
            status === 'DISCONNECTED'
              ? undefined
              : 'Connecting to Chrome extension...',
        });
      } else {
        this.updateSnapshot({ connected: true, errorMessage: undefined });
      }
    });

    this.unsubPlayback = api.onPlaybackUpdate((payload) => {
      this.applyPayload(payload, this.snapshot.connected || payload !== null);
    });
  }

  private applyPayload(payload: LivePlaybackPayload | null, connected: boolean): void {
    if (!payload) {
      this.updateSnapshot({
        connected,
        status: 'idle',
        metadata: null,
        currentTime: 0,
        duration: 0,
        errorMessage: undefined,
      });
      return;
    }

    const duration =
      typeof payload.duration === 'number' && Number.isFinite(payload.duration) && payload.duration >= 0
        ? payload.duration
        : 0;
    const currentTime =
      typeof payload.currentTime === 'number' && Number.isFinite(payload.currentTime) && payload.currentTime >= 0
        ? payload.currentTime
        : 0;

    let status: PlaybackStatus = payload.paused ? 'paused' : 'playing';
    if (payload.buffering && !payload.paused) {
      status = 'buffering';
    }

    const metadata: PlaybackMetadata = {
      trackId: payload.videoId ? `ytm:${payload.videoId}` : `ytm:${payload.title}:${payload.artist}`,
      title: payload.title || 'Unknown Title',
      artist: payload.artist || 'Unknown Artist',
      artwork: payload.artwork,
      duration,
      source: 'chrome_extension',
      videoId: payload.videoId,
    };

    this.updateSnapshot({
      connected: true,
      status,
      metadata,
      currentTime,
      duration,
      volume: typeof payload.volume === 'number' ? payload.volume : this.snapshot.volume,
      isMuted: typeof payload.muted === 'boolean' ? payload.muted : this.snapshot.isMuted,
      errorMessage: undefined,
    });
  }

  private updateSnapshot(patch: Partial<PlaybackSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private async sendCommand(
    action: 'TOGGLE_PLAY' | 'NEXT_TRACK' | 'PREV_TRACK' | 'SEEK' | 'SET_VOLUME' | 'TOGGLE_MUTE',
    value?: number,
  ): Promise<void> {
    const api = typeof window !== 'undefined' ? window.lyraAPI : undefined;
    if (!api) {
      this.updateSnapshot({
        status: 'error',
        errorMessage: 'Desktop IPC bridge unavailable.',
      });
      return;
    }
    if (!this.snapshot.connected) {
      this.updateSnapshot({
        errorMessage: 'Chrome extension is not connected. Open YouTube Music in Chrome.',
      });
      return;
    }
    const ok = await api.sendPlaybackCommand({ action, value });
    if (!ok) {
      this.updateSnapshot({
        errorMessage: 'Failed to deliver command to YouTube Music tab.',
      });
    }
  }

  public isAvailable(): boolean {
    return this.snapshot.connected;
  }

  public async play(): Promise<void> {
    if (this.snapshot.status === 'paused' || this.snapshot.status === 'idle') {
      await this.sendCommand('TOGGLE_PLAY');
    }
  }

  public async pause(): Promise<void> {
    if (this.snapshot.status === 'playing' || this.snapshot.status === 'buffering') {
      await this.sendCommand('TOGGLE_PLAY');
    }
  }

  public async next(): Promise<void> {
    await this.sendCommand('NEXT_TRACK');
  }

  public async previous(): Promise<void> {
    await this.sendCommand('PREV_TRACK');
  }

  public async seekTo(seconds: number): Promise<void> {
    if (!Number.isFinite(seconds) || seconds < 0) {
      this.updateSnapshot({ errorMessage: 'Invalid seek position.' });
      return;
    }
    const maxDur = this.snapshot.duration > 0 ? this.snapshot.duration : seconds;
    const clamped = Math.min(seconds, maxDur);
    this.updateSnapshot({ currentTime: clamped, errorMessage: undefined });
    await this.sendCommand('SEEK', clamped);
  }

  public async setVolume(volume: number): Promise<void> {
    if (!Number.isFinite(volume)) return;
    const clamped = Math.max(0, Math.min(1, volume));
    this.updateSnapshot({ volume: clamped, isMuted: clamped === 0 ? true : this.snapshot.isMuted });
    await this.sendCommand('SET_VOLUME', clamped);
  }

  public async toggleMute(): Promise<void> {
    this.updateSnapshot({ isMuted: !this.snapshot.isMuted });
    await this.sendCommand('TOGGLE_MUTE');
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
    this.unsubStatus?.();
    this.unsubPlayback?.();
    this.unsubStatus = null;
    this.unsubPlayback = null;
    this.listeners.clear();
  }
}
