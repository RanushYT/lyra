import type {
  LyricsData,
  LyricsProvider,
  LyricsQuery,
  LyricsResultEvent,
  ProviderCandidate,
  SyncLevel,
} from './LyricsProvider';
import { LiriQoProvider } from './LiriQoProvider';
import { LRCLIBProvider } from './LRCLIBProvider';
import { LyricsCache } from './lyricsCache';
import { SavedLyricsStore } from './savedLyricsStore';
import { normalizeMetadataText, selectBestCandidate } from './lyricsMatcher';

export interface LyricsManagerOptions {
  cache?: LyricsCache;
  savedStore?: SavedLyricsStore;
  providers?: LyricsProvider[];
  onStateChange?: (event: LyricsResultEvent) => void;
}

function buildTrackKey(query: LyricsQuery): string {
  const t = normalizeMetadataText(query.title);
  const a = normalizeMetadataText(query.artist);
  const d = typeof query.duration === 'number' && query.duration > 0 ? Math.round(query.duration) : 0;
  // Always include normalized title + artist so a stale videoId on SPA auto-advance
  // never blocks fetching lyrics for the new song.
  return query.videoId ? `vid:${query.videoId}::${t}::${a}` : `meta:${t}::${a}::${d}`;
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
  private readonly savedStore?: SavedLyricsStore;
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
    this.savedStore = options.savedStore;
    this.providers = options.providers ?? [new LiriQoProvider(), new LRCLIBProvider()];
    this.onStateChange = options.onStateChange;
  }

  public getLastResult(): LyricsResultEvent {
    return this.lastResult;
  }

  private emit(event: LyricsResultEvent): void {
    const saved = this.savedStore?.get(this.lastQuery);
    const enriched: LyricsResultEvent = {
      ...event,
      isSaved: event.isSaved ?? Boolean(saved?.lyrics),
      savedOffsetMs: event.savedOffsetMs ?? saved?.offsetMs,
    };
    this.lastResult = enriched;
    this.onStateChange?.(enriched);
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
   * Manual search across all providers for user-entered title/artist.
   * Returns ranked candidates without modifying active playback state.
   */
  public async searchCandidates(query: LyricsQuery): Promise<LyricsData[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Search timeout')), 12_000);

    try {
      const results = await Promise.allSettled(
        this.providers.map((p) => p.fetchLyrics(query, controller.signal)),
      );

      const collected: LyricsData[] = [];
      for (const res of results) {
        if (res.status === 'fulfilled') {
          for (const cand of res.value) {
            if (cand.lyrics.lines.length > 0 || cand.lyrics.instrumental) {
              collected.push(cand.lyrics);
            }
          }
        }
      }

      const rank: Record<SyncLevel, number> = {
        word: 4,
        syllable: 3,
        line: 2,
        plain: 1,
      };
      collected.sort((a, b) => (rank[b.syncLevel] ?? 0) - (rank[a.syncLevel] ?? 0));
      return collected;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Apply manually chosen lyrics to the current track and persist in cache.
   */
  public applyManualLyrics(lyrics: LyricsData): LyricsResultEvent {
    const query: LyricsQuery = this.lastQuery ?? {
      videoId: lyrics.videoId,
      title: lyrics.title,
      artist: lyrics.artist,
      duration: lyrics.duration,
    };
    const trackKey = this.currentTrackKey ?? buildTrackKey(query);

    this.cache.set(query, lyrics);
    const saved = this.savedStore?.saveLyrics(query, lyrics);

    const event: LyricsResultEvent = {
      state: lyrics.instrumental ? 'instrumental' : 'found',
      trackKey,
      lyrics,
      fromCache: false,
      isSaved: Boolean(saved?.lyrics),
      savedOffsetMs: saved?.offsetMs,
    };
    this.emit(event);
    return event;
  }

  /**
   * Permanently save the currently loaded lyrics for the active song.
   */
  public saveCurrentLyrics(): LyricsResultEvent | null {
    if (!this.lastQuery || !this.lastResult.lyrics) return null;
    const saved = this.savedStore?.saveLyrics(this.lastQuery, this.lastResult.lyrics);
    const event: LyricsResultEvent = {
      ...this.lastResult,
      isSaved: true,
      savedOffsetMs: saved?.offsetMs ?? this.lastResult.savedOffsetMs,
    };
    this.emit(event);
    return event;
  }

  /**
   * Persist per-song audio sync offset (ms) and broadcast to UI windows.
   */
  public setCurrentSongOffset(offsetMs: number): LyricsResultEvent | null {
    if (!this.lastQuery) return null;
    const saved = this.savedStore?.saveOffset(this.lastQuery, offsetMs);
    const event: LyricsResultEvent = {
      ...this.lastResult,
      savedOffsetMs: saved?.offsetMs ?? offsetMs,
      isSaved: Boolean(saved?.lyrics || this.lastResult.isSaved),
    };
    this.emit(event);
    return event;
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

    // 0. Check permanent user-saved lyrics & offset first
    const savedEntry = this.savedStore?.get(query);
    if (!forceRefresh && savedEntry?.lyrics) {
      const savedResult: LyricsResultEvent = {
        state: savedEntry.lyrics.instrumental ? 'instrumental' : 'found',
        trackKey,
        lyrics: savedEntry.lyrics,
        fromCache: true,
        isSaved: true,
        savedOffsetMs: savedEntry.offsetMs,
      };
      if (!isStale()) this.emit(savedResult);
      return savedResult;
    }

    // 1. Check local cache next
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
          savedOffsetMs: savedEntry?.offsetMs,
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
