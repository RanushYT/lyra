import React, { useState } from 'react';
import {
  Search,
  Play,
  History,
  Disc3,
  Radio,
  ArrowRight,
  Music2,
} from 'lucide-react';
import MusicCard from './MusicCard';
import ArtistCard from './ArtistCard';
import {
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_PLAYLISTS,
  MOCK_TRACKS,
} from '../../data/mockCatalog';
import type { MusicPageId, MusicTrackItem, SavedPlaylist } from '../../types/music';
import type { PlaybackSourceId } from '../../services/playback/PlaybackSource';

interface HomePageProps {
  activeSourceId: PlaybackSourceId;
  sourceConnected: boolean;
  activeTrackId?: string;
  recentPlays: MusicTrackItem[];
  savedPlaylists: SavedPlaylist[];
  followedArtistIds: string[];
  onSelectTrack: (track: MusicTrackItem, queue?: MusicTrackItem[]) => void;
  onPlayPlaylist: (playlist: SavedPlaylist) => void;
  onToggleFollowArtist: (artistId: string) => void;
  onNavigate: (page: MusicPageId) => void;
  onQuickSearch: (query: string) => void;
}

const TRENDING_QUERIES = [
  '80s Pop Gold',
  'Synthwave Focus',
  'Rick Astley',
  'Acoustic Morning',
  'Top 50 Global',
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const HomePage: React.FC<HomePageProps> = ({
  activeSourceId,
  sourceConnected,
  activeTrackId,
  recentPlays,
  savedPlaylists,
  followedArtistIds,
  onSelectTrack,
  onPlayPlaylist,
  onToggleFollowArtist,
  onNavigate,
  onQuickSearch,
}) => {
  const [heroQuery, setHeroQuery] = useState('');
  const featured = recentPlays[0] ?? MOCK_TRACKS[0];
  const jumpBackTracks = (recentPlays.length > 0 ? recentPlays : MOCK_TRACKS).slice(0, 6);
  const followedSet = new Set(followedArtistIds);

  const sourceLabel =
    activeSourceId === 'youtube_iframe'
      ? 'Built-in YouTube IFrame'
      : 'Chrome Extension (YouTube Music)';

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (heroQuery.trim()) {
      onQuickSearch(heroQuery.trim());
    } else {
      onNavigate('search');
    }
  };

  return (
    <div className="ym-page">
      {/* Studio Greeting Header */}
      <section className="ym-studio-header">
        <div className="ym-studio-header-left">
          <span className="ym-sample-pill">
            <span className="ym-pill-dot" />
            <span>STUDIO LYRICS FEED</span>
          </span>
          <h1 className="ym-greeting">{getGreeting()}</h1>
          <p className="ym-hero-sub">
            Pick up where you left off or explore curated soundscapes with real-time synchronized lyrics.
          </p>
        </div>

        <div className="ym-output-card">
          <div className="ym-output-icon">
            <Radio size={18} />
          </div>
          <div className="ym-output-meta">
            <span className="ym-output-label">ACTIVE SOURCE</span>
            <strong className="ym-output-value">{sourceLabel}</strong>
          </div>
          <span className={`ym-output-badge ${sourceConnected ? 'is-live' : ''}`}>
            {sourceConnected ? 'LIVE SYNC' : 'READY'}
          </span>
        </div>
      </section>

      {/* Hero Search Bar */}
      <section className="ym-hero-search-panel">
        <form className="ym-hero-search-form" onSubmit={handleHeroSubmit}>
          <Search size={17} className="ym-hero-search-icon" />
          <input
            type="text"
            value={heroQuery}
            onChange={(e) => setHeroQuery(e.target.value)}
            placeholder="Search songs, artists, YouTube Music, or lyrics..."
            aria-label="Search songs, artists, or lyrics"
          />
          <button type="submit" className="ym-hero-search-kbd">
            Search
          </button>
        </form>
        <div className="ym-trending-row">
          <span className="ym-trending-label">Trending queries:</span>
          {TRENDING_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              className="ym-trending-chip"
              onClick={() => onQuickSearch(q)}
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Jump Back In */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2 className="ym-title-with-icon">
            <History size={17} className="ym-accent-icon" />
            <span>Jump Back In</span>
          </h2>
          <span className="ym-section-note">{jumpBackTracks.length} recent sessions</span>
        </div>

        <div className="ym-jump-grid">
          {jumpBackTracks.map((track, idx) => {
            const isCurrent = activeTrackId === track.id || (!activeTrackId && idx === 0);
            return (
              <div
                key={`jump-${track.id}`}
                className={`ym-jump-card ${isCurrent ? 'is-current' : ''}`}
                onClick={() => onSelectTrack(track)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTrack(track);
                  }
                }}
              >
                <div
                  className="ym-jump-thumb"
                  style={
                    track.artworkUrl
                      ? { backgroundImage: `url(${track.artworkUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                      : { background: track.artworkGradient }
                  }
                >
                  {!track.artworkUrl && <Music2 size={18} color="#fff" />}
                </div>
                <div className="ym-jump-meta">
                  <div className="ym-jump-tag-row">
                    <span className={`ym-jump-tag ${isCurrent ? 'is-playing' : ''}`}>
                      {isCurrent ? 'FEATURED' : track.videoId ? 'YOUTUBE' : 'CURATED'}
                    </span>
                    <span className="ym-jump-album">{track.album}</span>
                  </div>
                  <strong className="ym-jump-title">{track.title}</strong>
                  <span className="ym-jump-sub">{track.artist}</span>
                </div>
                <button
                  type="button"
                  className="ym-jump-play"
                  aria-label={`Play ${track.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTrack(track);
                  }}
                >
                  <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Spotlight Banner */}
      <section
        className="ym-spotlight-banner"
        onClick={() => onSelectTrack(featured)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTrack(featured);
          }
        }}
      >
        <div className="ym-spotlight-left">
          <div className="ym-spotlight-badges">
            <span className="ym-spotlight-badge-coral">EXCLUSIVE STUDIO PREMIERE</span>
            <span className="ym-spotlight-badge-neutral">YOUTUBE MUSIC SYNC</span>
          </div>
          <h2 className="ym-spotlight-title">
            Featured Spotlight: {featured.title}
          </h2>
          <p className="ym-spotlight-desc">
            Experience {featured.artist}&apos;s &ldquo;{featured.album}&rdquo; with instant synchronized lyrics,
            word-by-word timing, and full-screen studio mode.
          </p>
          <div className="ym-hero-actions">
            <button
              type="button"
              className="ym-btn-primary"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTrack(featured);
              }}
            >
              <Play size={14} fill="currentColor" />
              <span>Play Now</span>
            </button>
            <button
              type="button"
              className="ym-btn-secondary"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('explore');
              }}
            >
              Browse Explore
            </button>
          </div>
        </div>

        <div className="ym-spotlight-visual" aria-hidden="true">
          <div className="ym-vinyl-disc">
            <div className="ym-vinyl-label" />
          </div>
          <div
            className="ym-spotlight-cover"
            style={
              featured.artworkUrl
                ? { backgroundImage: `url(${featured.artworkUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                : { background: featured.artworkGradient }
            }
          >
            {!featured.artworkUrl && <Disc3 size={42} color="#fff" />}
          </div>
        </div>
      </section>

      {/* Made For You */}
      <section className="ym-section">
        <div className="ym-section-header">
          <div>
            <h2>Made For You</h2>
            <p className="ym-section-sub">Curated tracks ready for built-in playback and live lyrics</p>
          </div>
          <button className="ym-link-btn" onClick={() => onNavigate('explore')}>
            <span>Show All</span>
            <ArrowRight size={14} />
          </button>
        </div>
        <div className="ym-horizontal-row">
          {MOCK_TRACKS.map((track, idx) => (
            <MusicCard
              key={track.id}
              title={track.title}
              subtitle={`${track.artist} · ${track.album}`}
              artworkGradient={track.artworkGradient}
              artworkUrl={track.artworkUrl}
              badge={idx % 3 === 0 ? 'LOSSLESS' : idx % 3 === 1 ? 'ATMOS' : '24-BIT'}
              onSelect={() => onSelectTrack(track)}
            />
          ))}
        </div>
      </section>

      {/* Trending Artists */}
      <section className="ym-section">
        <div className="ym-section-header">
          <div>
            <h2>Trending Artists</h2>
            <p className="ym-section-sub">Top-streamed voices across high-definition studio stations</p>
          </div>
        </div>
        <div className="ym-horizontal-row">
          {MOCK_ARTISTS.map((artist) => (
            <ArtistCard
              key={artist.id}
              artist={artist}
              following={followedSet.has(artist.id)}
              onToggleFollow={onToggleFollowArtist}
              onSelect={() => onNavigate('explore')}
            />
          ))}
        </div>
      </section>

      {/* Popular Playlists & Albums */}
      <section className="ym-section">
        <div className="ym-section-header">
          <div>
            <h2>Popular Playlists</h2>
            <p className="ym-section-sub">Your imported YouTube playlists and curated collections</p>
          </div>
          <button className="ym-link-btn" onClick={() => onNavigate('playlists')}>
            <span>All playlists</span>
            <ArrowRight size={14} />
          </button>
        </div>
        <div className="ym-horizontal-row">
          {savedPlaylists.map((pl) => (
            <MusicCard
              key={pl.id}
              title={pl.title}
              subtitle={`${pl.subtitle} · ${pl.tracks.length} tracks`}
              artworkGradient={pl.artworkGradient}
              artworkUrl={pl.artworkUrl}
              badge="IMPORTED"
              onSelect={() => onPlayPlaylist(pl)}
            />
          ))}
          {MOCK_PLAYLISTS.map((pl) => (
            <MusicCard
              key={pl.id}
              title={pl.title}
              subtitle={`${pl.subtitle} · ${pl.trackCount} tracks`}
              artworkGradient={pl.artworkGradient}
              badge="COLLECTION"
              onSelect={() => onNavigate('playlists')}
            />
          ))}
          {MOCK_ALBUMS.map((album) => (
            <MusicCard
              key={album.id}
              title={album.title}
              subtitle={`${album.artist} · ${album.year}`}
              artworkGradient={album.artworkGradient}
              badge="ALBUM"
              onSelect={() => onNavigate('library')}
            />
          ))}
        </div>
      </section>
    </div>
  );
};

export default HomePage;
