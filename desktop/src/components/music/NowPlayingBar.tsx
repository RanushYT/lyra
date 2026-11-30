import React, { useRef, useState } from 'react';
import {
  Heart,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  ListMusic,
  Mic2,
  Music2,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import type { PlaybackSnapshot } from '../../services/playback/PlaybackSource';
import type { MusicTrackItem } from '../../types/music';

interface NowPlayingBarProps {
  snapshot: PlaybackSnapshot;
  previewTrack: MusicTrackItem;
  isLiked: boolean;
  overlayVisible: boolean;
  queueOpen: boolean;
  errorBanner: string | null;
  onDismissError: () => void;
  onToggleLike: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleQueue: () => void;
  onToggleLyricsOverlay: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const NowPlayingBar: React.FC<NowPlayingBarProps> = ({
  snapshot,
  previewTrack,
  isLiked,
  overlayVisible,
  queueOpen,
  errorBanner,
  onDismissError,
  onToggleLike,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleQueue,
  onToggleLyricsOverlay,
}) => {
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const hasActiveTrack = snapshot.metadata !== null;
  const isPlaying = snapshot.status === 'playing';
  const isLoading = snapshot.status === 'loading' || snapshot.status === 'buffering';
  const canControl = snapshot.connected || hasActiveTrack;

  const title = snapshot.metadata?.title ?? previewTrack.title;
  const artist = snapshot.metadata
    ? snapshot.metadata.artist
    : `${previewTrack.artist} · Sample Preview`;
  const artwork = snapshot.metadata?.artwork;
  const duration = snapshot.metadata ? snapshot.duration : previewTrack.durationSec;
  const currentTime = hasActiveTrack ? snapshot.currentTime : 0;

  const rawRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const displayRatio = isDraggingSeek ? dragRatio : rawRatio;

  const getRatioFromPointer = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canControl || duration <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSeek(true);
    setDragRatio(getRatioFromPointer(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    setDragRatio(getRatioFromPointer(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    const ratio = getRatioFromPointer(e.clientX);
    setIsDraggingSeek(false);
    if (duration > 0) {
      onSeek(ratio * duration);
    }
  };

  const effectiveError = errorBanner || snapshot.errorMessage;

  return (
    <footer className="ym-player-bar">
      {effectiveError && (
        <div className="ym-player-error-banner" role="alert">
          <AlertCircle size={13} />
          <span>{effectiveError}</span>
          <button onClick={onDismissError} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Draggable Progress Bar */}
      <div
        ref={trackRef}
        className={`ym-player-progress-track ${canControl && duration > 0 ? 'is-interactive' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        role="slider"
        aria-label="Playback progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
      >
        <div className="ym-player-progress-fill" style={{ width: `${displayRatio * 100}%` }}>
          {canControl && duration > 0 && <span className="ym-player-progress-thumb" />}
        </div>
      </div>

      <div className="ym-player-grid">
        {/* LEFT: Artwork, Title, Artist, Like */}
        <div className="ym-player-left">
          <div
            className="ym-player-art"
            style={!artwork ? { background: previewTrack.artworkGradient } : undefined}
          >
            {artwork ? <img src={artwork} alt={title} /> : <Music2 size={18} />}
          </div>

          <div className="ym-player-meta">
            <div className="ym-player-title" title={title}>
              {title}
            </div>
            <div className="ym-player-artist" title={artist}>
              {artist}
            </div>
          </div>

          <button
            className={`ym-player-icon-btn ${isLiked ? 'is-liked' : ''}`}
            onClick={onToggleLike}
            title={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
            aria-label="Like song"
          >
            <Heart size={16} fill={isLiked ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* CENTER: Transport Controls + Time */}
        <div className="ym-player-center">
          <div className="ym-player-transport">
            <button
              className="ym-player-icon-btn"
              onClick={onPrev}
              disabled={!canControl}
              title={canControl ? 'Previous track' : 'No active playback source'}
              aria-label="Previous track"
            >
              <SkipBack size={18} fill="currentColor" />
            </button>

            <button
              className="ym-player-play-btn"
              onClick={onTogglePlay}
              disabled={!canControl}
              title={
                !canControl
                  ? 'Connect YouTube Music or select a source'
                  : isLoading
                    ? 'Buffering...'
                    : isPlaying
                      ? 'Pause'
                      : 'Play'
              }
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <Loader2 size={18} className="lyra-spin" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>

            <button
              className="ym-player-icon-btn"
              onClick={onNext}
              disabled={!canControl}
              title={canControl ? 'Next track' : 'No active playback source'}
              aria-label="Next track"
            >
              <SkipForward size={18} fill="currentColor" />
            </button>
          </div>

          <div className="ym-player-times">
            <span>
              {formatTime(isDraggingSeek ? dragRatio * duration : currentTime)}
            </span>
            <span className="ym-player-time-sep">/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* RIGHT: Volume, Mute, Queue, Lyrics */}
        <div className="ym-player-right">
          <div className="ym-player-volume">
            <button
              className="ym-player-icon-btn"
              onClick={onToggleMute}
              disabled={!canControl}
              title={canControl ? (snapshot.isMuted ? 'Unmute' : 'Mute') : 'Volume'}
              aria-label={snapshot.isMuted ? 'Unmute' : 'Mute'}
            >
              {snapshot.isMuted || snapshot.volume === 0 ? (
                <VolumeX size={17} />
              ) : (
                <Volume2 size={17} />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={snapshot.isMuted ? 0 : snapshot.volume}
              disabled={!canControl}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Volume"
            />
          </div>

          <button
            className={`ym-player-icon-btn ${queueOpen ? 'is-active' : ''}`}
            onClick={onToggleQueue}
            title="Toggle Queue"
            aria-label="Queue"
          >
            <ListMusic size={17} />
          </button>

          <button
            className={`ym-player-icon-btn ${overlayVisible ? 'is-active' : ''}`}
            onClick={onToggleLyricsOverlay}
            title={overlayVisible ? 'Hide Lyrics Overlay' : 'Show Lyrics Overlay'}
            aria-label="Lyrics overlay"
          >
            <Mic2 size={17} />
          </button>
        </div>
      </div>
    </footer>
  );
};

export default NowPlayingBar;
