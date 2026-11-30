import type {
  AlbumItem,
  ArtistItem,
  GenreCategory,
  MusicSearchResults,
  MusicTrackItem,
  PlaylistItem,
} from '../types/music';

export const MOCK_TRACKS: MusicTrackItem[] = [
  {
    id: 'yt-dQw4w9WgXcQ',
    videoId: 'dQw4w9WgXcQ',
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    album: 'Whenever You Need Somebody',
    durationSec: 213,
    artworkUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #27273a 0%, #4f46e5 100%)',
    accentHex: '#6366f1',
    liked: true,
  },
  {
    id: 'yt-OPf0YbXqDm0',
    videoId: 'OPf0YbXqDm0',
    title: 'Uptown Funk',
    artist: 'Mark Ronson ft. Bruno Mars',
    album: 'Uptown Special',
    durationSec: 270,
    artworkUrl: 'https://i.ytimg.com/vi/OPf0YbXqDm0/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #1f2937 0%, #0ea5e9 100%)',
    accentHex: '#0ea5e9',
    liked: true,
  },
  {
    id: 'yt-JGwWNGJdvx8',
    videoId: 'JGwWNGJdvx8',
    title: 'Shape of You',
    artist: 'Ed Sheeran',
    album: '÷ (Divide)',
    durationSec: 263,
    artworkUrl: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #292524 0%, #d97706 100%)',
    accentHex: '#f59e0b',
    liked: false,
  },
  {
    id: 'yt-fJ9rUzIMcZQ',
    videoId: 'fJ9rUzIMcZQ',
    title: 'Bohemian Rhapsody',
    artist: 'Queen',
    album: 'A Night at the Opera',
    durationSec: 355,
    artworkUrl: 'https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #1e1b2e 0%, #e11d48 100%)',
    accentHex: '#f43f5e',
    liked: true,
  },
  {
    id: 'yt-kJQP7kiw5Fk',
    videoId: 'kJQP7kiw5Fk',
    title: 'Despacito',
    artist: 'Luis Fonsi ft. Daddy Yankee',
    album: 'Vida',
    durationSec: 281,
    artworkUrl: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #271e1b 0%, #ea580c 100%)',
    accentHex: '#f97316',
    liked: false,
  },
  {
    id: 'yt-jfKfPfyJRdk',
    videoId: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio - beats to relax/study to',
    artist: 'Lofi Girl',
    album: 'Live Stream',
    durationSec: 0,
    artworkUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #14281d 0%, #10b981 100%)',
    accentHex: '#10b981',
    liked: true,
  },
  {
    id: 'yt-4xDzrJKXOOY',
    videoId: '4xDzrJKXOOY',
    title: 'synthwave radio - chill synth / retro beats',
    artist: 'Lofi Girl Synthwave',
    album: 'Live Stream',
    durationSec: 0,
    artworkUrl: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #1f1b2d 0%, #8b5cf6 100%)',
    accentHex: '#8b5cf6',
    liked: false,
  },
  {
    id: 'yt-9bZkp7q19f0',
    videoId: '9bZkp7q19f0',
    title: 'Gangnam Style',
    artist: 'PSY',
    album: 'Psy 6 (Six Rules), Part 1',
    durationSec: 252,
    artworkUrl: 'https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg',
    artworkGradient: 'linear-gradient(135deg, #172554 0%, #3b82f6 100%)',
    accentHex: '#3b82f6',
    liked: true,
  },
];

export const MOCK_ALBUMS: AlbumItem[] = [
  {
    id: 'alb-1',
    title: 'Whenever You Need Somebody',
    artist: 'Rick Astley',
    year: '1987',
    trackCount: 10,
    artworkGradient: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 100%)',
    isPlaceholder: true,
  },
  {
    id: 'alb-2',
    title: 'Uptown Special',
    artist: 'Mark Ronson',
    year: '2015',
    trackCount: 11,
    artworkGradient: 'linear-gradient(135deg, #0f172a 0%, #0284c7 100%)',
    isPlaceholder: true,
  },
  {
    id: 'alb-3',
    title: '÷ (Divide)',
    artist: 'Ed Sheeran',
    year: '2017',
    trackCount: 16,
    artworkGradient: 'linear-gradient(135deg, #292524 0%, #b45309 100%)',
    isPlaceholder: true,
  },
  {
    id: 'alb-4',
    title: 'A Night at the Opera',
    artist: 'Queen',
    year: '1975',
    trackCount: 12,
    artworkGradient: 'linear-gradient(135deg, #271722 0%, #be123c 100%)',
    isPlaceholder: true,
  },
  {
    id: 'alb-5',
    title: 'Vida',
    artist: 'Luis Fonsi',
    year: '2019',
    trackCount: 15,
    artworkGradient: 'linear-gradient(135deg, #064e3b 0%, #059669 100%)',
    isPlaceholder: true,
  },
];

export const MOCK_ARTISTS: ArtistItem[] = [
  {
    id: 'art-1',
    name: 'Rick Astley',
    genre: 'Pop / Synth',
    monthlyListeners: '8.2M listeners',
    avatarGradient: 'linear-gradient(135deg, #312e81 0%, #6366f1 100%)',
    isPlaceholder: true,
  },
  {
    id: 'art-2',
    name: 'Bruno Mars',
    genre: 'Pop / Funk',
    monthlyListeners: '74M listeners',
    avatarGradient: 'linear-gradient(135deg, #0c4a6e 0%, #38bdf8 100%)',
    isPlaceholder: true,
  },
  {
    id: 'art-3',
    name: 'Ed Sheeran',
    genre: 'Pop / Acoustic',
    monthlyListeners: '78M listeners',
    avatarGradient: 'linear-gradient(135deg, #451a03 0%, #f59e0b 100%)',
    isPlaceholder: true,
  },
  {
    id: 'art-4',
    name: 'Queen',
    genre: 'Classic Rock',
    monthlyListeners: '52M listeners',
    avatarGradient: 'linear-gradient(135deg, #4c0519 0%, #f43f5e 100%)',
    isPlaceholder: true,
  },
  {
    id: 'art-5',
    name: 'Lofi Girl',
    genre: 'Lo-Fi Beats',
    monthlyListeners: '14M listeners',
    avatarGradient: 'linear-gradient(135deg, #064e3b 0%, #10b981 100%)',
    isPlaceholder: true,
  },
];

export const MOCK_PLAYLISTS: PlaylistItem[] = [
  {
    id: 'pl-1',
    title: '80s & Classic Hits',
    subtitle: 'Timeless pop & rock favorites',
    trackCount: 34,
    artworkGradient: 'linear-gradient(135deg, #18181b 0%, #3f3f46 100%)',
    isPlaceholder: true,
  },
  {
    id: 'pl-2',
    title: 'Synthwave & Focus',
    subtitle: 'Beats for coding and late nights',
    trackCount: 42,
    artworkGradient: 'linear-gradient(135deg, #31102f 0%, #db2777 100%)',
    isPlaceholder: true,
  },
  {
    id: 'pl-3',
    title: 'Global Pop Anthems',
    subtitle: 'Chart-topping hits worldwide',
    trackCount: 28,
    artworkGradient: 'linear-gradient(135deg, #1e293b 0%, #475569 100%)',
    isPlaceholder: true,
  },
];

export const MOCK_GENRES: GenreCategory[] = [
  { id: 'pop', name: 'Pop', accent: '#ef4444' },
  { id: 'indie', name: 'Indie & Alternative', accent: '#f97316' },
  { id: 'rnb', name: 'R&B & Soul', accent: '#8b5cf6' },
  { id: 'electronic', name: 'Electronic', accent: '#06b6d4' },
  { id: 'hiphop', name: 'Hip-Hop', accent: '#eab308' },
  { id: 'lofi', name: 'Chill & Lo-Fi', accent: '#10b981' },
  { id: 'rock', name: 'Rock', accent: '#ec4899' },
  { id: 'focus', name: 'Focus & Instrumental', accent: '#6366f1' },
];

export function searchMockCatalog(query: string): MusicSearchResults {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { songs: [], artists: [], albums: [] };
  }

  return {
    songs: MOCK_TRACKS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    ),
    artists: MOCK_ARTISTS.filter(
      (a) => a.name.toLowerCase().includes(q) || a.genre.toLowerCase().includes(q),
    ),
    albums: MOCK_ALBUMS.filter(
      (al) => al.title.toLowerCase().includes(q) || al.artist.toLowerCase().includes(q),
    ),
  };
}
