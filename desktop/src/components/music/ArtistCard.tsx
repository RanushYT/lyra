import React, { useState } from 'react';
import { User, Check } from 'lucide-react';
import type { ArtistItem } from '../../types/music';

interface ArtistCardProps {
  artist: ArtistItem;
  onSelect?: (artist: ArtistItem) => void;
}

const ArtistCard: React.FC<ArtistCardProps> = ({ artist, onSelect }) => {
  const [following, setFollowing] = useState(false);

  return (
    <div
      className="ym-artist-card"
      onClick={() => onSelect?.(artist)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(artist);
        }
      }}
    >
      <div className="ym-artist-avatar-wrap">
        <div className="ym-artist-avatar" style={{ background: artist.avatarGradient }}>
          <User size={32} className="ym-artist-avatar-icon" />
        </div>
        <span className="ym-artist-verified" title="Verified Studio Artist">
          <Check size={10} strokeWidth={3} />
        </span>
      </div>
      <div className="ym-artist-name" title={artist.name}>
        {artist.name}
      </div>
      <div className="ym-artist-sub">
        {artist.monthlyListeners} listeners
      </div>
      <button
        type="button"
        className={`ym-artist-follow-btn ${following ? 'is-following' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setFollowing((f) => !f);
        }}
      >
        {following ? 'Following' : 'Follow'}
      </button>
    </div>
  );
};

export default ArtistCard;
