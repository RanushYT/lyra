import React from 'react';
import {
  Home,
  Compass,
  Search,
  Library,
  ListMusic,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Disc3,
} from 'lucide-react';
import type { MusicPageId } from '../../types/music';

interface SidebarProps {
  activePage: MusicPageId;
  collapsed: boolean;
  onSelectPage: (page: MusicPageId) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: Array<{ id: MusicPageId; label: string; icon: React.ReactNode }> = [
  { id: 'home', label: 'Home', icon: <Home size={19} /> },
  { id: 'explore', label: 'Explore', icon: <Compass size={19} /> },
  { id: 'search', label: 'Search', icon: <Search size={19} /> },
];

const LIBRARY_ITEMS: Array<{ id: MusicPageId; label: string; icon: React.ReactNode }> = [
  { id: 'library', label: 'Library', icon: <Library size={19} /> },
  { id: 'playlists', label: 'Playlists', icon: <ListMusic size={19} /> },
  { id: 'recent', label: 'Recently Played', icon: <History size={19} /> },
];

const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  collapsed,
  onSelectPage,
  onToggleCollapse,
  onOpenSettings,
}) => {
  return (
    <aside className={`ym-sidebar ${collapsed ? 'is-collapsed' : ''}`}>
      <div className="ym-sidebar-top">
        <div className="ym-brand" title="LYRIX Studio Player">
          <div className="ym-brand-mark">
            <Disc3 size={18} />
          </div>
          {!collapsed && (
            <div className="ym-brand-stack">
              <span className="ym-brand-text">LYRIX</span>
              <span className="ym-brand-sub">STUDIO PLAYER</span>
            </div>
          )}
        </div>

        <button
          className="ym-collapse-btn"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <nav className="ym-nav-group" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`ym-nav-item ${activePage === item.id ? 'is-active' : ''}`}
            onClick={() => onSelectPage(item.id)}
            title={collapsed ? item.label : undefined}
          >
            <span className="ym-nav-icon">{item.icon}</span>
            {!collapsed && <span className="ym-nav-label">{item.label}</span>}
          </button>
        ))}
      </nav>

      <div className="ym-sidebar-divider" />

      <nav className="ym-nav-group" aria-label="Your music">
        {!collapsed && <div className="ym-nav-section-title">YOUR MUSIC</div>}
        {LIBRARY_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`ym-nav-item ${activePage === item.id ? 'is-active' : ''}`}
            onClick={() => onSelectPage(item.id)}
            title={collapsed ? item.label : undefined}
          >
            <span className="ym-nav-icon">{item.icon}</span>
            {!collapsed && <span className="ym-nav-label">{item.label}</span>}
          </button>
        ))}
      </nav>

      <div className="ym-sidebar-bottom">
        <button
          className={`ym-nav-item ${activePage === 'settings' ? 'is-active' : ''}`}
          onClick={onOpenSettings}
          title={collapsed ? 'Settings' : undefined}
        >
          <span className="ym-nav-icon">
            <Settings size={19} />
          </span>
          {!collapsed && <span className="ym-nav-label">Settings</span>}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
