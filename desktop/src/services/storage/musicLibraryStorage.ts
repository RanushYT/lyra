import type { MusicPageId, MusicTrackItem, SavedPlaylist } from '../../types/music';

const KEYS = {
  RECENT_PLAYS: 'lyra:music:recent_plays:v1',
  SAVED_PLAYLISTS: 'lyra:music:saved_playlists:v1',
  LIKED_TRACKS: 'lyra:music:liked_tracks:v1',
  FOLLOWED_ARTISTS: 'lyra:music:followed_artists:v1',
  UI_PREFS: 'lyra:music:ui_prefs:v1',
} as const;

const MAX_RECENT_PLAYS = 50;

export interface MusicUiPrefs {
  sidebarCollapsed: boolean;
  activePage: MusicPageId;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or serialization errors
  }
}

function trackIdentity(track: Pick<MusicTrackItem, 'id' | 'videoId' | 'title' | 'artist'>): string {
  if (track.videoId) return `vid:${track.videoId}`;
  return `meta:${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
}

export function loadRecentPlays(): MusicTrackItem[] {
  const list = readJson<MusicTrackItem[]>(KEYS.RECENT_PLAYS, []);
  return Array.isArray(list) ? list : [];
}

export function recordRecentPlay(track: MusicTrackItem): MusicTrackItem[] {
  const existing = loadRecentPlays();
  const key = trackIdentity(track);
  const filtered = existing.filter((t) => trackIdentity(t) !== key);
  const updated = [track, ...filtered].slice(0, MAX_RECENT_PLAYS);
  writeJson(KEYS.RECENT_PLAYS, updated);
  return updated;
}

export function mergeRecentPlays(entries: MusicTrackItem[]): MusicTrackItem[] {
  if (entries.length === 0) return loadRecentPlays();
  const existing = loadRecentPlays();
  const seen = new Set<string>();
  const merged: MusicTrackItem[] = [];
  for (const item of [...entries, ...existing]) {
    const key = trackIdentity(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= MAX_RECENT_PLAYS) break;
  }
  writeJson(KEYS.RECENT_PLAYS, merged);
  return merged;
}

export function clearRecentPlays(): MusicTrackItem[] {
  writeJson(KEYS.RECENT_PLAYS, []);
  return [];
}

export function loadSavedPlaylists(): SavedPlaylist[] {
  const list = readJson<SavedPlaylist[]>(KEYS.SAVED_PLAYLISTS, []);
  return Array.isArray(list) ? list : [];
}

export function savePlaylist(playlist: SavedPlaylist): SavedPlaylist[] {
  const existing = loadSavedPlaylists();
  const filtered = existing.filter(
    (p) =>
      p.id !== playlist.id &&
      !(playlist.playlistId && p.playlistId === playlist.playlistId),
  );
  const updated = [playlist, ...filtered];
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function removeSavedPlaylist(id: string): SavedPlaylist[] {
  const updated = loadSavedPlaylists().filter((p) => p.id !== id);
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function createCustomPlaylist(title: string, subtitle = 'Custom Playlist'): SavedPlaylist[] {
  const trimmed = title.trim();
  if (!trimmed) return loadSavedPlaylists();
  const newPlaylist: SavedPlaylist = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: trimmed,
    subtitle,
    artworkGradient: 'linear-gradient(135deg, #b22400 0%, #f04823 55%, #1f2937 100%)',
    tracks: [],
    createdAt: Date.now(),
    isImported: false,
  };
  const updated = [newPlaylist, ...loadSavedPlaylists()];
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function renamePlaylist(playlistId: string, title: string): SavedPlaylist[] {
  const trimmed = title.trim();
  if (!trimmed) return loadSavedPlaylists();
  const updated = loadSavedPlaylists().map((p) =>
    p.id === playlistId ? { ...p, title: trimmed } : p,
  );
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function reorderPlaylistTrack(
  playlistId: string,
  fromIndex: number,
  toIndex: number,
): SavedPlaylist[] {
  const updated = loadSavedPlaylists().map((p) => {
    if (p.id !== playlistId) return p;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= p.tracks.length ||
      toIndex >= p.tracks.length ||
      fromIndex === toIndex
    ) {
      return p;
    }
    const nextTracks = [...p.tracks];
    const [moved] = nextTracks.splice(fromIndex, 1);
    nextTracks.splice(toIndex, 0, moved);
    return {
      ...p,
      tracks: nextTracks,
      artworkUrl: p.artworkUrl || nextTracks.find((t) => t.artworkUrl)?.artworkUrl,
    };
  });
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function addTrackToPlaylist(playlistId: string, track: MusicTrackItem): SavedPlaylist[] {
  const key = trackIdentity(track);
  const updated = loadSavedPlaylists().map((p) => {
    if (p.id !== playlistId) return p;
    if (p.tracks.some((t) => trackIdentity(t) === key)) {
      return p;
    }
    const nextTracks = [...p.tracks, track];
    return {
      ...p,
      tracks: nextTracks,
      artworkUrl: p.artworkUrl || track.artworkUrl,
    };
  });
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function removeTrackFromPlaylist(playlistId: string, trackIndex: number): SavedPlaylist[] {
  const updated = loadSavedPlaylists().map((p) => {
    if (p.id !== playlistId) return p;
    if (trackIndex < 0 || trackIndex >= p.tracks.length) return p;
    const nextTracks = p.tracks.filter((_, idx) => idx !== trackIndex);
    return {
      ...p,
      tracks: nextTracks,
    };
  });
  writeJson(KEYS.SAVED_PLAYLISTS, updated);
  return updated;
}

export function loadLikedTracks(): MusicTrackItem[] {
  const list = readJson<MusicTrackItem[]>(KEYS.LIKED_TRACKS, []);
  return Array.isArray(list) ? list : [];
}

export function toggleLikedTrack(track: MusicTrackItem): MusicTrackItem[] {
  const existing = loadLikedTracks();
  const key = trackIdentity(track);
  const exists = existing.some((t) => trackIdentity(t) === key);
  const updated = exists
    ? existing.filter((t) => trackIdentity(t) !== key)
    : [{ ...track, liked: true }, ...existing];
  writeJson(KEYS.LIKED_TRACKS, updated);
  return updated;
}

export function loadFollowedArtistIds(): string[] {
  const list = readJson<string[]>(KEYS.FOLLOWED_ARTISTS, []);
  return Array.isArray(list) ? list : [];
}

export function toggleFollowedArtistId(artistId: string): string[] {
  const existing = loadFollowedArtistIds();
  const exists = existing.includes(artistId);
  const updated = exists
    ? existing.filter((id) => id !== artistId)
    : [...existing, artistId];
  writeJson(KEYS.FOLLOWED_ARTISTS, updated);
  return updated;
}

export function loadUiPrefs(): MusicUiPrefs {
  return readJson<MusicUiPrefs>(KEYS.UI_PREFS, {
    sidebarCollapsed: false,
    activePage: 'home',
  });
}

export function saveUiPrefs(prefs: MusicUiPrefs): void {
  writeJson(KEYS.UI_PREFS, prefs);
}

/**
 * Pick a random playable track from Liked Songs and Play History (excluding the track
 * that just finished), falling back to catalog tracks if needed.
 */
export function pickRecommendedTrack(
  currentTrack: { id?: string; videoId?: string } | null | undefined,
  likedTracks: MusicTrackItem[],
  recentPlays: MusicTrackItem[],
  fallbackTracks: MusicTrackItem[] = [],
): MusicTrackItem | null {
  const isSameAsCurrent = (t: MusicTrackItem): boolean => {
    if (!currentTrack) return false;
    if (currentTrack.videoId && t.videoId && t.videoId === currentTrack.videoId) return true;
    if (currentTrack.id && t.id === currentTrack.id) return true;
    return false;
  };

  const poolMap = new Map<string, MusicTrackItem>();
  for (const t of [...likedTracks, ...recentPlays]) {
    if (!t.videoId || isSameAsCurrent(t)) continue;
    const key = `vid:${t.videoId}`;
    if (!poolMap.has(key)) poolMap.set(key, t);
  }

  let pool = Array.from(poolMap.values());
  if (pool.length === 0) {
    pool = fallbackTracks.filter((t) => Boolean(t.videoId) && !isSameAsCurrent(t));
  }
  if (pool.length === 0) return null;

  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}
