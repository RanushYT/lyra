import React, { useState } from 'react';
import { Flame, Sparkles } from 'lucide-react';
import MusicCard from './MusicCard';
import ArtistCard from './ArtistCard';
import {
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_GENRES,
  MOCK_TRACKS,
} from '../../data/mockCatalog';
import type { MusicTrackItem } from '../../types/music';

interface ExplorePageProps {
  onSelectTrack: (track: MusicTrackItem) => void;
}

const ExplorePage: React.FC<ExplorePageProps> = ({ onSelectTrack }) => {
  const [selectedGenre, setSelectedGenre] = useState<string>('all');

  return (
    <div className="ym-page">
      <div className="ym-page-header">
        <div>
          <h1>Explore</h1>
          <p className="ym-page-sub">
            Trending sounds, new releases, and moods (mock catalog ready for Stage 3 integration)
          </p>
        </div>
        <span className="ym-sample-pill">
          <Sparkles size={12} />
          <span>Sample Metadata</span>
        </span>
      </div>

      {/* Genre Categories */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2>Moods & genres</h2>
        </div>
        <div className="ym-genre-grid">
          <button
            className={`ym-genre-chip ${selectedGenre === 'all' ? 'is-active' : ''}`}
            onClick={() => setSelectedGenre('all')}
          >
            All Genres
          </button>
          {MOCK_GENRES.map((genre) => (
            <button
              key={genre.id}
              className={`ym-genre-chip ${selectedGenre === genre.id ? 'is-active' : ''}`}
              style={{ borderLeftColor: genre.accent }}
              onClick={() => setSelectedGenre(genre.id)}
            >
              {genre.name}
            </button>
          ))}
        </div>
      </section>

      {/* Trending Music */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2 className="ym-title-with-icon">
            <Flame size={18} className="ym-accent-icon" />
            <span>Trending music</span>
          </h2>
        </div>
        <div className="ym-horizontal-row">
          {MOCK_TRACKS.slice(0, 6).map((track, idx) => (
            <MusicCard
              key={`trend-${track.id}`}
              title={track.title}
              subtitle={`#${idx + 1} · ${track.artist}`}
              artworkGradient={track.artworkGradient}
              artworkUrl={track.artworkUrl}
              badge={`#${idx + 1}`}
              onSelect={() => onSelectTrack(track)}
            />
          ))}
        </div>
      </section>

      {/* Popular Songs List */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2>Popular songs</h2>
        </div>
        <div className="ym-track-grid">
          {MOCK_TRACKS.map((track, idx) => (
            <button
              key={`pop-${track.id}`}
              className="ym-track-row"
              onClick={() => onSelectTrack(track)}
            >
              <span className="ym-track-index">{idx + 1}</span>
              <div className="ym-track-thumb" style={{ background: track.artworkGradient }} />
              <div className="ym-track-info">
                <strong>{track.title}</strong>
                <span>{track.artist}</span>
              </div>
              <span className="ym-track-album">{track.album}</span>
              <span className="ym-track-dur">
                {Math.floor(track.durationSec / 60)}:
                {String(track.durationSec % 60).padStart(2, '0')}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* New Releases */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2>New releases</h2>
        </div>
        <div className="ym-horizontal-row">
          {MOCK_ALBUMS.map((album) => (
            <MusicCard
              key={`new-${album.id}`}
              title={album.title}
              subtitle={`${album.artist} · ${album.year}`}
              artworkGradient={album.artworkGradient}
              badge="NEW"
            />
          ))}
        </div>
      </section>

      {/* Popular Artists */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2>Popular artists</h2>
        </div>
        <div className="ym-horizontal-row">
          {MOCK_ARTISTS.map((artist) => (
            <ArtistCard key={`exp-art-${artist.id}`} artist={artist} />
          ))}
        </div>
      </section>
    </div>
  );
};

export default ExplorePage;
