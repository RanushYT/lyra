import React from 'react';
import { Search, Mic2, Maximize2, Radio, Settings } from 'lucide-react';
import type { MusicPageId } from '../../types/music';
import type { PlaybackSourceId } from '../../services/playback/PlaybackSource';

interface TopNavigationProps {
  activePage: MusicPageId;
  searchQuery: string;
  activeSourceId: PlaybackSourceId;
  sourceConnected: boolean;
  overlayVisible: boolean;
  onSelectSource: (source: PlaybackSourceId) => void;
  onSearchFocus: () => void;
  onSearchChange: (value: string) => void;
  onToggleOverlay: () => void;
  onOpenFullscreen: () => void;
  onOpenSettings: () => void;
}

const TopNavigation: React.FC<TopNavigationProps> = ({
  activePage,
  searchQuery,
  activeSourceId,
  sourceConnected,
  overlayVisible,
  onSelectSource,
  onSearchFocus,
  onSearchChange,
  onToggleOverlay,
  onOpenFullscreen,
  onOpenSettings,
}) => {
  return (
    <header className="ym-topbar">
      <div className="ym-topbar-left">
        <div className="ym-topbar-search">
          <Search size={15} className="ym-topbar-search-icon" />
          <input
            type="text"
            value={searchQuery}
            onFocus={onSearchFocus}
            onChange={(e) => {
              onSearchFocus();
              onSearchChange(e.target.value);
            }}
            placeholder="Search songs, artists, lyrics..."
            aria-label="Search music catalog"
          />
        </div>
      </div>

      <div className="ym-topbar-right">
        <div className="ym-source-switcher" title="Select active playback source">
          <Radio
            size={12}
            className={sourceConnected ? 'ym-source-dot-live' : 'ym-source-dot-idle'}
          />
          <select
            value={activeSourceId}
            onChange={(e) => onSelectSource(e.target.value as PlaybackSourceId)}
            aria-label="Active playback source"
          >
            <option value="chrome_extension">
              Extension {sourceConnected && activeSourceId === 'chrome_extension' ? '(Live)' : ''}
            </option>
            <option value="youtube_iframe">YouTube</option>
          </select>
        </div>

        <button
          className={`ym-top-icon-btn ${overlayVisible ? 'is-active' : ''}`}
          onClick={onToggleOverlay}
          title={overlayVisible ? 'Hide Floating Lyrics Overlay' : 'Show Floating Lyrics Overlay'}
          aria-label={overlayVisible ? 'Hide Floating Lyrics Overlay' : 'Show Floating Lyrics Overlay'}
        >
          <Mic2 size={15} />
        </button>

        <button
          className="ym-top-icon-btn"
          onClick={onOpenFullscreen}
          title="Open Full-Screen Lyrics Player"
          aria-label="Open Full-Screen Lyrics Player"
        >
          <Maximize2 size={15} />
        </button>

        <button
          className={`ym-top-icon-btn ${activePage === 'settings' ? 'is-active' : ''}`}
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Settings"
        >
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
};

export default TopNavigation;
