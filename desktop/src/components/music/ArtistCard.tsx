import React, { useState } from 'react';
import { User, Check } from 'lucide-react';
import type { ArtistItem } from '../../types/music';

interface ArtistCardProps {
  artist: ArtistItem;
  following?: boolean;
  onToggleFollow?: (artistId: string) => void;
  onSelect?: (artist: ArtistItem) => void;
}

const ArtistCard: React.FC<ArtistCardProps> = ({
  artist,
  following: controlledFollowing,
  onToggleFollow,
  onSelect,
}) => {
  const [localFollowing, setLocalFollowing] = useState(false);
  const following = controlledFollowing ?? localFollowing;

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
          if (onToggleFollow) {
            onToggleFollow(artist.id);
          } else {
            setLocalFollowing((f) => !f);
          }
        }}
      >
        {following ? 'Following' : 'Follow'}
      </button>
    </div>
  );
};

export default ArtistCard;
