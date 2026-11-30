import React, { useEffect, useState } from 'react';
import {
  Heart,
  Disc,
  User,
  ListMusic,
  History,
  Link2,
  Play,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Music2,
} from 'lucide-react';
import MusicCard from './MusicCard';
import ArtistCard from './ArtistCard';
import {
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_PLAYLISTS,
} from '../../data/mockCatalog';
import type { LibraryTab, MusicTrackItem, SavedPlaylist } from '../../types/music';

interface LibraryPageProps {
  initialTab?: LibraryTab;
  likedTracks: MusicTrackItem[];
  recentPlays: MusicTrackItem[];
  savedPlaylists: SavedPlaylist[];
  followedArtistIds: string[];
  onSelectTrack: (track: MusicTrackItem, queue?: MusicTrackItem[]) => void;
  onPlayPlaylist: (playlist: SavedPlaylist, startIndex?: number) => void;
  onImportPlaylist: (url: string) => Promise<void>;
  onDeletePlaylist: (id: string) => void;
  onClearRecent: () => void;
  onToggleFollowArtist: (artistId: string) => void;
}

const TABS: Array<{ id: LibraryTab; label: string; icon: React.ReactNode }> = [
  { id: 'liked', label: 'Liked Songs', icon: <Heart size={15} /> },
  { id: 'albums', label: 'Albums', icon: <Disc size={15} /> },
  { id: 'artists', label: 'Artists', icon: <User size={15} /> },
  { id: 'playlists', label: 'Playlists', icon: <ListMusic size={15} /> },
  { id: 'recent', label: 'Recently Played', icon: <History size={15} /> },
];

function formatDur(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
}

const LibraryPage: React.FC<LibraryPageProps> = ({
  initialTab = 'liked',
  likedTracks,
  recentPlays,
  savedPlaylists,
  followedArtistIds,
  onSelectTrack,
  onPlayPlaylist,
  onImportPlaylist,
  onDeletePlaylist,
  onClearRecent,
  onToggleFollowArtist,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>(initialTab);
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlistUrl.trim() || importing) return;
    setImporting(true);
    setImportError(null);
    try {
      await onImportPlaylist(playlistUrl.trim());
      setPlaylistUrl('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import YouTube playlist.');
    } finally {
      setImporting(false);
    }
  };

  const followedSet = new Set(followedArtistIds);

  return (
    <div className="ym-page">
      <div className="ym-page-header">
        <div>
          <h1>Your Library</h1>
          <p className="ym-page-sub">
            Saved locally on this device — imported YouTube playlists, liked songs, and recent plays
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
          {likedTracks.length === 0 ? (
            <div className="ym-empty-state">
              <Heart size={28} />
              <strong>No liked songs yet</strong>
              <span>Click the heart icon on any playing track to save it here.</span>
            </div>
          ) : (
            <div className="ym-track-grid">
              {likedTracks.map((track, idx) => (
                <button
                  key={`lib-liked-${track.id}-${idx}`}
                  className="ym-track-row"
                  onClick={() => onSelectTrack(track, likedTracks)}
                >
                  <span className="ym-track-index">{idx + 1}</span>
                  <div
                    className="ym-track-thumb"
                    style={
                      track.artworkUrl
                        ? {
                            backgroundImage: `url(${track.artworkUrl})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                          }
                        : { background: track.artworkGradient }
                    }
                  >
                    {!track.artworkUrl && <Music2 size={15} />}
                  </div>
                  <div className="ym-track-info">
                    <strong>{track.title}</strong>
                    <span>{track.artist}</span>
                  </div>
                  <span className="ym-track-album">{track.album}</span>
                  <span className="ym-track-dur">{formatDur(track.durationSec)}</span>
                </button>
              ))}
            </div>
          )}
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
            <ArtistCard
              key={`lib-art-${artist.id}`}
              artist={artist}
              following={followedSet.has(artist.id)}
              onToggleFollow={onToggleFollowArtist}
            />
          ))}
        </section>
      )}

      {activeTab === 'playlists' && (
        <div className="ym-section">
          {/* Import YouTube Playlist by Link */}
          <div className="ym-import-panel">
            <div className="ym-import-header">
              <Link2 size={16} className="ym-accent-icon" />
              <div>
                <strong>Import YouTube Playlist</strong>
                <span>Paste any public or unlisted YouTube / YouTube Music playlist link</span>
              </div>
            </div>
            <form className="ym-import-form" onSubmit={handleImportSubmit}>
              <input
                type="url"
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=PL... or https://music.youtube.com/playlist?list=..."
                aria-label="YouTube playlist link"
              />
              <button
                type="submit"
                className="ym-btn-primary"
                disabled={importing || !playlistUrl.trim()}
              >
                {importing ? <Loader2 size={15} className="lyra-spin" /> : <Link2 size={15} />}
                <span>{importing ? 'Importing...' : 'Import Playlist'}</span>
              </button>
            </form>
            {importError && <div className="ym-search-error">{importError}</div>}
          </div>

          {/* Saved / Imported Playlists */}
          {savedPlaylists.length > 0 && (
            <section className="ym-section">
              <div className="ym-section-header">
                <h2>Saved &amp; Imported Playlists ({savedPlaylists.length})</h2>
              </div>
              <div className="ym-saved-playlists">
                {savedPlaylists.map((pl) => {
                  const isExpanded = expandedPlaylistId === pl.id;
                  return (
                    <div key={pl.id} className="ym-saved-playlist-card">
                      <div className="ym-saved-playlist-row">
                        <div
                          className="ym-saved-playlist-art"
                          style={
                            pl.artworkUrl
                              ? {
                                  backgroundImage: `url(${pl.artworkUrl})`,
                                  backgroundSize: 'cover',
                                  backgroundPosition: 'center',
                                }
                              : { background: pl.artworkGradient }
                          }
                        >
                          {!pl.artworkUrl && <ListMusic size={22} color="#fff" />}
                        </div>
                        <div className="ym-saved-playlist-meta">
                          <strong>{pl.title}</strong>
                          <span>
                            {pl.subtitle} · {pl.tracks.length} tracks
                          </span>
                        </div>
                        <div className="ym-saved-playlist-actions">
                          <button
                            type="button"
                            className="ym-btn-primary"
                            onClick={() => onPlayPlaylist(pl, 0)}
                            disabled={pl.tracks.length === 0}
                          >
                            <Play size={14} fill="currentColor" />
                            <span>Play</span>
                          </button>
                          <button
                            type="button"
                            className="ym-btn-secondary"
                            onClick={() =>
                              setExpandedPlaylistId(isExpanded ? null : pl.id)
                            }
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            <span>{isExpanded ? 'Hide' : 'Tracks'}</span>
                          </button>
                          <button
                            type="button"
                            className="ym-player-icon-btn"
                            onClick={() => onDeletePlaylist(pl.id)}
                            title="Remove playlist"
                            aria-label={`Remove ${pl.title}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="ym-track-grid" style={{ marginTop: 10 }}>
                          {pl.tracks.map((track, idx) => (
                            <button
                              key={`${pl.id}-${track.id}-${idx}`}
                              className="ym-track-row"
                              onClick={() => onPlayPlaylist(pl, idx)}
                            >
                              <span className="ym-track-index">{idx + 1}</span>
                              <div
                                className="ym-track-thumb"
                                style={
                                  track.artworkUrl
                                    ? {
                                        backgroundImage: `url(${track.artworkUrl})`,
                                        backgroundSize: 'cover',
                                        backgroundPosition: 'center',
                                      }
                                    : { background: track.artworkGradient }
                                }
                              >
                                {!track.artworkUrl && <Music2 size={15} />}
                              </div>
                              <div className="ym-track-info">
                                <strong>{track.title}</strong>
                                <span>{track.artist}</span>
                              </div>
                              <span className="ym-track-album">{track.album}</span>
                              <span className="ym-track-dur">{formatDur(track.durationSec)}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Sample Collections */}
          <section className="ym-section">
            <div className="ym-section-header">
              <h2>Curated Collections</h2>
            </div>
            <div className="ym-card-grid">
              {MOCK_PLAYLISTS.map((pl) => (
                <MusicCard
                  key={`lib-pl-${pl.id}`}
                  title={pl.title}
                  subtitle={`${pl.subtitle} · ${pl.trackCount} tracks`}
                  artworkGradient={pl.artworkGradient}
                  badge="CURATED"
                />
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'recent' && (
        <section className="ym-section">
          <div className="ym-section-header">
            <h2>Recently Played ({recentPlays.length})</h2>
            {recentPlays.length > 0 && (
              <button type="button" className="ym-link-btn" onClick={onClearRecent}>
                Clear History
              </button>
            )}
          </div>

          {recentPlays.length === 0 ? (
            <div className="ym-empty-state">
              <History size={28} />
              <strong>No recent plays yet</strong>
              <span>Songs you play from Search, Home, Playlists, or Chrome Extension appear here automatically.</span>
            </div>
          ) : (
            <div className="ym-track-grid">
              {recentPlays.map((track, idx) => (
                <button
                  key={`lib-rec-${track.id}-${idx}`}
                  className="ym-track-row"
                  onClick={() => onSelectTrack(track, recentPlays)}
                >
                  <span className="ym-track-index">{idx + 1}</span>
                  <div
                    className="ym-track-thumb"
                    style={
                      track.artworkUrl
                        ? {
                            backgroundImage: `url(${track.artworkUrl})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                          }
                        : { background: track.artworkGradient }
                    }
                  >
                    {!track.artworkUrl && <Music2 size={15} />}
                  </div>
                  <div className="ym-track-info">
                    <strong>{track.title}</strong>
                    <span>{track.artist}</span>
                  </div>
                  <span className="ym-track-album">{track.album}</span>
                  <span className="ym-track-dur">{formatDur(track.durationSec)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default LibraryPage;
