import React, { useEffect, useState } from 'react';
import { Search, X, Check, Loader2 } from 'lucide-react';
import type { LyricsData } from '../services/lyrics/LyricsProvider';

interface LyricsSearchModalProps {
  isOpen: boolean;
  initialTitle: string;
  initialArtist: string;
  accentColor: string;
  onClose: () => void;
  onSearch: (title: string, artist: string) => Promise<LyricsData[]>;
  onSelect: (lyrics: LyricsData) => Promise<void>;
}

function formatDur(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const LyricsSearchModal: React.FC<LyricsSearchModalProps> = ({
  isOpen,
  initialTitle,
  initialArtist,
  accentColor,
  onClose,
  onSearch,
  onSelect,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [artist, setArtist] = useState(initialArtist);
  const [results, setResults] = useState<LyricsData[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTitle(initialTitle);
      setArtist(initialArtist);
      setResults([]);
      setHasSearched(false);
    }
  }, [isOpen, initialTitle, initialArtist]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || loading) return;
    setLoading(true);
    setHasSearched(true);
    try {
      const found = await onSearch(title.trim(), artist.trim());
      setResults(found);
    } finally {
      setLoading(false);
    }
  };

  const handlePick = async (item: LyricsData) => {
    await onSelect(item);
    onClose();
  };

  return (
    <div className="lyra-search-backdrop" onClick={onClose}>
      <div className="lyra-search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lyra-search-header">
          <div className="lyra-search-title">
            <Search size={15} style={{ color: accentColor }} />
            <span>Search Lyrics Manually</span>
          </div>
          <button className="lyra-search-close" onClick={onClose} aria-label="Close search">
            <X size={16} />
          </button>
        </div>

        <form className="lyra-search-form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Song title..."
            autoFocus
          />
          <input
            type="text"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder="Artist (optional)..."
          />
          <button
            type="submit"
            className="lyra-search-submit"
            disabled={loading || !title.trim()}
            style={{ backgroundColor: accentColor }}
          >
            {loading ? <Loader2 size={14} className="lyra-spin" /> : 'Search'}
          </button>
        </form>

        <div className="lyra-search-results">
          {loading && <div className="lyra-search-empty">Searching LiriQo & LRCLIB...</div>}
          {!loading && hasSearched && results.length === 0 && (
            <div className="lyra-search-empty">No matching lyrics found. Try adjusting title or artist.</div>
          )}
          {!loading &&
            results.map((item, idx) => (
              <button
                key={`${item.provider}-${item.title}-${idx}`}
                className="lyra-search-item"
                onClick={() => void handlePick(item)}
              >
                <div className="lyra-search-item-main">
                  <strong>{item.title}</strong>
                  <span>
                    {item.artist}
                    {item.duration ? ` · ${formatDur(item.duration)}` : ''}
                  </span>
                </div>
                <div className="lyra-search-item-meta">
                  <span className="lyra-search-badge">
                    {item.instrumental ? 'INSTRUMENTAL' : item.syncLevel.toUpperCase()}
                  </span>
                  <span className="lyra-search-provider">
                    {item.attribution || item.provider}
                  </span>
                  <Check size={14} className="lyra-search-pick-icon" />
                </div>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};

export default LyricsSearchModal;
