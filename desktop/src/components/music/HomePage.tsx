import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  VolumeX,
  ListMusic,
  History,
  Disc3,
  ArrowRight,
  Music2,
  MessageSquareQuote,
  AudioLines,
  Quote,
  Plus,
  Loader2,
  Sparkles,
} from 'lucide-react';
import MusicCard from './MusicCard';
import { MOCK_TRACKS } from '../../data/mockCatalog';
import type { LyricsResultEvent } from '../../services/lyrics/LyricsProvider';
import type { MusicPageId, MusicTrackItem, SavedPlaylist } from '../../types/music';
import type { PlaybackSnapshot, PlaybackSourceId } from '../../services/playback/PlaybackSource';

interface HomePageProps {
  activeSourceId: PlaybackSourceId;
  snapshot: PlaybackSnapshot;
  previewTrack: MusicTrackItem;
  isLiked: boolean;
  recentPlays: MusicTrackItem[];
  savedPlaylists: SavedPlaylist[];
  onSelectTrack: (track: MusicTrackItem, queue?: MusicTrackItem[]) => void;
  onPlayPlaylist: (playlist: SavedPlaylist) => void;
  onNavigate: (page: MusicPageId) => void;
  onToggleLike: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleQueue: () => void;
  onOpenFullscreen: () => void;
}

const EQ_BARS = [
  { delay: '0.1s', duration: '0.9s', tone: 'is-soft', rest: 28 },
  { delay: '0.3s', duration: '1.1s', tone: 'is-mid', rest: 44 },
  { delay: '0.05s', duration: '0.8s', tone: 'is-strong', rest: 66 },
  { delay: '0.4s', duration: '1.3s', tone: 'is-bright', rest: 52 },
  { delay: '0.25s', duration: '0.75s', tone: 'is-strong', rest: 74 },
  { delay: '0.5s', duration: '1.0s', tone: 'is-bright', rest: 60 },
  { delay: '0.15s', duration: '1.2s', tone: 'is-strong', rest: 82 },
  { delay: '0.35s', duration: '0.85s', tone: 'is-mid', rest: 56 },
  { delay: '0.2s', duration: '1.05s', tone: 'is-strong', rest: 68 },
  { delay: '0.45s', duration: '0.95s', tone: 'is-bright', rest: 48 },
  { delay: '0.1s', duration: '1.15s', tone: 'is-strong', rest: 72 },
  { delay: '0.3s', duration: '0.7s', tone: 'is-mid', rest: 54 },
  { delay: '0.55s', duration: '1.25s', tone: 'is-soft', rest: 38 },
  { delay: '0.2s', duration: '0.9s', tone: 'is-faint', rest: 26 },
];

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
  isLiked,
  recentPlays,
  savedPlaylists,
  onSelectTrack,
  onPlayPlaylist,
  onNavigate,
  onToggleLike,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleQueue,
  onOpenFullscreen,
}) => {
  const [lyricsState, setLyricsState] = useState<LyricsResultEvent | null>(null);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const scrubberRef = useRef<HTMLDivElement | null>(null);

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
  const isLoading = snapshot.status === 'loading' || snapshot.status === 'buffering';
  const canControl = snapshot.connected || hasActiveTrack;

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

  const duration = snapshot.metadata
    ? snapshot.duration > 0
      ? snapshot.duration
      : displayTrack.durationSec
    : displayTrack.durationSec;
  const currentTime = hasActiveTrack ? snapshot.currentTime : 0;
  const rawRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const displayRatio = isDraggingSeek ? dragRatio : rawRatio;

  const jumpBackTracks = (recentPlays.length > 0 ? recentPlays : MOCK_TRACKS).slice(0, 6);

  const activeLyricLine = useMemo(() => {
    const lines = lyricsState?.lyrics?.lines;
    if (!lines || lines.length === 0) return null;
    const ms = currentTime * 1000;
    const matched = lines.find((l) => ms >= l.start && ms <= l.end && l.text.trim().length > 0);
    if (matched) return matched.text;
    const nextUpcoming = lines.find((l) => l.start >= ms && l.text.trim().length > 0);
    if (nextUpcoming) return nextUpcoming.text;
    return lines.find((l) => l.text.trim().length > 0)?.text ?? null;
  }, [lyricsState, currentTime]);

  const lyricQuoteSub = useMemo(() => {
    if (lyricsState?.state === 'searching' || lyricsState?.state === 'retrying') {
      return 'Fetching synchronized lyrics...';
    }
    if (lyricsState?.lyrics) {
      const syncText =
        lyricsState.lyrics.syncLevel === 'word' || lyricsState.lyrics.syncLevel === 'syllable'
          ? 'Synchronized word-by-word'
          : lyricsState.lyrics.syncLevel === 'line'
            ? 'Line-synced timing'
            : 'Plain lyrics';
      return `Live karaoke timing • ${syncText}`;
    }
    return 'Click Open Live Lyrics for full-screen karaoke stage';
  }, [lyricsState]);

  const getRatioFromPointer = (clientX: number): number => {
    const el = scrubberRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canControl || duration <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSeek(true);
    setDragRatio(getRatioFromPointer(e.clientX));
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    setDragRatio(getRatioFromPointer(e.clientX));
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    const ratio = getRatioFromPointer(e.clientX);
    setIsDraggingSeek(false);
    if (duration > 0) {
      onSeek(ratio * duration);
    }
  };

  const handleHeroPlayClick = () => {
    if (hasActiveTrack) {
      onTogglePlay();
    } else {
      onSelectTrack(displayTrack);
    }
  };

  const sourceStreamLabel =
    activeSourceId === 'youtube_iframe' ? 'YouTube Audio Stream' : 'Chrome Extension Stream';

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

              <span className={`ym-sync-pill ${snapshot.connected ? 'is-connected' : ''}`}>
                <span className="ym-sync-pill-dot" />
                <span>
                  {snapshot.connected
                    ? 'YouTube Live Sync Active'
                    : activeSourceId === 'youtube_iframe'
                      ? 'Built-in YouTube Ready'
                      : 'Extension Standby'}
                </span>
              </span>

              <span className="ym-quality-pill">
                <Sparkles size={12} />
                <span>Stereo Master • Live Lyrics</span>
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

          {/* Main 12-Col Hero Grid: Track Stage + Live Frequency Stage */}
          <div className="ym-live-hero-grid">
            {/* Left 7 Cols: Vinyl Sleeve + Track Info + Live Lyric Quote */}
            <div className="ym-live-track-col">
              <div className="ym-live-art-compose">
                <div className={`ym-live-vinyl ${isPlaying ? 'is-spinning' : ''}`} aria-hidden="true">
                  <div className="ym-live-vinyl-grooves" />
                  <div className="ym-live-vinyl-label">
                    <div className="ym-live-vinyl-hole" />
                  </div>
                </div>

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
                  {displayTrack.album && (
                    <span className="ym-live-cover-tag">{displayTrack.album}</span>
                  )}
                </div>
              </div>

              <div className="ym-live-track-info">
                <div className="ym-live-track-eyebrow">
                  <span className="ym-live-source-tag">
                    {activeSourceId === 'youtube_iframe' ? 'YOUTUBE MUSIC' : 'STUDIO SYNC'}
                  </span>
                  <span className="ym-live-master-note">• Stereo Master</span>
                </div>

                <h1 className="ym-live-title" title={displayTrack.title}>
                  {displayTrack.title}
                </h1>
                <p className="ym-live-artist" title={displayTrack.artist}>
                  {displayTrack.artist}
                </p>

                <button
                  type="button"
                  className="ym-live-lyric-quote"
                  onClick={onOpenFullscreen}
                  title="Open full-screen synchronized lyrics"
                >
                  <Quote size={16} className="ym-live-quote-icon" />
                  <div className="ym-live-quote-body">
                    <span className="ym-live-quote-text">
                      {activeLyricLine
                        ? `"${activeLyricLine}"`
                        : hasActiveTrack
                          ? 'Synchronized lyrics ready for this track'
                          : 'Select a song below to start live synchronized lyrics'}
                    </span>
                    <span className="ym-live-quote-sub">{lyricQuoteSub}</span>
                  </div>
                </button>
              </div>
            </div>

            {/* Right 5 Cols: Live Frequency Stage */}
            <div className="ym-live-freq-card">
              <div className="ym-live-freq-head">
                <div className="ym-live-freq-title">
                  <AudioLines size={15} className="ym-accent-icon" />
                  <span>LIVE FREQUENCY STAGE</span>
                </div>
                <span className="ym-live-freq-rate">96.0 kHz / 24b</span>
              </div>

              <div className={`ym-live-eq ${isPlaying ? 'is-animating' : ''}`}>
                {EQ_BARS.map((bar, idx) => (
                  <span
                    key={idx}
                    className={`ym-live-eq-bar ${bar.tone}`}
                    style={
                      {
                        '--eq-delay': bar.delay,
                        '--eq-dur': bar.duration,
                        height: isPlaying ? undefined : `${bar.rest}%`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>

              <div className="ym-live-freq-foot">
                <span className="ym-live-freq-stream">
                  <span className="ym-live-freq-dot" />
                  <span>{sourceStreamLabel}</span>
                </span>
                <span>
                  {isLoading
                    ? 'Buffering stream...'
                    : isPlaying
                      ? 'Buffer: 100% Loaded'
                      : hasActiveTrack
                        ? 'Stream Paused'
                        : 'Ready'}
                </span>
              </div>
            </div>
          </div>

          {/* Scrubber & Transport Controls */}
          <div className="ym-live-transport">
            <div className="ym-live-scrubber-row">
              <span className="ym-live-time is-current">{formatTime(currentTime)}</span>
              <div
                ref={scrubberRef}
                className={`ym-live-scrubber ${canControl && duration > 0 ? 'is-interactive' : ''}`}
                onPointerDown={handleScrubDown}
                onPointerMove={handleScrubMove}
                onPointerUp={handleScrubUp}
                role="slider"
                aria-label="Playback progress"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTime)}
              >
                <div className="ym-live-scrubber-fill" style={{ width: `${displayRatio * 100}%` }}>
                  <span className="ym-live-scrubber-thumb" />
                </div>
              </div>
              <span className="ym-live-time">{formatTime(duration)}</span>
            </div>

            <div className="ym-live-controls-row">
              <div className="ym-live-controls-side">
                <button
                  type="button"
                  className="ym-live-icon-btn"
                  onClick={onToggleQueue}
                  title="Up Next Queue"
                  aria-label="Toggle queue"
                >
                  <ListMusic size={18} />
                </button>
                <button
                  type="button"
                  className={`ym-live-icon-btn ${isLiked ? 'is-liked' : ''}`}
                  onClick={onToggleLike}
                  title={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  aria-label="Like song"
                >
                  <Heart size={18} fill={isLiked ? 'currentColor' : 'none'} />
                </button>
              </div>

              <div className="ym-live-controls-center">
                <button
                  type="button"
                  className="ym-live-skip-btn"
                  onClick={onPrev}
                  disabled={!canControl}
                  title="Previous track"
                  aria-label="Previous track"
                >
                  <SkipBack size={20} />
                </button>
                <button
                  type="button"
                  className="ym-live-play-btn"
                  onClick={handleHeroPlayClick}
                  title={isPlaying ? 'Pause' : 'Play'}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isLoading ? (
                    <Loader2 size={24} className="ym-spin" />
                  ) : isPlaying ? (
                    <Pause size={24} fill="currentColor" />
                  ) : (
                    <Play size={24} fill="currentColor" style={{ marginLeft: 2 }} />
                  )}
                </button>
                <button
                  type="button"
                  className="ym-live-skip-btn"
                  onClick={onNext}
                  disabled={!canControl}
                  title="Next track"
                  aria-label="Next track"
                >
                  <SkipForward size={20} />
                </button>
              </div>

              <div className="ym-live-controls-side is-right">
                <button
                  type="button"
                  className="ym-live-icon-btn"
                  onClick={onToggleMute}
                  title={snapshot.isMuted ? 'Unmute' : 'Mute'}
                  aria-label={snapshot.isMuted ? 'Unmute' : 'Mute'}
                >
                  {snapshot.isMuted || snapshot.volume === 0 ? (
                    <VolumeX size={18} />
                  ) : (
                    <Volume2 size={18} />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={snapshot.isMuted ? 0 : snapshot.volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="ym-live-volume-slider"
                  aria-label="Volume"
                />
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
