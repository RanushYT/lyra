import type {
  LyricsProvider,
  LyricsQuery,
  LyricsResultEvent,
  ProviderCandidate,
} from './LyricsProvider';
import { LiriQoProvider } from './LiriQoProvider';
import { LRCLIBProvider } from './LRCLIBProvider';
import { LyricsCache } from './lyricsCache';
import { normalizeMetadataText, selectBestCandidate } from './lyricsMatcher';

export interface LyricsManagerOptions {
  cache?: LyricsCache;
  providers?: LyricsProvider[];
  onStateChange?: (event: LyricsResultEvent) => void;
}

function buildTrackKey(query: LyricsQuery): string {
  if (query.videoId) {
    return `vid:${query.videoId}`;
  }
  const t = normalizeMetadataText(query.title);
  const a = normalizeMetadataText(query.artist);
  const d = typeof query.duration === 'number' && query.duration > 0 ? Math.round(query.duration) : 0;
  return `meta:${t}::${a}::${d}`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Orchestrates automatic lyrics retrieval across cache and ranked providers,
 * preventing duplicate requests and discarding stale responses.
 */
export class LyricsManager {
  private readonly cache: LyricsCache;
  private readonly providers: LyricsProvider[];
  private readonly onStateChange?: (event: LyricsResultEvent) => void;

  private currentTrackKey: string | null = null;
  private lastQuery: LyricsQuery | null = null;
  private requestSeq = 0;
  private activeAbortController: AbortController | null = null;
  private lastResult: LyricsResultEvent = {
    state: 'idle',
    trackKey: '',
    lyrics: null,
  };

  constructor(options: LyricsManagerOptions = {}) {
    this.cache = options.cache ?? new LyricsCache(null);
    this.providers = options.providers ?? [new LiriQoProvider(), new LRCLIBProvider()];
    this.onStateChange = options.onStateChange;
  }

  public getLastResult(): LyricsResultEvent {
    return this.lastResult;
  }

  private emit(event: LyricsResultEvent): void {
    this.lastResult = event;
    this.onStateChange?.(event);
  }

  public reset(): void {
    this.requestSeq++;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.currentTrackKey = null;
    this.lastQuery = null;
    this.emit({ state: 'idle', trackKey: '', lyrics: null });
  }

  public async retryCurrentTrack(): Promise<LyricsResultEvent | null> {
    if (!this.lastQuery) return null;
    return this.handleTrack(this.lastQuery, true);
  }

  /**
   * Called on playback updates. Only triggers retrieval when the track changes
   * (or when forceRefresh is true).
   */
  public async handleTrack(query: LyricsQuery, forceRefresh = false): Promise<LyricsResultEvent> {
    const trackKey = buildTrackKey(query);

    // Prevent duplicate requests for the same track
    if (!forceRefresh && trackKey === this.currentTrackKey && this.lastResult.state !== 'idle') {
      return this.lastResult;
    }

    this.currentTrackKey = trackKey;
    this.lastQuery = query;

    // Cancel any outdated in-flight request
    this.activeAbortController?.abort();
    const controller = new AbortController();
    this.activeAbortController = controller;
    const seq = ++this.requestSeq;

    const isStale = () => seq !== this.requestSeq || controller.signal.aborted;

    // 1. Check local cache first
    if (forceRefresh) {
      this.cache.invalidate(query);
    } else {
      const cached = this.cache.get(query);
      if (cached) {
        const result: LyricsResultEvent = {
          state: cached.lyrics.instrumental ? 'instrumental' : 'found',
          trackKey,
          lyrics: cached.lyrics,
          fromCache: true,
        };
        if (!isStale()) this.emit(result);
        return result;
      }
    }

    // 2. Emit searching state
    if (!isStale()) {
      this.emit({ state: 'searching', trackKey, lyrics: null });
    }

    // 3. Query providers in priority order with retry on transient errors
    let hadProviderError = false;
    let bestInstrumental: ProviderCandidate | null = null;

    for (const provider of this.providers) {
      if (isStale()) break;

      const { candidates, errored } = await this.queryProviderWithRetry(
        provider,
        query,
        trackKey,
        controller.signal,
        isStale,
      );

      if (isStale()) break;
      if (errored) {
        hadProviderError = true;
        continue;
      }

      const match = selectBestCandidate(query, candidates);
      if (match) {
        if (match.candidate.lyrics.instrumental) {
          bestInstrumental = match.candidate;
          continue; // Check if another provider has lyrics, otherwise report instrumental
        }

        this.cache.set(query, match.candidate.lyrics);
        const foundResult: LyricsResultEvent = {
          state: 'found',
          trackKey,
          lyrics: match.candidate.lyrics,
          fromCache: false,
        };
        if (!isStale()) this.emit(foundResult);
        return foundResult;
      }
    }

    if (isStale()) {
      return this.lastResult;
    }

    if (bestInstrumental) {
      this.cache.set(query, bestInstrumental.lyrics);
      const instResult: LyricsResultEvent = {
        state: 'instrumental',
        trackKey,
        lyrics: bestInstrumental.lyrics,
        fromCache: false,
      };
      this.emit(instResult);
      return instResult;
    }

    if (hadProviderError) {
      const errResult: LyricsResultEvent = {
        state: 'unavailable',
        trackKey,
        lyrics: null,
        message: 'Lyrics provider unavailable',
      };
      this.emit(errResult);
      return errResult;
    }

    const notFoundResult: LyricsResultEvent = {
      state: 'not_found',
      trackKey,
      lyrics: null,
      message: 'Lyrics not found',
    };
    this.emit(notFoundResult);
    return notFoundResult;
  }

  private async queryProviderWithRetry(
    provider: LyricsProvider,
    query: LyricsQuery,
    trackKey: string,
    signal: AbortSignal,
    isStale: () => boolean,
  ): Promise<{ candidates: ProviderCandidate[]; errored: boolean }> {
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (isStale()) return { candidates: [], errored: false };

      try {
        const candidates = await provider.fetchLyrics(query, signal);
        return { candidates, errored: false };
      } catch (err) {
        if (isStale() || signal.aborted) {
          return { candidates: [], errored: false };
        }

        const msg = err instanceof Error ? err.message : '';
        const isRateLimit = msg.startsWith('RATE_LIMIT:');
        const retryDelayMs = isRateLimit
          ? Math.min(Math.max(parseInt(msg.split(':')[1] || '3', 10) * 1000, 1000), 8000)
          : 800;

        if (attempt < maxAttempts) {
          if (!isStale()) {
            this.emit({
              state: 'retrying',
              trackKey,
              lyrics: null,
              message: `Retrying ${provider.name}...`,
            });
          }
          try {
            await sleep(retryDelayMs, signal);
          } catch {
            return { candidates: [], errored: false };
          }
        } else {
          return { candidates: [], errored: true };
        }
      }
    }

    return { candidates: [], errored: true };
  }
}
