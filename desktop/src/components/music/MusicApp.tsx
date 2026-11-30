import React, { useState } from 'react';
import { X, Music2 } from 'lucide-react';
import Sidebar from './Sidebar';
import TopNavigation from './TopNavigation';
import HomePage from './HomePage';
import ExplorePage from './ExplorePage';
import SearchPage from './SearchPage';
import LibraryPage from './LibraryPage';
import NowPlayingBar from './NowPlayingBar';
import { MOCK_TRACKS } from '../../data/mockCatalog';
import { usePlaybackManager } from '../../hooks/usePlaybackManager';
import { useSettings } from '../../hooks/useSettings';
import type { LibraryTab, MusicPageId, MusicTrackItem } from '../../types/music';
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

  const { settings, updateSettings, openSettings } = useSettings();

  const [activePage, setActivePage] = useState<MusicPageId>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewTrack, setPreviewTrack] = useState<MusicTrackItem>(MOCK_TRACKS[0]);
  const [likedIds, setLikedIds] = useState<Set<string>>(
    () => new Set(MOCK_TRACKS.filter((t) => t.liked).map((t) => t.id)),
  );
  const [queueOpen, setQueueOpen] = useState(false);

  const handlePlayTrack = (track: MusicTrackItem) => {
    setPreviewTrack(track);
    if (track.videoId) {
      const queueMeta = MOCK_TRACKS.filter((t) => Boolean(t.videoId)).map(toPlaybackMeta);
      void loadYouTubeTrack(toPlaybackMeta(track), queueMeta);
    }
  };

  const handleToggleLike = () => {
    const targetId = snapshot.metadata?.trackId ?? previewTrack.id;
    setLikedIds((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(targetId)) {
        nextSet.delete(targetId);
      } else {
        nextSet.add(targetId);
      }
      return nextSet;
    });
  };

  const libraryInitialTab: LibraryTab =
    activePage === 'playlists'
      ? 'playlists'
      : activePage === 'recent'
        ? 'recent'
        : 'liked';

  const currentLikeId = snapshot.metadata?.trackId ?? previewTrack.id;

  return (
    <div className="ym-app-shell">
      <div className="ym-main-row">
        <Sidebar
          activePage={activePage}
          collapsed={sidebarCollapsed}
          onSelectPage={setActivePage}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onOpenSettings={openSettings}
        />

        <div className="ym-workspace">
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
          />

          <main className="ym-scroll-area">
            {activePage === 'home' && (
              <HomePage
                activeSourceId={activeSourceId}
                sourceConnected={snapshot.connected}
                activeTrackId={snapshot.metadata?.trackId}
                onSelectTrack={handlePlayTrack}
                onNavigate={setActivePage}
                onQuickSearch={(q) => {
                  setSearchQuery(q);
                  setActivePage('search');
                }}
              />
            )}
            {activePage === 'explore' && <ExplorePage onSelectTrack={handlePlayTrack} />}
            {activePage === 'search' && (
              <SearchPage
                query={searchQuery}
                youtubeApiKey={settings.youtubeApiKey}
                onQueryChange={setSearchQuery}
                onSelectTrack={handlePlayTrack}
                onOpenSettings={openSettings}
              />
            )}
            {(activePage === 'library' ||
              activePage === 'playlists' ||
              activePage === 'recent') && (
              <LibraryPage
                initialTab={libraryInitialTab}
                likedIds={likedIds}
                onSelectTrack={handlePlayTrack}
              />
            )}
          </main>
        </div>

        {queueOpen && (
          <aside className="ym-queue-drawer" aria-label="Up Next Queue">
            <div className="ym-queue-header">
              <span>Up Next (Sample Queue)</span>
              <button onClick={() => setQueueOpen(false)} aria-label="Close queue">
                <X size={16} />
              </button>
            </div>
            <div className="ym-queue-list">
              {MOCK_TRACKS.map((t) => (
                <button
                  key={`q-${t.id}`}
                  className={`ym-queue-item ${
                    !snapshot.metadata && previewTrack.id === t.id ? 'is-selected' : ''
                  }`}
                  onClick={() => handlePlayTrack(t)}
                >
                  <div className="ym-queue-art" style={{ background: t.artworkGradient }}>
                    <Music2 size={14} />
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
        isLiked={likedIds.has(currentLikeId)}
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
        onToggleLyricsOverlay={() => updateSettings({ visible: !settings.visible })}
      />
    </div>
  );
};

export default MusicApp;
