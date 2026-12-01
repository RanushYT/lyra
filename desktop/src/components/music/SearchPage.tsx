import React, { useEffect, useState } from 'react';
import { Search, X, Info, Loader2, Play, ListPlus, ListStart } from 'lucide-react';
import MusicCard from './MusicCard';
import { MOCK_TRACKS } from '../../data/mockCatalog';
import {
  searchPlayableMusic,
  type SearchMode,
  type UnifiedSearchResult,
} from '../../services/youtube/youtubeSearchService';
import type { MusicTrackItem } from '../../types/music';

interface SearchPageProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSelectTrack: (track: MusicTrackItem) => void;
  onPlayNext?: (track: MusicTrackItem) => void;
  onAddToQueue?: (track: MusicTrackItem) => void;
  onOpenSettings: () => void;
}

const SearchPage: React.FC<SearchPageProps> = ({
  query,
  onQueryChange,
  onSelectTrack,
  onPlayNext,
  onAddToQueue,
  onOpenSettings,
}) => {
  const [loading, setLoading] = useState(false);
  const [apiConfigured, setApiConfigured] = useState(false);
  const [searchMode, setSearchMode] = useState<SearchMode>('original_first');
  const [searchResult, setSearchResult] = useState<UnifiedSearchResult>({
    tracks: [],
    mode: 'local_catalog',
  });

  useEffect(() => {
    void window.lyraAPI?.getApiKeyStatus().then((status) => {
      if (status) setApiConfigured(status.configured);
    });
  }, []);

  const hasQuery = query.trim().length > 0;

  useEffect(() => {
    if (!hasQuery) {
      setSearchResult({ tracks: [], mode: 'local_catalog' });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(async () => {
      const res = await searchPlayableMusic(query, searchMode);
      if (!cancelled) {
        setSearchResult(res);
        setLoading(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, hasQuery, searchMode]);

  return (
    <div className="ym-page">
      <div className="ym-search-hero">
        <div className="ym-search-input-wrap">
          <Search size={18} className="ym-search-input-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search songs, or paste any YouTube / YouTube Music URL or Video ID..."
            aria-label="Search YouTube Music"
            autoFocus
          />
          {loading && <Loader2 size={16} className="lyra-spin" />}
          {hasQuery && (
            <button
              className="ym-search-clear-btn"
              onClick={() => onQueryChange('')}
              aria-label="Clear search"
              title="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="ym-search-modes" role="tablist" aria-label="Search ranking mode">
          {(
            [
              { id: 'original_first', label: 'Original First' },
              { id: 'all_versions', label: 'All Versions' },
              { id: 'audio_only', label: 'Audio Only' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={searchMode === m.id}
              className={`ym-search-mode-pill ${searchMode === m.id ? 'is-active' : ''}`}
              onClick={() => setSearchMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {!apiConfigured && (
          <div className="ym-search-disclaimer">
            <Info size={13} />
            <span>
              Paste any YouTube / YouTube Music URL or Video ID to play immediately, or configure a YouTube API key in{' '}
              <button className="ym-link-btn" onClick={onOpenSettings}>
                Settings
              </button>
              {' for full keyword search.'}
            </span>
          </div>
        )}

        {searchResult.error && (
          <div className="ym-search-error">{searchResult.error}</div>
        )}
      </div>

      {!hasQuery ? (
        <section className="ym-section">
          <div className="ym-section-header">
            <h2>Try pasting a URL or quick pick</h2>
          </div>
          <div className="ym-suggestion-chips">
            {[
              'Never Gonna Give You Up',
              'Bohemian Rhapsody',
              'Uptown Funk',
              'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
            ].map((term) => (
              <button
                key={term}
                className="ym-suggestion-chip"
                onClick={() => onQueryChange(term)}
              >
                {term}
              </button>
            ))}
          </div>
          <div className="ym-section-header" style={{ marginTop: 20 }}>
            <h2>Playable YouTube tracks</h2>
          </div>
          <div className="ym-horizontal-row">
            {MOCK_TRACKS.slice(0, 6).map((track) => (
              <MusicCard
                key={`sug-${track.id}`}
                title={track.title}
                subtitle={track.artist}
                artworkGradient={track.artworkGradient}
                onSelect={() => onSelectTrack(track)}
              />
            ))}
          </div>
        </section>
      ) : !loading && searchResult.tracks.length === 0 ? (
        <div className="ym-empty-state">
          <Search size={32} />
          <h3>No results for &ldquo;{query}&rdquo;</h3>
          <p>
            Paste a YouTube / YouTube Music link (e.g. youtube.com/watch?v=...) or add a
            YouTube Data API v3 key in Settings.
          </p>
        </div>
      ) : (
        <section className="ym-section">
          <div className="ym-section-header">
            <h2>
              {searchResult.mode === 'youtube_api'
                ? 'YouTube Music Results'
                : searchResult.mode === 'oembed'
                  ? 'Resolved YouTube Track'
                  : 'Matching Playable Tracks'}
            </h2>
          </div>
          <div className="ym-track-grid">
            {searchResult.tracks.map((track, idx) => (
              <div
                key={`sr-${track.id}`}
                className="ym-track-row ym-track-row--with-actions"
              >
                <button
                  type="button"
                  className="ym-track-row-playzone"
                  onClick={() => onSelectTrack(track)}
                >
                  <span className="ym-track-index">{idx + 1}</span>
                  <div
                    className="ym-track-thumb"
                    style={
                      track.artworkUrl
                        ? { backgroundImage: `url(${track.artworkUrl})`, backgroundSize: 'cover' }
                        : { background: track.artworkGradient }
                    }
                  />
                  <div className="ym-track-info">
                    <div className="ym-track-title-row">
                      <strong>{track.title}</strong>
                      {track.isOfficial && (
                        <span className="ym-badge-official" title="Verified Official / Topic Recording">
                          Official
                        </span>
                      )}
                      {track.versionTag && !track.isOfficial && (
                        <span className="ym-badge-version">{track.versionTag}</span>
                      )}
                      {track.confidence === 'low' && (
                        <span className="ym-badge-lowconf" title="Low match confidence — verify version before playing">
                          Low confidence
                        </span>
                      )}
                    </div>
                    <span>{track.channelTitle || track.artist}</span>
                  </div>
                  <span className="ym-track-album">{track.album}</span>
                  <span className="ym-track-dur">
                    {track.durationSec > 0 ? (
                      `${Math.floor(track.durationSec / 60)}:${String(
                        track.durationSec % 60,
                      ).padStart(2, '0')}`
                    ) : (
                      <Play size={13} />
                    )}
                  </span>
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
        </section>
      )}
    </div>
  );
};

export default SearchPage;
