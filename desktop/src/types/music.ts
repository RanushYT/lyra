export type MusicPageId =
  | 'home'
  | 'explore'
  | 'search'
  | 'library'
  | 'playlists'
  | 'recent'
  | 'settings';

export type LibraryTab =
  | 'liked'
  | 'albums'
  | 'artists'
  | 'playlists'
  | 'recent';

export interface MusicTrackItem {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl?: string;
  artworkGradient: string;
  accentHex: string;
  isPlaceholder?: boolean;
  liked?: boolean;
  channelTitle?: string;
  isOfficial?: boolean;
  confidence?: 'high' | 'medium' | 'low';
  versionTag?: string;
}

export interface AlbumItem {
  id: string;
  title: string;
  artist: string;
  year: string;
  trackCount: number;
  artworkGradient: string;
  isPlaceholder: true;
}

export interface ArtistItem {
  id: string;
  name: string;
  genre: string;
  monthlyListeners: string;
  avatarGradient: string;
  isPlaceholder: true;
}

export interface PlaylistItem {
  id: string;
  title: string;
  subtitle: string;
  trackCount: number;
  artworkGradient: string;
  isPlaceholder: true;
}

export interface SavedPlaylist {
  id: string;
  playlistId?: string;
  title: string;
  subtitle: string;
  sourceUrl?: string;
  artworkUrl?: string;
  artworkGradient: string;
  tracks: MusicTrackItem[];
  createdAt: number;
  isImported: boolean;
}

export interface GenreCategory {
  id: string;
  name: string;
  accent: string;
}

export interface MusicSearchResults {
  songs: MusicTrackItem[];
  artists: ArtistItem[];
  albums: AlbumItem[];
}
