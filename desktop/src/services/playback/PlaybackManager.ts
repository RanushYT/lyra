import type {
  PlaybackEventMap,
  PlaybackMetadata,
  PlaybackSnapshot,
  PlaybackSource,
  PlaybackSourceId,
} from './PlaybackSource';

type EventKey = keyof PlaybackEventMap;
type EventListener<K extends EventKey> = (payload: PlaybackEventMap[K]) => void;

/**
 * Lower number = higher priority.
 * Built-in YouTube Music player ALWAYS takes priority over Chrome extension.
 */
export const SOURCE_PRIORITY: Record<PlaybackSourceId, number> = {
  youtube_iframe: 1,
  chrome_extension: 2,
  none: 99,
};

const EMPTY_SNAPSHOT: PlaybackSnapshot = {
  source: 'none',
  status: 'idle',
  metadata: null,
  currentTime: 0,
  duration: 0,
  volume: 1,
  isMuted: false,
  connected: false,
};

function isSessionActive(snap: PlaybackSnapshot): boolean {
  if (!snap.metadata) return false;
  if (snap.source === 'youtube_iframe') {
    return (
      snap.status === 'loading' ||
      snap.status === 'playing' ||
      snap.status === 'paused' ||
      snap.status === 'buffering'
    );
  }
  if (snap.source === 'chrome_extension') {
    return (
      snap.connected &&
      (snap.status === 'playing' || snap.status === 'paused' || snap.status === 'buffering')
    );
  }
  return false;
}

/**
 * Centralized PlaybackManager coordinating multiple PlaybackSource adapters
 * with strict priority (Built-in = 1, Chrome Extension = 2) and a single
 * authoritative PlaybackSnapshot for all UI views.
 */
export class PlaybackManager {
  private sources = new Map<PlaybackSourceId, PlaybackSource>();
  private sourceUnsubs = new Map<PlaybackSourceId, () => void>();
  private activeSourceId: PlaybackSourceId = 'none';
  private manualOverride: PlaybackSourceId | null = null;
  private state: PlaybackSnapshot = EMPTY_SNAPSHOT;
  private lastTrackId: string | null = null;
  private listeners = new Map<EventKey, Set<EventListener<EventKey>>>();

  public registerSource(source: PlaybackSource, makeActiveIfIdle = false): void {
    if (this.sources.has(source.id)) {
      this.sourceUnsubs.get(source.id)?.();
    }

    this.sources.set(source.id, source);
    const unsub = source.subscribe((nextSnap) => {
      this.handleSourceSnapshot(source.id, nextSnap);
    });
    this.sourceUnsubs.set(source.id, unsub);

    if (makeActiveIfIdle && this.activeSourceId === 'none') {
      this.setActiveSource(source.id);
    } else {
      this.evaluateSourcePriority();
    }
  }

  public setActiveSource(sourceId: PlaybackSourceId, isManual = true): void {
    if (isManual) {
      this.manualOverride = sourceId === 'none' ? null : sourceId;
    }

    if (sourceId === this.activeSourceId) return;

    const previous = this.activeSourceId;
    if (previous !== 'none') {
      const prevSource = this.sources.get(previous);
      if (prevSource && prevSource.getState().status === 'playing') {
        void prevSource.pause();
      }
    }

    this.activeSourceId = sourceId;
    this.emit('sourceChanged', { previous, current: sourceId });

    const nextSource = this.sources.get(sourceId);
    if (nextSource) {
      this.applyActiveSnapshot(nextSource.getState());
    } else {
      this.applyActiveSnapshot(EMPTY_SNAPSHOT);
    }
  }

  public getActiveSourceId(): PlaybackSourceId {
    return this.activeSourceId;
  }

  public getSourcePriority(sourceId: PlaybackSourceId): number {
    return SOURCE_PRIORITY[sourceId] ?? 99;
  }

  public getRegisteredSources(): PlaybackSource[] {
    return Array.from(this.sources.values());
  }

  public getCurrentState(): PlaybackSnapshot {
    return this.state;
  }

  public getCurrentTrack(): PlaybackMetadata | null {
    return this.state.metadata;
  }

  public async play(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    if (!src) {
      this.emit('playbackError', {
        source: 'none',
        message: 'No active playback source selected.',
      });
      return;
    }
    await src.play();
  }

  public async pause(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.pause();
  }

  public async stopActiveSource(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    this.manualOverride = null;
    if (src?.stop) {
      await src.stop();
    } else if (src) {
      await src.pause();
    }
    this.evaluateSourcePriority();
  }

  public async togglePlayPause(): Promise<void> {
    if (this.state.status === 'playing' || this.state.status === 'buffering') {
      await this.pause();
    } else {
      await this.play();
    }
  }

  public async next(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.next();
  }

  public async previous(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.previous();
  }

  public async seekTo(seconds: number): Promise<void> {
    if (!Number.isFinite(seconds) || seconds < 0) {
      this.emit('playbackError', {
        source: this.activeSourceId,
        message: 'Seek position must be a non-negative finite number.',
      });
      return;
    }
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.seekTo(seconds);
  }

  public async setVolume(volume: number): Promise<void> {
    if (!Number.isFinite(volume)) return;
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.setVolume(Math.max(0, Math.min(1, volume)));
  }

  public async toggleMute(): Promise<void> {
    const src = this.sources.get(this.activeSourceId);
    if (!src) return;
    await src.toggleMute();
  }

  public on<K extends EventKey>(event: K, listener: EventListener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as EventListener<EventKey>);
    return () => {
      set?.delete(listener as EventListener<EventKey>);
    };
  }

  private emit<K extends EventKey>(event: K, payload: PlaybackEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      (listener as EventListener<K>)(payload);
    }
  }

  /**
   * Deterministic source selection based on priority (youtube_iframe = 1, chrome_extension = 2)
   * and whether each source has an active playback session (playing, paused, loading, or buffering).
   *
   * - Built-in stays active even when paused (Chrome never steals control).
   * - If built-in becomes inactive (idle/ended/error) and Chrome is active, falls back to Chrome.
   * - If built-in becomes active while Chrome is playing, immediately switches to built-in.
   */
  public evaluateSourcePriority(): void {
    const ytSource = this.sources.get('youtube_iframe');
    const chromeSource = this.sources.get('chrome_extension');

    const ytSnap = ytSource?.getState();
    const chromeSnap = chromeSource?.getState();

    const ytActive = ytSnap ? isSessionActive(ytSnap) : false;
    const chromeActive = chromeSnap ? isSessionActive(chromeSnap) : false;

    let desired: PlaybackSourceId = this.activeSourceId;

    if (ytActive) {
      // Priority 1: Built-in YouTube player ALWAYS wins when its session is active
      desired = 'youtube_iframe';
    } else if (chromeActive) {
      // Priority 2: Chrome extension takes over when built-in is stopped/ended/idle
      desired = 'chrome_extension';
    } else if (this.manualOverride && this.sources.has(this.manualOverride)) {
      desired = this.manualOverride;
    } else if (chromeSnap?.connected) {
      desired = 'chrome_extension';
    }

    if (desired !== this.activeSourceId && desired !== 'none') {
      this.setActiveSource(desired, false);
    }
  }

  private handleSourceSnapshot(sourceId: PlaybackSourceId, nextSnap: PlaybackSnapshot): void {
    // Re-evaluate priority whenever any source's activity changes
    this.evaluateSourcePriority();

    // Events from inactive sources must NEVER overwrite the active playback session
    if (sourceId !== this.activeSourceId) {
      return;
    }

    this.applyActiveSnapshot(nextSnap);
  }

  private applyActiveSnapshot(nextSnap: PlaybackSnapshot): void {
    const prev = this.state;
    this.state = nextSnap;

    const nextTrackId = nextSnap.metadata?.trackId ?? null;
    if (nextTrackId !== this.lastTrackId) {
      this.lastTrackId = nextTrackId;
      this.emit('trackChanged', nextSnap.metadata);
    }

    if (prev.status !== nextSnap.status) {
      if (nextSnap.status === 'playing') {
        this.emit('playbackStarted', nextSnap);
      } else if (nextSnap.status === 'paused') {
        this.emit('playbackPaused', nextSnap);
      } else if (nextSnap.status === 'ended') {
        this.emit('playbackEnded', nextSnap);
      }
    }

    if (prev.currentTime !== nextSnap.currentTime || prev.duration !== nextSnap.duration) {
      this.emit('playbackProgress', {
        currentTime: nextSnap.currentTime,
        duration: nextSnap.duration,
      });
    }

    if (prev.volume !== nextSnap.volume || prev.isMuted !== nextSnap.isMuted) {
      this.emit('volumeChanged', {
        volume: nextSnap.volume,
        isMuted: nextSnap.isMuted,
      });
    }

    if (nextSnap.errorMessage && nextSnap.errorMessage !== prev.errorMessage) {
      this.emit('playbackError', {
        source: nextSnap.source,
        message: nextSnap.errorMessage,
      });
    }

    // Always notify UI of authoritative state updates (including loading/buffering/error)
    this.emit('stateChanged', nextSnap);
  }

  public destroy(): void {
    for (const unsub of this.sourceUnsubs.values()) {
      unsub();
    }
    this.sourceUnsubs.clear();
    for (const src of this.sources.values()) {
      src.destroy();
    }
    this.sources.clear();
    this.listeners.clear();
  }
}
