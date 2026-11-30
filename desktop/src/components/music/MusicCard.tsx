import React from 'react';
import { Play, Music2 } from 'lucide-react';

interface MusicCardProps {
  title: string;
  subtitle: string;
  artworkGradient: string;
  artworkUrl?: string;
  badge?: string;
  compact?: boolean;
  onSelect?: () => void;
}

const MusicCard: React.FC<MusicCardProps> = ({
  title,
  subtitle,
  artworkGradient,
  artworkUrl,
  badge,
  compact = false,
  onSelect,
}) => {
  return (
    <div
      className={`ym-music-card ${compact ? 'ym-music-card--compact' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.();
        }
      }}
    >
      <div
        className="ym-card-art"
        style={
          artworkUrl
            ? { backgroundImage: `url(${artworkUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
            : { background: artworkGradient }
        }
      >
        {!artworkUrl && <Music2 size={28} className="ym-card-art-icon" />}
        {badge && <span className="ym-card-badge">{badge}</span>}
        <button
          type="button"
          className="ym-card-play-overlay"
          aria-label={`Preview ${title}`}
          title="Sample Catalog Preview (playback integration in Stage 3)"
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.();
          }}
        >
          <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
        </button>
      </div>
      <div className="ym-card-meta">
        <div className="ym-card-title" title={title}>
          {title}
        </div>
        <div className="ym-card-subtitle" title={subtitle}>
          {subtitle}
        </div>
      </div>
    </div>
  );
};

export default MusicCard;
