import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  History,
  Disc3,
  ArrowRight,
  Music2,
  MessageSquareQuote,
  Quote,
  Plus,
} from 'lucide-react';
import MusicCard from './MusicCard';
import { MOCK_TRACKS } from '../../data/mockCatalog';
import { useAudioVisualizer } from '../../hooks/useAudioVisualizer';
import type { LyricsResultEvent } from '../../services/lyrics/LyricsProvider';
import type { MusicPageId, MusicTrackItem, SavedPlaylist } from '../../types/music';
import type { PlaybackSnapshot, PlaybackSourceId } from '../../services/playback/PlaybackSource';

interface HomePageProps {
  activeSourceId: PlaybackSourceId;
  snapshot: PlaybackSnapshot;
  previewTrack: MusicTrackItem;
  lyricsOffsetMs?: number;
  recentPlays: MusicTrackItem[];
  savedPlaylists: SavedPlaylist[];
  onSelectTrack: (track: MusicTrackItem, queue?: MusicTrackItem[]) => void;
  onPlayPlaylist: (playlist: SavedPlaylist) => void;
  onNavigate: (page: MusicPageId) => void;
  onTogglePlay: () => void;
  onOpenFullscreen: () => void;
}

const EQ_BAR_TONES = [
  'is-soft',
  'is-mid',
  'is-strong',
  'is-bright',
  'is-strong',
  'is-bright',
  'is-strong',
  'is-mid',
  'is-strong',
  'is-bright',
  'is-strong',
  'is-mid',
  'is-soft',
  'is-faint',
] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const HomePage: React.FC<HomePageProps> = ({
  activeSourceId,
  snapshot,
  previewTrack,
  lyricsOffsetMs = 0,
  recentPlays,
  savedPlaylists,
  onSelectTrack,
  onPlayPlaylist,
  onNavigate,
  onTogglePlay,
  onOpenFullscreen,
}) => {
  const [lyricsState, setLyricsState] = useState<LyricsResultEvent | null>(null);
  const eqBarRefs = useRef<Array<HTMLSpanElement | null>>([]);

  // Subscribe to live lyrics updates for the hero quote preview
  useEffect(() => {
    const api = window.lyraAPI;
    if (!api) return;
    let mounted = true;
    void api.getInitialState().then((initial) => {
      if (mounted && initial?.lyricsState) {
        setLyricsState(initial.lyricsState);
      }
    });
    const unsub = api.onLyricsUpdate((next) => {
      if (mounted) setLyricsState(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const hasActiveTrack = snapshot.metadata !== null;
  const isPlaying = snapshot.status === 'playing';

  const displayTrack = useMemo<MusicTrackItem>(() => {
    if (snapshot.metadata) {
      return {
        id: snapshot.metadata.trackId,
        videoId: snapshot.metadata.videoId,
        title: snapshot.metadata.title,
        artist: snapshot.metadata.artist,
        album: snapshot.metadata.album || 'YouTube Music',
        durationSec: snapshot.duration > 0 ? snapshot.duration : snapshot.metadata.duration,
        artworkUrl: snapshot.metadata.artwork,
        artworkGradient: previewTrack.artworkGradient,
        accentHex: previewTrack.accentHex,
      };
    }
    return recentPlays[0] ?? previewTrack ?? MOCK_TRACKS[0];
  }, [snapshot.metadata, snapshot.duration, recentPlays, previewTrack]);

  const currentTime = hasActiveTrack ? snapshot.currentTime : 0;

  const jumpBackTracks = (recentPlays.length > 0 ? recentPlays : MOCK_TRACKS).slice(0, 6);

  const effectiveOffsetMs =
    typeof lyricsState?.savedOffsetMs === 'number'
      ? lyricsState.savedOffsetMs
      : lyricsOffsetMs;

  const activeLyricLine = useMemo(() => {
    const lines = lyricsState?.lyrics?.lines;
    if (!lines || lines.length === 0) return null;
    const ms = Math.max(0, currentTime * 1000 + effectiveOffsetMs);
    const matched = lines.find((l) => ms >= l.start && ms <= l.end && l.text.trim().length > 0);
    if (matched) return matched.text;
    // If between two lines, keep the most recently started line unless before the first line
    let latestStarted: string | null = null;
    for (const l of lines) {
      if (l.start <= ms && l.text.trim().length > 0) {
        latestStarted = l.text;
      }
    }
    if (latestStarted) return latestStarted;
    const nextUpcoming = lines.find((l) => l.start >= ms && l.text.trim().length > 0);
    if (nextUpcoming) return nextUpcoming.text;
    return lines.find((l) => l.text.trim().length > 0)?.text ?? null;
  }, [lyricsState, currentTime, effectiveOffsetMs]);

  const lyricSyncLabel = useMemo(() => {
    if (lyricsState?.state === 'searching' || lyricsState?.state === 'retrying') {
      return 'Fetching synced lyrics...';
    }
    if (lyricsState?.lyrics) {
      const base =
        lyricsState.lyrics.syncLevel === 'word' || lyricsState.lyrics.syncLevel === 'syllable'
          ? 'Word-by-word synced'
          : lyricsState.lyrics.syncLevel === 'line'
            ? 'Line-by-line synced'
            : 'Plain lyrics loaded';
      const tags: string[] = [base];
      if (lyricsState.isSaved) tags.push('Saved');
      if (effectiveOffsetMs !== 0) {
        const sign = effectiveOffsetMs > 0 ? '+' : '';
        tags.push(`${sign}${(effectiveOffsetMs / 1000).toFixed(1)}s`);
      }
      return tags.join(' • ');
    }
    return 'Click to open full-screen lyrics';
  }, [lyricsState, effectiveOffsetMs]);

  useAudioVisualizer({
    status: snapshot.status,
    sourceId: activeSourceId,
    trackKey: displayTrack.videoId || displayTrack.id,
    barRefs: eqBarRefs,
  });

  return (
    <div className="ym-page ym-home-dashboard">
      {/* ═══════════════════════════════════════════════════════════
          1. DOMINANT TOP "NOW PLAYING LIVE" HERO STAGE
         ═══════════════════════════════════════════════════════════ */}
      <section className="ym-live-hero" aria-label="Live Playback Dashboard">
        <div className="ym-live-hero-glow-a" aria-hidden="true" />
        <div className="ym-live-hero-glow-b" aria-hidden="true" />

        <div className="ym-live-hero-inner">
          {/* Top Meta Bar */}
          <div className="ym-live-hero-top">
            <div className="ym-live-badges">
              <span className={`ym-live-pill ${isPlaying ? 'is-live' : 'is-standby'}`}>
                <span className="ym-live-pill-dot" />
                <span>{isPlaying ? 'LIVE NOW' : hasActiveTrack ? 'PAUSED' : 'READY TO PLAY'}</span>
              </span>
            </div>

            <div className="ym-live-stage-actions">
              <button
                type="button"
                className="ym-stage-btn-primary"
                onClick={onOpenFullscreen}
              >
                <MessageSquareQuote size={15} />
                <span>Open Live Lyrics</span>
              </button>
            </div>
          </div>

          {/* Main Hero Layout: Left Cover+Vinyl, Right Title + Side-by-Side Lyric & Frequency Cards */}
          <div className="ym-live-hero-stage">
            {/* Left: Cover Sleeve + Vinyl peeking out to the right */}
            <div className="ym-live-art-compose">
              <div
                className="ym-live-cover"
                style={
                  displayTrack.artworkUrl
                    ? {
                        backgroundImage: `url(${displayTrack.artworkUrl})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : { background: displayTrack.artworkGradient }
                }
              >
                {!displayTrack.artworkUrl && <Disc3 size={44} color="#fff" />}
                <span className="ym-live-cover-tag">
                  <span className="ym-live-cover-tag-dot" />
                  <span>{displayTrack.album || 'YouTube Music'}</span>
                </span>
              </div>

              <div className={`ym-live-vinyl ${isPlaying ? 'is-spinning' : ''}`} aria-hidden="true">
                <div className="ym-live-vinyl-grooves" />
                <div className="ym-live-vinyl-label">
                  <div className="ym-live-vinyl-hole" />
                </div>
              </div>
            </div>

            {/* Right: Track Info + Side-by-Side Karaoke Sync & Live Frequency Stage Cards */}
            <div className="ym-live-right-col">
              <div className="ym-live-track-info">
                <div className="ym-live-track-eyebrow">
                  <span className="ym-live-source-tag">
                    {activeSourceId === 'youtube_iframe' ? 'YOUTUBE MUSIC' : 'STUDIO SYNC'}
                  </span>
                </div>

                <h1 className="ym-live-title" title={displayTrack.title}>
                  {displayTrack.title}
                </h1>
                <p className="ym-live-artist" title={displayTrack.artist}>
                  {displayTrack.artist}
                </p>
              </div>

              <div className="ym-live-subcards">
                {/* Left Card: Karaoke Sync Quote */}
                <button
                  type="button"
                  className="ym-live-lyric-card"
                  onClick={onOpenFullscreen}
                  title="Open full-screen synchronized lyrics"
                >
                  <div className="ym-live-lyric-card-head">
                    <Quote size={17} className="ym-live-quote-icon" />
                    <span className="ym-live-karaoke-pill">KARAOKE SYNC</span>
                  </div>

                  <p className="ym-live-lyric-card-text">
                    {activeLyricLine
                      ? `"${activeLyricLine}"`
                      : hasActiveTrack
                        ? 'Synchronized lyrics ready for this track'
                        : 'Select a song below to start live synchronized lyrics'}
                  </p>

                  <div className="ym-live-lyric-card-foot">
                    <span>{lyricSyncLabel}</span>
                    <span className={`ym-live-lyric-status ${isPlaying && lyricsState?.lyrics ? 'is-active' : ''}`}>
                      {lyricsState?.lyrics ? 'Active ●' : hasActiveTrack ? 'Ready' : 'Idle'}
                    </span>
                  </div>
                </button>

                {/* Right Card: Real-Time Audio Visualizer */}
                <div className="ym-live-freq-card ym-live-freq-card--clean">
                  <div className="ym-live-eq">
                    {EQ_BAR_TONES.map((tone, idx) => (
                      <span
                        key={idx}
                        ref={(el) => {
                          eqBarRefs.current[idx] = el;
                        }}
                        className={`ym-live-eq-bar ${tone}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          2. JUMP BACK IN (3-Col Compact Session Cards)
         ═══════════════════════════════════════════════════════════ */}
      <section className="ym-section">
        <div className="ym-section-header">
          <h2 className="ym-title-with-icon">
            <History size={18} className="ym-accent-icon" />
            <span>Jump Back In</span>
          </h2>
          <span className="ym-section-note">{jumpBackTracks.length} recent sessions</span>
        </div>

        <div className="ym-jump-grid-v2">
          {jumpBackTracks.map((track, idx) => {
            const isCurrent =
              hasActiveTrack
                ? snapshot.metadata?.trackId === track.id ||
                  (track.videoId && snapshot.metadata?.videoId === track.videoId)
                : idx === 0;
            const isCardPlaying = Boolean(isCurrent && isPlaying);

            return (
              <div
                key={`jump-${track.id}`}
                className={`ym-jump-card-v2 ${isCurrent ? 'is-current' : ''}`}
                onClick={() => (isCurrent && hasActiveTrack ? onTogglePlay() : onSelectTrack(track))}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCurrent && hasActiveTrack) onTogglePlay();
                    else onSelectTrack(track);
                  }
                }}
              >
                <div className="ym-jump-v2-left">
                  <div
                    className="ym-jump-v2-thumb"
                    style={
                      track.artworkUrl
                        ? {
                            backgroundImage: `url(${track.artworkUrl})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                          }
                        : { background: track.artworkGradient }
                    }
                  >
                    {!track.artworkUrl && <Music2 size={18} color="#fff" />}
                    {isCardPlaying && (
                      <div className="ym-jump-v2-live-overlay">
                        <span className="ym-jump-v2-ping" />
                      </div>
                    )}
                  </div>

                  <div className="ym-jump-meta">
                    <div className="ym-jump-tag-row">
                      {isCurrent ? (
                        <span className="ym-jump-v2-playing-badge">
                          {isCardPlaying ? 'PLAYING' : 'SELECTED'}
                        </span>
                      ) : (
                        <span className="ym-jump-v2-source-label">
                          {track.videoId ? 'YOUTUBE SYNC' : 'CURATED'}
                        </span>
                      )}
                      <span className="ym-jump-album">{track.album}</span>
                    </div>
                    <strong className="ym-jump-title">{track.title}</strong>
                    <span className="ym-jump-sub">
                      {track.artist}
                      {track.durationSec > 0 ? ` • ${formatTime(track.durationSec)}` : ''}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="ym-jump-v2-play"
                  aria-label={isCardPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCurrent && hasActiveTrack) {
                      onTogglePlay();
                    } else {
                      onSelectTrack(track);
                    }
                  }}
                >
                  {isCardPlaying ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          3. MADE FOR YOU (5-Column Responsive Grid)
         ═══════════════════════════════════════════════════════════ */}
      <section className="ym-section">
        <div className="ym-section-header">
          <div>
            <h2>Made For You</h2>
            <p className="ym-section-sub">
              Personalized picks from your YouTube Music stream trends
            </p>
          </div>
          <button className="ym-link-btn" onClick={() => onNavigate('explore')}>
            <span>Show All</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="ym-made-grid">
          {MOCK_TRACKS.slice(0, 5).map((track, idx) => (
            <MusicCard
              key={track.id}
              title={track.title}
              subtitle={`${track.artist} • ${track.album}`}
              artworkGradient={track.artworkGradient}
              artworkUrl={track.artworkUrl}
              badge={idx % 3 === 0 ? 'LOSSLESS' : idx % 3 === 1 ? 'ATMOS' : '24-BIT'}
              onSelect={() => onSelectTrack(track)}
            />
          ))}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          4. YOUR PLAYLISTS
         ═══════════════════════════════════════════════════════════ */}
      <section className="ym-section">
        <div className="ym-section-header">
          <div>
            <h2>Your Playlists</h2>
            <p className="ym-section-sub">
              Imported collections and synced YouTube listening lists
            </p>
          </div>
          <div className="ym-section-actions">
            <button
              type="button"
              className="ym-new-playlist-btn"
              onClick={() => onNavigate('playlists')}
            >
              <Plus size={14} />
              <span>New Playlist</span>
            </button>
          </div>
        </div>

        {savedPlaylists.length > 0 ? (
          <div className="ym-playlist-grid-v2">
            {savedPlaylists.map((pl) => (
              <div
                key={pl.id}
                className="ym-playlist-card-v2"
                onClick={() => onPlayPlaylist(pl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayPlaylist(pl);
                  }
                }}
              >
                <div
                  className="ym-playlist-card-v2-art"
                  style={
                    pl.artworkUrl
                      ? {
                          backgroundImage: `url(${pl.artworkUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : { background: pl.artworkGradient }
                  }
                >
                  {!pl.artworkUrl && <Disc3 size={24} color="#fff" />}
                  <span className="ym-playlist-v2-count">{pl.tracks.length} tracks</span>
                </div>
                <div className="ym-playlist-card-v2-meta">
                  <span className="ym-playlist-v2-tag">IMPORTED SYNC</span>
                  <strong className="ym-playlist-v2-title">{pl.title}</strong>
                  <span className="ym-playlist-v2-sub">{pl.subtitle || 'Active source'}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="ym-playlist-empty-banner" onClick={() => onNavigate('playlists')}>
            <div>
              <strong>Import your first YouTube playlist</strong>
              <p>Paste any YouTube or YouTube Music playlist URL to sync it into LYRA.</p>
            </div>
            <span className="ym-link-btn">
              <span>Import Playlist</span>
              <ArrowRight size={14} />
            </span>
          </div>
        )}
      </section>
    </div>
  );
};

export default HomePage;
