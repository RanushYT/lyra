import type { MusicTrackItem, SavedPlaylist } from '../../types/music';
import { searchMockCatalog } from '../../data/mockCatalog';
import type { SearchMode } from './songDiscoveryEngine';

export type { SearchMode } from './songDiscoveryEngine';

const YT_DATA_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YT_OEMBED_URL = 'https://www.youtube.com/oembed';

/**
 * Extract a YouTube playlist ID from a playlist URL, watch URL with &list=, or raw ID.
 */
export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(PL|OLAK5uy_|RD|UU|LL|FL)[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const list = url.searchParams.get('list');
    if (list && /^[a-zA-Z0-9_-]{8,128}$/.test(list)) {
      return list;
    }
  } catch {
    // Not a URL
  }

  return null;
}

/**
 * Extract a YouTube video ID from a watch URL, youtu.be link, YouTube Music URL, or raw 11-char ID.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

    if (url.hostname === 'youtu.be') {
      const seg = url.pathname.replace(/^\//, '').split('/')[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) return seg;
    }

    const embedMatch = url.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
    if (embedMatch) return embedMatch[1];
  } catch {
    // Not a URL
  }

  return null;
}

/**
 * Parse ISO-8601 duration (e.g., PT3M33S) into seconds.
 */
function parseIsoDuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}

/**
 * Resolve metadata for a single YouTube video using the official oEmbed endpoint (no API key needed).
 */
export async function fetchYouTubeOEmbed(videoId: string): Promise<MusicTrackItem | null> {
  const url = `${YT_OEMBED_URL}?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`,
  )}&format=json`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = (await res.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };

  return {
    id: `yt-${videoId}`,
    videoId,
    title: data.title?.trim() || `YouTube Video (${videoId})`,
    artist: data.author_name?.trim() || 'YouTube',
    album: 'YouTube',
    durationSec: 0,
    artworkUrl:
      data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    artworkGradient: 'linear-gradient(135deg, #1f1b2d 0%, #f44c26 100%)',
    accentHex: '#f44c26',
  };
}

/**
 * Search YouTube music videos using the official YouTube Data API v3.
 */
export async function searchYouTubeDataApi(
  query: string,
  apiKey: string,
): Promise<MusicTrackItem[]> {
  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10', // Music
    maxResults: '15',
    q: query,
    key: apiKey,
  });

  const searchRes = await fetch(`${YT_DATA_API_BASE}/search?${searchParams.toString()}`);
  if (!searchRes.ok) {
    const errBody = (await searchRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(errBody.error?.message || `YouTube API error (${searchRes.status})`);
  }

  const searchJson = (await searchRes.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };

  const items = searchJson.items ?? [];
  const videoIds = items
    .map((i) => i.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) return [];

  // Fetch durations via official videos endpoint
  const durationMap = new Map<string, number>();
  try {
    const vidParams = new URLSearchParams({
      part: 'contentDetails',
      id: videoIds.join(','),
      key: apiKey,
    });
    const vidRes = await fetch(`${YT_DATA_API_BASE}/videos?${vidParams.toString()}`);
    if (vidRes.ok) {
      const vidJson = (await vidRes.json()) as {
        items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
      };
      for (const v of vidJson.items ?? []) {
        if (v.id && v.contentDetails?.duration) {
          durationMap.set(v.id, parseIsoDuration(v.contentDetails.duration));
        }
      }
    }
  } catch {
    // Duration enrichment is optional
  }

  return items
    .filter((i) => Boolean(i.id?.videoId))
    .map((i) => {
      const vid = i.id!.videoId!;
      const rawTitle = i.snippet?.title || 'Untitled';
      const channel = (i.snippet?.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, '');
      const thumb =
        i.snippet?.thumbnails?.high?.url ||
        i.snippet?.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

      return {
        id: `yt-${vid}`,
        videoId: vid,
        title: rawTitle,
        artist: channel,
        album: 'YouTube Music',
        durationSec: durationMap.get(vid) ?? 0,
        artworkUrl: thumb,
        artworkGradient: 'linear-gradient(135deg, #18181b 0%, #f44c26 100%)',
        accentHex: '#f44c26',
      };
    });
}

export interface UnifiedSearchResult {
  tracks: MusicTrackItem[];
  mode: 'youtube_api' | 'oembed' | 'local_catalog';
  error?: string;
}

/**
 * Unified search:
 * 1. If query is a YouTube/YTM URL or 11-char videoId -> resolve via official oEmbed.
 * 2. If user configured a YouTube Data API v3 key -> query official YouTube Data API v3.
 * 3. Otherwise -> filter built-in playable YouTube tracks in local catalog.
 */
export async function searchPlayableMusic(
  query: string,
  mode: SearchMode = 'original_first',
): Promise<UnifiedSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { tracks: [], mode: 'local_catalog' };
  }

  const directVideoId = extractYouTubeVideoId(trimmed);
  if (directVideoId) {
    try {
      const item = await fetchYouTubeOEmbed(directVideoId);
      if (item) {
        return { tracks: [item], mode: 'oembed' };
      }
    } catch {
      // Fall through
    }
  }

  if (typeof window !== 'undefined' && window.lyraAPI?.searchYouTube) {
    try {
      const items = await window.lyraAPI.searchYouTube(trimmed, mode);
      const tracks: MusicTrackItem[] = items.map((i) => ({
        id: i.id,
        videoId: i.videoId,
        title: i.title,
        artist: i.artist,
        album: i.album,
        channelTitle: i.channelTitle,
        durationSec: i.durationSec,
        artworkUrl: i.artworkUrl,
        isOfficial: i.isOfficial,
        confidence: i.confidence,
        versionTag: i.versionTag,
        artworkGradient: 'linear-gradient(135deg, #18181b 0%, #e13c20 100%)',
        accentHex: '#e13c20',
      }));
      return { tracks, mode: 'youtube_api' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'YouTube API search failed';
      const fallback = searchMockCatalog(trimmed).songs;
      return {
        tracks: fallback,
        mode: 'local_catalog',
        error: msg === 'NO_API_KEY' ? undefined : msg,
      };
    }
  }

  return {
    tracks: searchMockCatalog(trimmed).songs,
    mode: 'local_catalog',
  };
}

const PLAYLIST_GRADIENTS = [
  'linear-gradient(135deg, #e13c20 0%, #f97316 100%)',
  'linear-gradient(135deg, #0d9488 0%, #2563eb 100%)',
  'linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)',
  'linear-gradient(135deg, #1e293b 0%, #e13c20 100%)',
];

/**
 * Import a YouTube / YouTube Music playlist by URL or ID.
 * Uses YouTube Data API v3 when an API key is provided, and falls back to the
 * Electron main-process public playlist resolver when no API key is configured.
 */
export async function importYouTubePlaylist(input: string): Promise<SavedPlaylist> {
  const playlistId = extractYouTubePlaylistId(input);
  if (!playlistId) {
    throw new Error('Please paste a valid YouTube or YouTube Music playlist link (with ?list=...).');
  }

  const gradient = PLAYLIST_GRADIENTS[playlistId.length % PLAYLIST_GRADIENTS.length];
  const sourceUrl = `https://www.youtube.com/playlist?list=${playlistId}`;

  if (typeof window !== 'undefined' && window.lyraAPI?.fetchYouTubePlaylist) {
    const resolved = await window.lyraAPI.fetchYouTubePlaylist(playlistId);
    const tracks: MusicTrackItem[] = resolved.tracks.map((t) => ({
      id: t.id,
      videoId: t.videoId,
      title: t.title,
      artist: t.artist,
      album: t.album,
      durationSec: t.durationSec,
      artworkUrl: t.artworkUrl,
      artworkGradient: gradient,
      accentHex: '#e13c20',
    }));

    return {
      id: `pl-${playlistId}`,
      playlistId,
      title: resolved.title,
      subtitle: resolved.subtitle,
      sourceUrl,
      artworkUrl: resolved.artworkUrl || tracks[0]?.artworkUrl,
      artworkGradient: gradient,
      tracks,
      createdAt: Date.now(),
      isImported: true,
    };
  }

  throw new Error('YouTube playlist import requires the desktop app.');
}
