import type {
  LyricsData,
  LyricsProvider,
  LyricsQuery,
  LyricLine,
  LyricWord,
  ProviderCandidate,
  SyncLevel,
} from './LyricsProvider';
import { parseLrcLyrics, parsePlainLyrics } from './lyricsParser';

const LIRIQO_ENDPOINT = 'https://api.liriqo-alfarrizi.my.id/v1/lyrics';
const REQUEST_TIMEOUT_MS = 10_000;

interface LiriQoWordRaw {
  text?: unknown;
  start?: unknown;
  end?: unknown;
}

interface LiriQoLineRaw {
  id?: unknown;
  text?: unknown;
  start?: unknown;
  end?: unknown;
  words?: unknown;
  isInstrumental?: unknown;
}

interface LiriQoTrackRaw {
  provider?: unknown;
  upstreamProvider?: unknown;
  syncLevel?: unknown;
  title?: unknown;
  artist?: unknown;
  album?: unknown;
  duration?: unknown;
  plain?: unknown;
  lrc?: unknown;
  timed?: unknown;
  nativeWordTiming?: unknown;
}

interface LiriQoResponseRaw {
  videoId?: unknown;
  isVideoId?: unknown;
  matchScore?: unknown;
  primary?: LiriQoTrackRaw | null;
  tracks?: LiriQoTrackRaw[];
}

function normalizeSyncLevel(raw: unknown, hasWords: boolean, hasTimedLines: boolean): SyncLevel {
  if (raw === 'word' && hasWords) return 'word';
  if (raw === 'syllable' && hasWords) return 'syllable';
  if (raw === 'line' && hasTimedLines) return 'line';
  if (hasWords) return 'word';
  if (hasTimedLines) return 'line';
  return 'plain';
}

function mapTrackToCandidate(
  track: LiriQoTrackRaw,
  query: LyricsQuery,
  isExactVideoId: boolean,
  matchScore?: number,
): ProviderCandidate | null {
  const title = typeof track.title === 'string' && track.title.trim() ? track.title.trim() : query.title;
  const artist = typeof track.artist === 'string' && track.artist.trim() ? track.artist.trim() : query.artist;
  const album = typeof track.album === 'string' && track.album.trim() ? track.album.trim() : undefined;
  const duration =
    typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration > 0
      ? track.duration
      : undefined;

  const provider =
    typeof track.provider === 'string' && track.provider.trim()
      ? track.provider.trim()
      : 'liriqo';
  const upstreamProvider =
    typeof track.upstreamProvider === 'string' && track.upstreamProvider.trim()
      ? track.upstreamProvider.trim()
      : undefined;

  let lines: LyricLine[] = [];
  let hasWords = false;
  let hasTimedLines = false;
  let allInstrumental = false;

  if (Array.isArray(track.timed) && track.timed.length > 0) {
    const rawTimed = track.timed as LiriQoLineRaw[];
    let instrumentalCount = 0;

    for (let i = 0; i < rawTimed.length; i++) {
      const item = rawTimed[i];
      if (!item || typeof item !== 'object') continue;
      if (item.isInstrumental === true) instrumentalCount++;

      const text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!text) continue;

      const start = typeof item.start === 'number' && Number.isFinite(item.start) ? item.start : 0;
      const end = typeof item.end === 'number' && Number.isFinite(item.end) ? item.end : start;
      if (start > 0 || end > 0) hasTimedLines = true;

      let words: LyricWord[] | undefined;
      if (Array.isArray(item.words) && item.words.length > 0) {
        const parsedWords: LyricWord[] = [];
        for (const w of item.words as LiriQoWordRaw[]) {
          if (!w || typeof w !== 'object') continue;
          const wText = typeof w.text === 'string' ? w.text.trim() : '';
          if (!wText) continue;
          const wStart = typeof w.start === 'number' && Number.isFinite(w.start) ? w.start : start;
          const wEnd = typeof w.end === 'number' && Number.isFinite(w.end) ? w.end : wStart;
          parsedWords.push({ text: wText, start: wStart, end: wEnd });
        }
        if (parsedWords.length > 0) {
          hasWords = true;
          words = parsedWords;
        }
      }

      lines.push({
        id: `lq-${item.id ?? i}`,
        text,
        start,
        end,
        words,
      });
    }

    if (rawTimed.length > 0 && instrumentalCount === rawTimed.length && lines.length === 0) {
      allInstrumental = true;
    }
  }

  if (lines.length === 0 && typeof track.lrc === 'string' && track.lrc.trim()) {
    lines = parseLrcLyrics(track.lrc, duration ?? query.duration);
    hasTimedLines = lines.length > 0;
  }

  if (lines.length === 0 && typeof track.plain === 'string' && track.plain.trim()) {
    lines = parsePlainLyrics(track.plain);
  }

  if (lines.length === 0 && !allInstrumental) {
    return null;
  }

  const syncLevel = normalizeSyncLevel(track.syncLevel, hasWords, hasTimedLines);

  const lyrics: LyricsData = {
    title,
    artist,
    album,
    duration,
    videoId: query.videoId,
    provider: 'LiriQo',
    upstreamProvider: upstreamProvider || provider,
    attribution: upstreamProvider ? `LiriQo · ${upstreamProvider}` : 'LiriQo',
    syncLevel,
    instrumental: allInstrumental,
    lines,
  };

  return {
    lyrics,
    isExactVideoId,
    providerScore: matchScore,
  };
}

export class LiriQoProvider implements LyricsProvider {
  public readonly name = 'LiriQo';

  public async fetchLyrics(query: LyricsQuery, signal?: AbortSignal): Promise<ProviderCandidate[]> {
    const params = new URLSearchParams();
    if (query.videoId) params.set('videoId', query.videoId);
    params.set('title', query.title);
    if (query.artist && query.artist.toLowerCase() !== 'unknown artist') {
      params.set('artist', query.artist);
    }
    if (typeof query.duration === 'number' && query.duration > 0) {
      params.set('duration', String(Math.round(query.duration)));
    }
    params.set('mode', 'quality');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error('Request timeout')), REQUEST_TIMEOUT_MS);

    const onExternalAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(`${LIRIQO_ENDPOINT}?${params.toString()}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 404) {
        return [];
      }

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        throw new Error(`RATE_LIMIT:${retryAfter || '5'}`);
      }

      if (!response.ok) {
        throw new Error(`HTTP_${response.status}`);
      }

      const data = (await response.json()) as LiriQoResponseRaw;
      if (!data || typeof data !== 'object') return [];

      const isExactVideoId =
        Boolean(query.videoId) &&
        (data.videoId === query.videoId || data.isVideoId === true);
      const matchScore = typeof data.matchScore === 'number' ? data.matchScore : undefined;

      const rawTracks: LiriQoTrackRaw[] = [];
      if (data.primary && typeof data.primary === 'object') {
        rawTracks.push(data.primary);
      }
      if (Array.isArray(data.tracks)) {
        for (const t of data.tracks) {
          if (t && typeof t === 'object' && t !== data.primary) {
            rawTracks.push(t);
          }
        }
      }

      const candidates: ProviderCandidate[] = [];
      for (const track of rawTracks) {
        const mapped = mapTrackToCandidate(track, query, isExactVideoId, matchScore);
        if (mapped) {
          candidates.push(mapped);
        }
      }

      return candidates;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
