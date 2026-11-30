import React, { useEffect, useState } from 'react';
import { Heart, Disc, User, ListMusic, History } from 'lucide-react';
import MusicCard from './MusicCard';
import ArtistCard from './ArtistCard';
import {
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_PLAYLISTS,
  MOCK_TRACKS,
} from '../../data/mockCatalog';
import type { LibraryTab, MusicTrackItem } from '../../types/music';

interface LibraryPageProps {
  initialTab?: LibraryTab;
  likedIds: Set<string>;
  onSelectTrack: (track: MusicTrackItem) => void;
}

const TABS: Array<{ id: LibraryTab; label: string; icon: React.ReactNode }> = [
  { id: 'liked', label: 'Liked Songs', icon: <Heart size={15} /> },
  { id: 'albums', label: 'Albums', icon: <Disc size={15} /> },
  { id: 'artists', label: 'Artists', icon: <User size={15} /> },
  { id: 'playlists', label: 'Playlists', icon: <ListMusic size={15} /> },
  { id: 'recent', label: 'Recently Played', icon: <History size={15} /> },
];

const LibraryPage: React.FC<LibraryPageProps> = ({
  initialTab = 'liked',
  likedIds,
  onSelectTrack,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const likedTracks = MOCK_TRACKS.filter((t) => likedIds.has(t.id));

  return (
    <div className="ym-page">
      <div className="ym-page-header">
        <div>
          <h1>Your Library</h1>
          <p className="ym-page-sub">
            Saved sample music collections (persistent library storage planned for Stage 3)
          </p>
        </div>
      </div>

      <div className="ym-tabs" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`ym-tab ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'liked' && (
        <section className="ym-section">
          <div className="ym-track-grid">
            {likedTracks.map((track, idx) => (
              <button
                key={`lib-liked-${track.id}`}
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
      )}

      {activeTab === 'albums' && (
        <section className="ym-card-grid">
          {MOCK_ALBUMS.map((album) => (
            <MusicCard
              key={`lib-alb-${album.id}`}
              title={album.title}
              subtitle={`${album.artist} · ${album.trackCount} tracks`}
              artworkGradient={album.artworkGradient}
              badge="ALBUM"
            />
          ))}
        </section>
      )}

      {activeTab === 'artists' && (
        <section className="ym-card-grid">
          {MOCK_ARTISTS.map((artist) => (
            <ArtistCard key={`lib-art-${artist.id}`} artist={artist} />
          ))}
        </section>
      )}

      {activeTab === 'playlists' && (
        <section className="ym-card-grid">
          {MOCK_PLAYLISTS.map((pl) => (
            <MusicCard
              key={`lib-pl-${pl.id}`}
              title={pl.title}
              subtitle={`${pl.subtitle} · ${pl.trackCount} tracks`}
              artworkGradient={pl.artworkGradient}
              badge="PLAYLIST"
            />
          ))}
        </section>
      )}

      {activeTab === 'recent' && (
        <section className="ym-section">
          <div className="ym-track-grid">
            {MOCK_TRACKS.map((track, idx) => (
              <button
                key={`lib-rec-${track.id}`}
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
      )}
    </div>
  );
};

export default LibraryPage;
