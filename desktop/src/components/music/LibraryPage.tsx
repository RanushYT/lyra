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
  Plus,
  Pencil,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Search,
  ListPlus,
  ListStart,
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
  onPlayNext?: (track: MusicTrackItem) => void;
  onAddToQueue?: (track: MusicTrackItem) => void;
  onPlayPlaylist: (playlist: SavedPlaylist, startIndex?: number) => void;
  onImportPlaylist: (url: string) => Promise<void>;
  onDeletePlaylist: (id: string) => void;
  onCreatePlaylist: (title: string) => void;
  onRenamePlaylist: (playlistId: string, title: string) => void;
  onReorderPlaylistTrack: (playlistId: string, fromIndex: number, toIndex: number) => void;
  onAddTrackToPlaylist: (playlistId: string, track: MusicTrackItem) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackIndex: number) => void;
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
  onPlayNext,
  onAddToQueue,
  onPlayPlaylist,
  onImportPlaylist,
  onDeletePlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onReorderPlaylistTrack,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onClearRecent,
  onToggleFollowArtist,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>(initialTab);
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);

  // Playlist customization states
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [addPanelPlaylistId, setAddPanelPlaylistId] = useState<string | null>(null);
  const [addSourceTab, setAddSourceTab] = useState<'search' | 'liked' | 'recent'>('search');
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [addSearching, setAddSearching] = useState(false);
  const [addSearchResults, setAddSearchResults] = useState<MusicTrackItem[]>([]);
  const [dragState, setDragState] = useState<{ playlistId: string; fromIndex: number } | null>(
    null,
  );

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

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim()) return;
    onCreatePlaylist(newPlaylistTitle.trim());
    setNewPlaylistTitle('');
  };

  const handleAddSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSearchQuery.trim() || addSearching || !window.lyraAPI?.searchYouTube) return;
    setAddSearching(true);
    try {
      const results = await window.lyraAPI.searchYouTube(addSearchQuery.trim());
      const mapped: MusicTrackItem[] = results
        .filter((r) => Boolean(r.videoId))
        .slice(0, 8)
        .map((r) => ({
          id: `yt-${r.videoId}`,
          videoId: r.videoId,
          title: r.title,
          artist: r.artist,
          album: r.album || 'YouTube Music',
          durationSec: r.durationSec || 0,
          artworkUrl: r.artworkUrl,
          artworkGradient: 'linear-gradient(135deg, #1f2937 0%, #e13c20 100%)',
          accentHex: '#e13c20',
        }));
      setAddSearchResults(mapped);
    } catch {
      setAddSearchResults([]);
    } finally {
      setAddSearching(false);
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
                <div
                  key={`lib-liked-${track.id}-${idx}`}
                  className="ym-track-row ym-track-row--with-actions"
                >
                  <button
                    type="button"
                    className="ym-track-row-playzone"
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
                  <div className="ym-track-queue-actions">
                    {onPlayNext && (
                      <button
                        type="button"
                        className="ym-pl-mini-btn"
                        onClick={() => onPlayNext(track)}
                        title="Play Next"
                        aria-label={`Play ${track.title} next`}
                      >
                        <ListStart size={13} />
                      </button>
                    )}
                    {onAddToQueue && (
                      <button
                        type="button"
                        className="ym-pl-mini-btn"
                        onClick={() => onAddToQueue(track)}
                        title="Add to Queue"
                        aria-label={`Add ${track.title} to queue`}
                      >
                        <ListPlus size={13} />
                      </button>
                    )}
                  </div>
                </div>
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

          {/* Create Custom Playlist */}
          <div className="ym-import-panel">
            <div className="ym-import-header">
              <Plus size={16} className="ym-accent-icon" />
              <div>
                <strong>Create Custom Playlist</strong>
                <span>Build your own playlist, add tracks, and customize playback order</span>
              </div>
            </div>
            <form className="ym-import-form" onSubmit={handleCreateSubmit}>
              <input
                type="text"
                value={newPlaylistTitle}
                onChange={(e) => setNewPlaylistTitle(e.target.value)}
                placeholder="Enter playlist name (e.g. Late Night Coding)..."
                aria-label="New playlist name"
              />
              <button
                type="submit"
                className="ym-btn-primary"
                disabled={!newPlaylistTitle.trim()}
              >
                <Plus size={15} />
                <span>Create Playlist</span>
              </button>
            </form>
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
                  const isEditing = editingPlaylistId === pl.id;
                  const isAdding = addPanelPlaylistId === pl.id;
                  const existingVideoIds = new Set(
                    pl.tracks.map((t) => t.videoId).filter(Boolean),
                  );
                  const quickAddPool =
                    addSourceTab === 'liked'
                      ? likedTracks
                      : addSourceTab === 'recent'
                        ? recentPlays
                        : addSearchResults;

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
                          {isEditing ? (
                            <form
                              className="ym-pl-rename-form"
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (editingTitle.trim()) {
                                  onRenamePlaylist(pl.id, editingTitle.trim());
                                }
                                setEditingPlaylistId(null);
                              }}
                            >
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                autoFocus
                                aria-label="Playlist name"
                              />
                              <button
                                type="submit"
                                className="ym-pl-mini-btn is-confirm"
                                title="Save name"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="ym-pl-mini-btn"
                                onClick={() => setEditingPlaylistId(null)}
                                title="Cancel"
                              >
                                <X size={14} />
                              </button>
                            </form>
                          ) : (
                            <strong>{pl.title}</strong>
                          )}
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
                            onClick={() => {
                              setExpandedPlaylistId(pl.id);
                              setAddPanelPlaylistId(isAdding ? null : pl.id);
                            }}
                          >
                            <Plus size={14} />
                            <span>Add Track</span>
                          </button>
                          <button
                            type="button"
                            className="ym-btn-secondary"
                            onClick={() =>
                              setExpandedPlaylistId(isExpanded ? null : pl.id)
                            }
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            <span>{isExpanded ? 'Hide' : 'Customize'}</span>
                          </button>
                          <button
                            type="button"
                            className="ym-player-icon-btn"
                            onClick={() => {
                              setEditingPlaylistId(pl.id);
                              setEditingTitle(pl.title);
                            }}
                            title="Rename playlist"
                            aria-label={`Rename ${pl.title}`}
                          >
                            <Pencil size={14} />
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
                        <div className="ym-pl-expanded">
                          {isAdding && (
                            <div className="ym-pl-add-panel">
                              <div className="ym-pl-add-tabs">
                                <button
                                  type="button"
                                  className={`ym-pl-add-tab ${addSourceTab === 'search' ? 'is-active' : ''}`}
                                  onClick={() => setAddSourceTab('search')}
                                >
                                  Search YouTube
                                </button>
                                <button
                                  type="button"
                                  className={`ym-pl-add-tab ${addSourceTab === 'liked' ? 'is-active' : ''}`}
                                  onClick={() => setAddSourceTab('liked')}
                                >
                                  Liked Songs ({likedTracks.length})
                                </button>
                                <button
                                  type="button"
                                  className={`ym-pl-add-tab ${addSourceTab === 'recent' ? 'is-active' : ''}`}
                                  onClick={() => setAddSourceTab('recent')}
                                >
                                  Recently Played ({recentPlays.length})
                                </button>
                              </div>

                              {addSourceTab === 'search' && (
                                <form className="ym-pl-add-search" onSubmit={handleAddSearchSubmit}>
                                  <Search size={14} />
                                  <input
                                    type="text"
                                    value={addSearchQuery}
                                    onChange={(e) => setAddSearchQuery(e.target.value)}
                                    placeholder="Search song or artist to add..."
                                  />
                                  <button
                                    type="submit"
                                    className="ym-btn-primary"
                                    disabled={addSearching || !addSearchQuery.trim()}
                                  >
                                    {addSearching ? 'Searching...' : 'Search'}
                                  </button>
                                </form>
                              )}

                              {quickAddPool.length > 0 ? (
                                <div className="ym-pl-add-list">
                                  {quickAddPool.slice(0, 12).map((cand, cIdx) => {
                                    const alreadyAdded = Boolean(
                                      cand.videoId && existingVideoIds.has(cand.videoId),
                                    );
                                    return (
                                      <div
                                        key={`add-${cand.id}-${cIdx}`}
                                        className="ym-pl-add-item"
                                      >
                                        <div className="ym-pl-add-item-info">
                                          <strong>{cand.title}</strong>
                                          <span>{cand.artist}</span>
                                        </div>
                                        <button
                                          type="button"
                                          className={`ym-pl-add-action ${alreadyAdded ? 'is-added' : ''}`}
                                          disabled={alreadyAdded}
                                          onClick={() => onAddTrackToPlaylist(pl.id, cand)}
                                        >
                                          {alreadyAdded ? (
                                            <>
                                              <Check size={13} />
                                              <span>Added</span>
                                            </>
                                          ) : (
                                            <>
                                              <Plus size={13} />
                                              <span>Add</span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="ym-pl-add-empty">
                                  {addSourceTab === 'search'
                                    ? 'Search YouTube above to add tracks to this playlist.'
                                    : 'No tracks available in this list yet.'}
                                </div>
                              )}
                            </div>
                          )}

                          {pl.tracks.length === 0 ? (
                            <div className="ym-pl-add-empty" style={{ marginTop: 10 }}>
                              This playlist has no tracks yet. Click &ldquo;Add Track&rdquo; above to add songs.
                            </div>
                          ) : (
                            <div className="ym-track-grid" style={{ marginTop: 10 }}>
                              {pl.tracks.map((track, idx) => (
                                <div
                                  key={`${pl.id}-${track.id}-${idx}`}
                                  className="ym-track-row ym-track-row--customizable"
                                  draggable
                                  onDragStart={() =>
                                    setDragState({ playlistId: pl.id, fromIndex: idx })
                                  }
                                  onDragOver={(e) => {
                                    if (dragState?.playlistId === pl.id) {
                                      e.preventDefault();
                                    }
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    if (
                                      dragState &&
                                      dragState.playlistId === pl.id &&
                                      dragState.fromIndex !== idx
                                    ) {
                                      onReorderPlaylistTrack(pl.id, dragState.fromIndex, idx);
                                    }
                                    setDragState(null);
                                  }}
                                  onDragEnd={() => setDragState(null)}
                                >
                                  <span
                                    className="ym-pl-drag-handle"
                                    title="Drag to reorder"
                                  >
                                    <GripVertical size={14} />
                                  </span>
                                  <span className="ym-track-index">{idx + 1}</span>
                                  <button
                                    type="button"
                                    className="ym-track-row-playzone"
                                    onClick={() => onPlayPlaylist(pl, idx)}
                                  >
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
                                    <span className="ym-track-dur">
                                      {formatDur(track.durationSec)}
                                    </span>
                                  </button>

                                  <div className="ym-pl-track-controls">
                                    {onPlayNext && (
                                      <button
                                        type="button"
                                        className="ym-pl-mini-btn"
                                        onClick={() => onPlayNext(track)}
                                        title="Play Next"
                                        aria-label={`Play ${track.title} next`}
                                      >
                                        <ListStart size={13} />
                                      </button>
                                    )}
                                    {onAddToQueue && (
                                      <button
                                        type="button"
                                        className="ym-pl-mini-btn"
                                        onClick={() => onAddToQueue(track)}
                                        title="Add to Queue"
                                        aria-label={`Add ${track.title} to queue`}
                                      >
                                        <ListPlus size={13} />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="ym-pl-mini-btn"
                                      disabled={idx === 0}
                                      onClick={() =>
                                        onReorderPlaylistTrack(pl.id, idx, idx - 1)
                                      }
                                      title="Move up"
                                      aria-label={`Move ${track.title} up`}
                                    >
                                      <ArrowUp size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="ym-pl-mini-btn"
                                      disabled={idx === pl.tracks.length - 1}
                                      onClick={() =>
                                        onReorderPlaylistTrack(pl.id, idx, idx + 1)
                                      }
                                      title="Move down"
                                      aria-label={`Move ${track.title} down`}
                                    >
                                      <ArrowDown size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="ym-pl-mini-btn is-danger"
                                      onClick={() => onRemoveTrackFromPlaylist(pl.id, idx)}
                                      title="Remove from playlist"
                                      aria-label={`Remove ${track.title}`}
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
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
                <div
                  key={`lib-rec-${track.id}-${idx}`}
                  className="ym-track-row ym-track-row--with-actions"
                >
                  <button
                    type="button"
                    className="ym-track-row-playzone"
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
                  <div className="ym-track-queue-actions">
                    {onPlayNext && (
                      <button
                        type="button"
                        className="ym-pl-mini-btn"
                        onClick={() => onPlayNext(track)}
                        title="Play Next"
                        aria-label={`Play ${track.title} next`}
                      >
                        <ListStart size={13} />
                      </button>
                    )}
                    {onAddToQueue && (
                      <button
                        type="button"
                        className="ym-pl-mini-btn"
                        onClick={() => onAddToQueue(track)}
                        title="Add to Queue"
                        aria-label={`Add ${track.title} to queue`}
                      >
                        <ListPlus size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default LibraryPage;
