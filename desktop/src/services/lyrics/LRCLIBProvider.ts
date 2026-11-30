import type {
  LyricsData,
  LyricsProvider,
  LyricsQuery,
  ProviderCandidate,
} from './LyricsProvider';
import {
  parseLrcLyrics,
  parseLyricsfileYaml,
  parsePlainLyrics,
} from './lyricsParser';

const LRCLIB_BASE = 'https://lrclib.net/api';
const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = 'Lyra/1.0.0 (Windows Desktop Lyrics Overlay)';

interface LrclibRecordRaw {
  id?: unknown;
  trackName?: unknown;
  artistName?: unknown;
  albumName?: unknown;
  duration?: unknown;
  instrumental?: unknown;
  hasWordSync?: unknown;
  plainLyrics?: unknown;
  syncedLyrics?: unknown;
  lyricsfile?: unknown;
}

function mapLrclibRecord(record: LrclibRecordRaw, query: LyricsQuery): ProviderCandidate | null {
  if (!record || typeof record !== 'object') return null;

  const title =
    typeof record.trackName === 'string' && record.trackName.trim()
      ? record.trackName.trim()
      : query.title;
  const artist =
    typeof record.artistName === 'string' && record.artistName.trim()
      ? record.artistName.trim()
      : query.artist;
  const album =
    typeof record.albumName === 'string' && record.albumName.trim()
      ? record.albumName.trim()
      : undefined;
  const duration =
    typeof record.duration === 'number' && Number.isFinite(record.duration) && record.duration > 0
      ? record.duration
      : undefined;

  if (record.instrumental === true) {
    return {
      lyrics: {
        title,
        artist,
        album,
        duration,
        videoId: query.videoId,
        provider: 'LRCLIB',
        attribution: 'LRCLIB',
        syncLevel: 'plain',
        instrumental: true,
        lines: [],
      },
    };
  }

  // 1. Prioritize Lyricsfile YAML when hasWordSync is true (or lyricsfile contains word sync)
  if (record.hasWordSync === true && typeof record.lyricsfile === 'string' && record.lyricsfile.trim()) {
    const parsed = parseLyricsfileYaml(record.lyricsfile);
    if (parsed && parsed.lines.length > 0) {
      const lyrics: LyricsData = {
        title,
        artist,
        album,
        duration: duration ?? (parsed.durationMs ? parsed.durationMs / 1000 : undefined),
        videoId: query.videoId,
        provider: 'LRCLIB',
        attribution: 'LRCLIB',
        syncLevel: parsed.syncLevel,
        instrumental: false,
        lines: parsed.lines,
      };
      return { lyrics };
    }
  }

  // 2. Line-synced LRC lyrics
  if (typeof record.syncedLyrics === 'string' && record.syncedLyrics.trim()) {
    const lines = parseLrcLyrics(record.syncedLyrics, duration ?? query.duration);
    if (lines.length > 0) {
      return {
        lyrics: {
          title,
          artist,
          album,
          duration,
          videoId: query.videoId,
          provider: 'LRCLIB',
          attribution: 'LRCLIB',
          syncLevel: 'line',
          instrumental: false,
          lines,
        },
      };
    }
  }

  // 3. Fallback to Lyricsfile YAML even if hasWordSync was false (may contain line-level timing)
  if (typeof record.lyricsfile === 'string' && record.lyricsfile.trim()) {
    const parsed = parseLyricsfileYaml(record.lyricsfile);
    if (parsed && parsed.lines.length > 0) {
      return {
        lyrics: {
          title,
          artist,
          album,
          duration,
          videoId: query.videoId,
          provider: 'LRCLIB',
          attribution: 'LRCLIB',
          syncLevel: parsed.syncLevel,
          instrumental: false,
          lines: parsed.lines,
        },
      };
    }
  }

  // 4. Plain unsynchronized lyrics
  if (typeof record.plainLyrics === 'string' && record.plainLyrics.trim()) {
    const lines = parsePlainLyrics(record.plainLyrics);
    if (lines.length > 0) {
      return {
        lyrics: {
          title,
          artist,
          album,
          duration,
          videoId: query.videoId,
          provider: 'LRCLIB',
          attribution: 'LRCLIB',
          syncLevel: 'plain',
          instrumental: false,
          lines,
        },
      };
    }
  }

  return null;
}

async function fetchJsonWithTimeout(url: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error('Request timeout')), REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export class LRCLIBProvider implements LyricsProvider {
  public readonly name = 'LRCLIB';

  public async fetchLyrics(query: LyricsQuery, signal?: AbortSignal): Promise<ProviderCandidate[]> {
    const candidates: ProviderCandidate[] = [];
    const hasArtist = Boolean(query.artist && query.artist.toLowerCase() !== 'unknown artist');

    // Step 1: Exact GET /api/get when artist & duration are available
    if (hasArtist && typeof query.duration === 'number' && query.duration > 0) {
      const getParams = new URLSearchParams({
        track_name: query.title,
        artist_name: query.artist,
        duration: String(Math.round(query.duration)),
      });

      const res = await fetchJsonWithTimeout(`${LRCLIB_BASE}/get?${getParams.toString()}`, signal);
      if (res.status === 429) {
        const retryAfter = res.headers.get('Retry-After');
        throw new Error(`RATE_LIMIT:${retryAfter || '5'}`);
      }
      if (res.ok) {
        const record = (await res.json()) as LrclibRecordRaw;
        const mapped = mapLrclibRecord(record, query);
        if (mapped) {
          candidates.push(mapped);
          // If exact match already has word sync, return immediately
          if (mapped.lyrics.syncLevel === 'word' || mapped.lyrics.instrumental) {
            return candidates;
          }
        }
      } else if (res.status !== 404) {
        throw new Error(`HTTP_${res.status}`);
      }
    }

    // Step 2: Search GET /api/search to find better synced / word-synced records
    const searchParams = new URLSearchParams();
    if (hasArtist) {
      searchParams.set('track_name', query.title);
      searchParams.set('artist_name', query.artist);
    } else {
      searchParams.set('q', query.title);
    }

    const searchRes = await fetchJsonWithTimeout(`${LRCLIB_BASE}/search?${searchParams.toString()}`, signal);
    if (searchRes.status === 429) {
      const retryAfter = searchRes.headers.get('Retry-After');
      throw new Error(`RATE_LIMIT:${retryAfter || '5'}`);
    }
    if (!searchRes.ok) {
      if (candidates.length > 0) return candidates;
      throw new Error(`HTTP_${searchRes.status}`);
    }

    const records = (await searchRes.json()) as LrclibRecordRaw[];
    if (Array.isArray(records)) {
      // Prioritize records with hasWordSync === true first
      const sorted = [...records].sort((a, b) => {
        const aWord = a?.hasWordSync === true ? 1 : 0;
        const bWord = b?.hasWordSync === true ? 1 : 0;
        return bWord - aWord;
      });

      for (const rec of sorted) {
        const mapped = mapLrclibRecord(rec, query);
        if (mapped) {
          candidates.push(mapped);
        }
      }
    }

    return candidates;
  }
}
