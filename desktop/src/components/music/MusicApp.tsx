import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Music2 } from 'lucide-react';
import Sidebar from './Sidebar';
import TopNavigation from './TopNavigation';
import HomePage from './HomePage';
import ExplorePage from './ExplorePage';
import SearchPage from './SearchPage';
import LibraryPage from './LibraryPage';
import NowPlayingBar from './NowPlayingBar';
import SettingsWindow from '../SettingsWindow';
import AtmosphereBackdrop from '../AtmosphereBackdrop';
import { MOCK_TRACKS } from '../../data/mockCatalog';
import { usePlaybackManager } from '../../hooks/usePlaybackManager';
import { useSettings } from '../../hooks/useSettings';
import { importYouTubePlaylist } from '../../services/youtube/youtubeSearchService';
import {
  addTrackToPlaylist,
  clearRecentPlays,
  createCustomPlaylist,
  loadFollowedArtistIds,
  loadLikedTracks,
  loadRecentPlays,
  loadSavedPlaylists,
  loadUiPrefs,
  mergeRecentPlays,
  pickRecommendedTrack,
  recordRecentPlay,
  removeSavedPlaylist,
  removeTrackFromPlaylist,
  renamePlaylist,
  reorderPlaylistTrack,
  savePlaylist,
  saveUiPrefs,
  toggleFollowedArtistId,
  toggleLikedTrack,
} from '../../services/storage/musicLibraryStorage';
import type {
  LibraryTab,
  MusicPageId,
  MusicTrackItem,
  SavedPlaylist,
} from '../../types/music';
import type { PlaybackMetadata } from '../../services/playback/PlaybackSource';

function toPlaybackMeta(track: MusicTrackItem): PlaybackMetadata {
  return {
    trackId: track.id,
    videoId: track.videoId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.artworkUrl,
    duration: track.durationSec,
    source: 'youtube_iframe',
  };
}

function fromPlaybackMeta(meta: PlaybackMetadata, duration: number): MusicTrackItem {
  return {
    id: meta.trackId,
    videoId: meta.videoId,
    title: meta.title,
    artist: meta.artist,
    album: meta.album || 'YouTube Music',
    durationSec: duration > 0 ? duration : meta.duration,
    artworkUrl: meta.artwork,
    artworkGradient: 'linear-gradient(135deg, #1f2937 0%, #e13c20 100%)',
    accentHex: '#e13c20',
  };
}

const MusicApp: React.FC = () => {
  const {
    snapshot,
    activeSourceId,
    errorBanner,
    setActiveSource,
    togglePlayPause,
    next,
    previous,
    seekTo,
    setVolume,
    toggleMute,
    loadYouTubeTrack,
    dismissError,
  } = usePlaybackManager();

  const { settings, updateSettings } = useSettings();

  const initialUi = useMemo(() => loadUiPrefs(), []);
  const [activePage, setActivePage] = useState<MusicPageId>(initialUi.activePage);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(initialUi.sidebarCollapsed);
  const [searchQuery, setSearchQuery] = useState('');
  const [recentPlays, setRecentPlays] = useState<MusicTrackItem[]>(() => loadRecentPlays());
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylist[]>(() =>
    loadSavedPlaylists(),
  );
  const [likedTracks, setLikedTracks] = useState<MusicTrackItem[]>(() => loadLikedTracks());
  const [followedArtistIds, setFollowedArtistIds] = useState<string[]>(() =>
    loadFollowedArtistIds(),
  );
  const [previewTrack, setPreviewTrack] = useState<MusicTrackItem>(
    () => loadRecentPlays()[0] ?? MOCK_TRACKS[0],
  );
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [playbackQueue, setPlaybackQueue] = useState<MusicTrackItem[]>([]);
  const [queueOpen, setQueueOpen] = useState(false);

  const lastRecordedKeyRef = useRef<string | null>(null);
  const lastEndedTrackRef = useRef<string | null>(null);

  useEffect(() => {
    saveUiPrefs({ activePage, sidebarCollapsed });
  }, [activePage, sidebarCollapsed]);

  // Sync play history recorded in main process (e.g. Chrome extension plays while player was closed)
  useEffect(() => {
    void window.lyraAPI?.getPlayHistory().then((items) => {
      if (!items || items.length === 0) return;
      const mapped: MusicTrackItem[] = items.map((i) => ({
        id: i.id,
        videoId: i.videoId,
        title: i.title,
        artist: i.artist,
        album: i.album || 'YouTube Music',
        durationSec: i.durationSec,
        artworkUrl: i.artworkUrl,
        artworkGradient: 'linear-gradient(135deg, #1f2937 0%, #e13c20 100%)',
        accentHex: '#e13c20',
      }));
      setRecentPlays(mergeRecentPlays(mapped));
    });
  }, []);

  // Automatically save any playing track into persistent recentPlays
  useEffect(() => {
    if (snapshot.status !== 'playing' || !snapshot.metadata) return;
    const meta = snapshot.metadata;
    const key = meta.videoId
      ? `vid:${meta.videoId}`
      : `meta:${meta.title.toLowerCase()}::${meta.artist.toLowerCase()}`;
    if (lastRecordedKeyRef.current === key) return;
    lastRecordedKeyRef.current = key;
    const item = fromPlaybackMeta(meta, snapshot.duration);
    setRecentPlays(recordRecentPlay(item));
  }, [snapshot.status, snapshot.metadata, snapshot.duration]);

  const isSameTrack = (
    a: { id?: string; videoId?: string },
    b: { trackId?: string; id?: string; videoId?: string },
  ): boolean => {
    if (a.videoId && b.videoId && a.videoId === b.videoId) return true;
    const bId = b.trackId ?? b.id;
    return Boolean(a.id && bId && a.id === bId);
  };

  const resolveTrackVideoId = async (track: MusicTrackItem): Promise<MusicTrackItem> => {
    if (track.videoId || !window.lyraAPI?.searchYouTube) return track;
    try {
      const matches = await window.lyraAPI.searchYouTube(`${track.title} ${track.artist}`);
      if (matches.length > 0 && matches[0].videoId) {
        return {
          ...track,
          videoId: matches[0].videoId,
          artworkUrl: track.artworkUrl || matches[0].artworkUrl,
          durationSec: track.durationSec || matches[0].durationSec,
        };
      }
    } catch {
      // Ignore lookup error
    }
    return track;
  };

  const playFromResolvedQueue = (target: MusicTrackItem, queueList: MusicTrackItem[]) => {
    if (!target.videoId) return;
    setPreviewTrack(target);
    const playable = queueList.filter((t) => Boolean(t.videoId));
    void loadYouTubeTrack(toPlaybackMeta(target), playable.map(toPlaybackMeta));
  };

  // Auto-advance next song in playbackQueue / active playlist, or recommend from Liked Songs / History
  useEffect(() => {
    if (activeSourceId !== 'youtube_iframe' || snapshot.status !== 'ended') {
      if (snapshot.status === 'playing' || snapshot.status === 'loading') {
        lastEndedTrackRef.current = null;
      }
      return;
    }

    const endedKey = snapshot.metadata?.videoId || snapshot.metadata?.trackId || 'ended';
    if (lastEndedTrackRef.current === endedKey) return;
    lastEndedTrackRef.current = endedKey;

    if (playbackQueue.length > 0) {
      const currentIdx = playbackQueue.findIndex((t) =>
        isSameTrack(t, { trackId: snapshot.metadata?.trackId, videoId: snapshot.metadata?.videoId }),
      );
      if (currentIdx >= 0 && currentIdx + 1 < playbackQueue.length) {
        const nextQueued = playbackQueue[currentIdx + 1];
        if (nextQueued?.videoId) {
          playFromResolvedQueue(nextQueued, playbackQueue);
          return;
        }
      } else if (currentIdx === -1 && playbackQueue[0]?.videoId) {
        playFromResolvedQueue(playbackQueue[0], playbackQueue);
        return;
      } else if (activePlaylistId && playbackQueue.length > 1 && playbackQueue[0]?.videoId) {
        playFromResolvedQueue(playbackQueue[0], playbackQueue);
        return;
      }
    }

    const nextTrack = pickRecommendedTrack(
      { id: snapshot.metadata?.trackId, videoId: snapshot.metadata?.videoId },
      likedTracks,
      recentPlays,
      MOCK_TRACKS,
    );
    if (nextTrack) {
      void handlePlayTrack(nextTrack);
    }
  }, [
    activeSourceId,
    snapshot.status,
    snapshot.metadata,
    playbackQueue,
    activePlaylistId,
    likedTracks,
    recentPlays,
  ]);

  const handlePlayTrack = async (track: MusicTrackItem, customQueue?: MusicTrackItem[]) => {
    setActivePlaylistId(null);
    setPreviewTrack(track);

    const targetTrack = await resolveTrackVideoId(track);
    if (targetTrack.videoId && !track.videoId) {
      setPreviewTrack(targetTrack);
      setRecentPlays(recordRecentPlay(targetTrack));
    }

    if (targetTrack.videoId) {
      const baseQueue = customQueue ?? (recentPlays.length > 0 ? recentPlays : MOCK_TRACKS);
      const nextQueue = baseQueue.some((t) => isSameTrack(t, targetTrack))
        ? baseQueue.map((t) => (isSameTrack(t, targetTrack) ? targetTrack : t))
        : [targetTrack, ...baseQueue];
      setPlaybackQueue(nextQueue);
      playFromResolvedQueue(targetTrack, nextQueue);
    }
  };

  const handlePlayNext = async (track: MusicTrackItem) => {
    const resolved = await resolveTrackVideoId(track);
    if (!resolved.videoId) return;

    if (!snapshot.metadata) {
      await handlePlayTrack(resolved);
      return;
    }

    const currentItem = fromPlaybackMeta(snapshot.metadata, snapshot.duration);
    setPlaybackQueue((prev) => {
      const base = prev.length > 0 ? prev : [currentItem];
      const currentIdx = base.findIndex((t) => isSameTrack(t, currentItem));
      const insertAt = currentIdx >= 0 ? currentIdx + 1 : 1;
      const cleaned = base.filter(
        (t, idx) => idx <= currentIdx || !isSameTrack(t, resolved),
      );
      const nextQueue = [
        ...cleaned.slice(0, insertAt),
        resolved,
        ...cleaned.slice(insertAt),
      ];
      return nextQueue;
    });
  };

  const handleAddToQueue = async (track: MusicTrackItem) => {
    const resolved = await resolveTrackVideoId(track);
    if (!resolved.videoId) return;

    setPlaybackQueue((prev) => {
      const base =
        prev.length > 0
          ? prev
          : snapshot.metadata
            ? [fromPlaybackMeta(snapshot.metadata, snapshot.duration)]
            : [];
      if (base.some((t) => isSameTrack(t, resolved))) {
        return base;
      }
      return [...base, resolved];
    });
  };

  const handleRemoveFromQueue = (index: number) => {
    setPlaybackQueue((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQueueNext = () => {
    if (activeSourceId === 'youtube_iframe' && playbackQueue.length > 0 && snapshot.metadata) {
      const currentIdx = playbackQueue.findIndex((t) =>
        isSameTrack(t, { trackId: snapshot.metadata?.trackId, videoId: snapshot.metadata?.videoId }),
      );
      const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % playbackQueue.length : 0;
      const nextTrack = playbackQueue[nextIdx];
      if (nextTrack?.videoId) {
        playFromResolvedQueue(nextTrack, playbackQueue);
        return;
      }
    }
    next();
  };

  const handleQueuePrev = () => {
    if (activeSourceId === 'youtube_iframe' && playbackQueue.length > 0 && snapshot.metadata) {
      const currentIdx = playbackQueue.findIndex((t) =>
        isSameTrack(t, { trackId: snapshot.metadata?.trackId, videoId: snapshot.metadata?.videoId }),
      );
      const prevIdx =
        currentIdx >= 0
          ? (currentIdx - 1 + playbackQueue.length) % playbackQueue.length
          : 0;
      const prevTrack = playbackQueue[prevIdx];
      if (prevTrack?.videoId) {
        playFromResolvedQueue(prevTrack, playbackQueue);
        return;
      }
    }
    previous();
  };

  const handlePlayPlaylist = (playlist: SavedPlaylist, startIndex = 0) => {
    const playable = playlist.tracks.filter((t) => Boolean(t.videoId));
    if (playable.length === 0) return;

    const requested = playlist.tracks[startIndex];
    const target =
      (requested && requested.videoId
        ? playable.find((t) => t.id === requested.id || t.videoId === requested.videoId)
        : undefined) ?? playable[Math.min(startIndex, playable.length - 1)];

    setActivePlaylistId(playlist.id);
    setPlaybackQueue(playable);
    playFromResolvedQueue(target, playable);
  };

  const handleImportPlaylist = async (url: string) => {
    const imported = await importYouTubePlaylist(url);
    setSavedPlaylists(savePlaylist(imported));
  };

  const handleDeletePlaylist = (id: string) => {
    if (activePlaylistId === id) setActivePlaylistId(null);
    setSavedPlaylists(removeSavedPlaylist(id));
  };

  const handleCreatePlaylist = (title: string) => {
    setSavedPlaylists(createCustomPlaylist(title));
  };

  const handleRenamePlaylist = (playlistId: string, title: string) => {
    setSavedPlaylists(renamePlaylist(playlistId, title));
  };

  const handleReorderPlaylistTrack = (
    playlistId: string,
    fromIndex: number,
    toIndex: number,
  ) => {
    setSavedPlaylists(reorderPlaylistTrack(playlistId, fromIndex, toIndex));
  };

  const handleAddTrackToPlaylist = (playlistId: string, track: MusicTrackItem) => {
    setSavedPlaylists(addTrackToPlaylist(playlistId, track));
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackIndex: number) => {
    setSavedPlaylists(removeTrackFromPlaylist(playlistId, trackIndex));
  };

  const handleClearRecent = () => {
    setRecentPlays(clearRecentPlays());
    void window.lyraAPI?.clearPlayHistory();
  };

  const handleToggleFollowArtist = (artistId: string) => {
    setFollowedArtistIds(toggleFollowedArtistId(artistId));
  };

  const handleToggleLike = () => {
    const targetTrack = snapshot.metadata
      ? fromPlaybackMeta(snapshot.metadata, snapshot.duration)
      : previewTrack;
    setLikedTracks(toggleLikedTrack(targetTrack));
  };

  const isCurrentLiked = useMemo(() => {
    const meta = snapshot.metadata;
    if (meta) {
      return likedTracks.some((t) =>
        meta.videoId
          ? t.videoId === meta.videoId
          : t.title.toLowerCase() === meta.title.toLowerCase() &&
            t.artist.toLowerCase() === meta.artist.toLowerCase(),
      );
    }
    return likedTracks.some((t) => t.id === previewTrack.id);
  }, [likedTracks, snapshot.metadata, previewTrack.id]);

  const libraryInitialTab: LibraryTab =
    activePage === 'playlists'
      ? 'playlists'
      : activePage === 'recent'
        ? 'recent'
        : 'liked';

  const queueItems =
    playbackQueue.length > 0
      ? playbackQueue
      : recentPlays.length > 0
        ? recentPlays
        : MOCK_TRACKS;

  return (
    <div className="ym-app-shell">
      <div className="ym-main-row">
        <Sidebar
          activePage={activePage}
          collapsed={sidebarCollapsed}
          onSelectPage={setActivePage}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onOpenSettings={() => setActivePage('settings')}
        />

        <div className="ym-workspace">
          <AtmosphereBackdrop
            enabled={settings.dynamicAtmosphereEnabled}
            intensity={settings.dynamicAtmosphereIntensity}
            smoothTransition={settings.dynamicAtmosphereSmoothTransition}
            artworkFallback={settings.dynamicAtmosphereArtworkFallback}
            variant="music"
          />
          <TopNavigation
            activePage={activePage}
            searchQuery={searchQuery}
            activeSourceId={activeSourceId}
            sourceConnected={snapshot.connected}
            overlayVisible={settings.visible}
            onSelectSource={setActiveSource}
            onSearchFocus={() => setActivePage('search')}
            onSearchChange={setSearchQuery}
            onToggleOverlay={() => updateSettings({ visible: !settings.visible })}
            onOpenFullscreen={() => void window.lyraAPI?.toggleFullscreen(true)}
            onOpenSettings={() => setActivePage('settings')}
          />

          <main className="ym-scroll-area">
            {activePage === 'home' && (
              <HomePage
                activeSourceId={activeSourceId}
                snapshot={snapshot}
                previewTrack={previewTrack}
                lyricsOffsetMs={settings.lyricsOffsetMs}
                recentPlays={recentPlays}
                savedPlaylists={savedPlaylists}
                onSelectTrack={handlePlayTrack}
                onPlayPlaylist={handlePlayPlaylist}
                onNavigate={setActivePage}
                onTogglePlay={togglePlayPause}
                onOpenFullscreen={() => void window.lyraAPI?.toggleFullscreen(true)}
              />
            )}
            {activePage === 'explore' && <ExplorePage onSelectTrack={handlePlayTrack} />}
            {activePage === 'search' && (
              <SearchPage
                query={searchQuery}
                onQueryChange={setSearchQuery}
                onSelectTrack={handlePlayTrack}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onOpenSettings={() => setActivePage('settings')}
              />
            )}
            {(activePage === 'library' ||
              activePage === 'playlists' ||
              activePage === 'recent') && (
              <LibraryPage
                initialTab={libraryInitialTab}
                likedTracks={likedTracks}
                recentPlays={recentPlays}
                savedPlaylists={savedPlaylists}
                followedArtistIds={followedArtistIds}
                onSelectTrack={handlePlayTrack}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onPlayPlaylist={handlePlayPlaylist}
                onImportPlaylist={handleImportPlaylist}
                onDeletePlaylist={handleDeletePlaylist}
                onCreatePlaylist={handleCreatePlaylist}
                onRenamePlaylist={handleRenamePlaylist}
                onReorderPlaylistTrack={handleReorderPlaylistTrack}
                onAddTrackToPlaylist={handleAddTrackToPlaylist}
                onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                onClearRecent={handleClearRecent}
                onToggleFollowArtist={handleToggleFollowArtist}
              />
            )}
            {activePage === 'settings' && <SettingsWindow embedded />}
          </main>
        </div>

        {queueOpen && (
          <aside className="ym-queue-drawer" aria-label="Up Next Queue">
            <div className="ym-queue-header">
              <span>
                {playbackQueue.length > 0
                  ? `Up Next Queue (${playbackQueue.length})`
                  : recentPlays.length > 0
                    ? 'Recent & Up Next'
                    : 'Up Next (Sample Queue)'}
              </span>
              <button onClick={() => setQueueOpen(false)} aria-label="Close queue">
                <X size={16} />
              </button>
            </div>
            <div className="ym-queue-list">
              {queueItems.map((t, idx) => {
                const isActiveQueueItem = snapshot.metadata
                  ? isSameTrack(t, {
                      trackId: snapshot.metadata.trackId,
                      videoId: snapshot.metadata.videoId,
                    })
                  : previewTrack.id === t.id;
                return (
                  <div
                    key={`q-${t.id}-${idx}`}
                    className={`ym-queue-item ym-queue-item--row ${
                      isActiveQueueItem ? 'is-selected' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="ym-queue-item-main"
                      onClick={() => handlePlayTrack(t, queueItems)}
                    >
                      <div
                        className="ym-queue-art"
                        style={
                          t.artworkUrl
                            ? {
                                backgroundImage: `url(${t.artworkUrl})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                            : { background: t.artworkGradient }
                        }
                      >
                        {!t.artworkUrl && <Music2 size={14} />}
                      </div>
                      <div className="ym-queue-meta">
                        <strong>{t.title}</strong>
                        <span>{t.artist}</span>
                      </div>
                    </button>
                    {playbackQueue.length > 0 && !isActiveQueueItem && (
                      <button
                        type="button"
                        className="ym-pl-mini-btn"
                        onClick={() => handleRemoveFromQueue(idx)}
                        title="Remove from queue"
                        aria-label={`Remove ${t.title} from queue`}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      <NowPlayingBar
        snapshot={snapshot}
        previewTrack={previewTrack}
        isLiked={isCurrentLiked}
        overlayVisible={settings.visible}
        queueOpen={queueOpen}
        errorBanner={errorBanner}
        onDismissError={dismissError}
        onToggleLike={handleToggleLike}
        onTogglePlay={togglePlayPause}
        onPrev={handleQueuePrev}
        onNext={handleQueueNext}
        onSeek={seekTo}
        onVolumeChange={setVolume}
        onToggleMute={toggleMute}
        onToggleQueue={() => setQueueOpen((q) => !q)}
        onOpenFullscreen={() => void window.lyraAPI?.toggleFullscreen(true)}
      />
    </div>
  );
};

export default MusicApp;
