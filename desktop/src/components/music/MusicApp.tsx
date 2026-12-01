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
  clearRecentPlays,
  loadFollowedArtistIds,
  loadLikedTracks,
  loadRecentPlays,
  loadSavedPlaylists,
  loadUiPrefs,
  mergeRecentPlays,
  pickRecommendedTrack,
  recordRecentPlay,
  removeSavedPlaylist,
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

  // Auto-recommend and play a random track from Liked Songs or History when YT IFrame track ends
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

    const nextTrack = pickRecommendedTrack(
      { id: snapshot.metadata?.trackId, videoId: snapshot.metadata?.videoId },
      likedTracks,
      recentPlays,
      MOCK_TRACKS,
    );
    if (nextTrack) {
      void handlePlayTrack(nextTrack);
    }
  }, [activeSourceId, snapshot.status, snapshot.metadata, likedTracks, recentPlays]);

  const handlePlayTrack = async (track: MusicTrackItem, customQueue?: MusicTrackItem[]) => {
    let targetTrack = track;
    setPreviewTrack(track);

    // If track came from history without a videoId, resolve it via YouTube Search so it plays in YT IFrame without Chrome
    if (!targetTrack.videoId && window.lyraAPI?.searchYouTube) {
      try {
        const matches = await window.lyraAPI.searchYouTube(`${track.title} ${track.artist}`);
        if (matches.length > 0 && matches[0].videoId) {
          targetTrack = {
            ...track,
            videoId: matches[0].videoId,
            artworkUrl: track.artworkUrl || matches[0].artworkUrl,
            durationSec: track.durationSec || matches[0].durationSec,
          };
          setPreviewTrack(targetTrack);
          setRecentPlays(recordRecentPlay(targetTrack));
        }
      } catch {
        // Ignore lookup error
      }
    }

    if (targetTrack.videoId) {
      const sourceQueue = customQueue ?? (recentPlays.length > 0 ? recentPlays : MOCK_TRACKS);
      const queueMeta = sourceQueue.filter((t) => Boolean(t.videoId)).map(toPlaybackMeta);
      void loadYouTubeTrack(toPlaybackMeta(targetTrack), queueMeta);
    }
  };

  const handlePlayPlaylist = (playlist: SavedPlaylist, startIndex = 0) => {
    const playable = playlist.tracks.filter((t) => Boolean(t.videoId));
    if (playable.length === 0) return;
    const target = playable[Math.min(startIndex, playable.length - 1)];
    setPreviewTrack(target);
    void loadYouTubeTrack(toPlaybackMeta(target), playable.map(toPlaybackMeta));
  };

  const handleImportPlaylist = async (url: string) => {
    const imported = await importYouTubePlaylist(url);
    setSavedPlaylists(savePlaylist(imported));
  };

  const handleDeletePlaylist = (id: string) => {
    setSavedPlaylists(removeSavedPlaylist(id));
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

  const queueItems = recentPlays.length > 0 ? recentPlays : MOCK_TRACKS;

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
            onSelectPage={setActivePage}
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
                isLiked={isCurrentLiked}
                recentPlays={recentPlays}
                savedPlaylists={savedPlaylists}
                onSelectTrack={handlePlayTrack}
                onPlayPlaylist={handlePlayPlaylist}
                onNavigate={setActivePage}
                onToggleLike={handleToggleLike}
                onTogglePlay={togglePlayPause}
                onPrev={previous}
                onNext={next}
                onSeek={seekTo}
                onVolumeChange={setVolume}
                onToggleMute={toggleMute}
                onToggleQueue={() => setQueueOpen((q) => !q)}
                onOpenFullscreen={() => void window.lyraAPI?.toggleFullscreen(true)}
              />
            )}
            {activePage === 'explore' && <ExplorePage onSelectTrack={handlePlayTrack} />}
            {activePage === 'search' && (
              <SearchPage
                query={searchQuery}
                onQueryChange={setSearchQuery}
                onSelectTrack={handlePlayTrack}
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
                onPlayPlaylist={handlePlayPlaylist}
                onImportPlaylist={handleImportPlaylist}
                onDeletePlaylist={handleDeletePlaylist}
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
              <span>{recentPlays.length > 0 ? 'Recent & Up Next' : 'Up Next (Sample Queue)'}</span>
              <button onClick={() => setQueueOpen(false)} aria-label="Close queue">
                <X size={16} />
              </button>
            </div>
            <div className="ym-queue-list">
              {queueItems.map((t, idx) => (
                <button
                  key={`q-${t.id}-${idx}`}
                  className={`ym-queue-item ${
                    !snapshot.metadata && previewTrack.id === t.id ? 'is-selected' : ''
                  }`}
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
              ))}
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
        onPrev={previous}
        onNext={next}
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
