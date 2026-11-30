import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, type MotionStyle } from 'framer-motion';
import {
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Menu,
  ChevronDown,
  Lock,
  Unlock,
  Power,
  RotateCw,
  ListMusic,
  Layers,
  Maximize2,
  Search,
} from 'lucide-react';
import Word from './Word';
import LyricsSearchModal from './LyricsSearchModal';
import { usePlayback } from '../hooks/usePlayback';
import { useSettings } from '../hooks/useSettings';
import { mockWords, MOCK_LINE_DURATION } from '../data/mockLyrics';
import type { LyricLine, LyricWord } from '../services/lyrics/LyricsProvider';
import type { DisplayMode, LyraSettings } from '../types/settings';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(255, 255, 255, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildOverlaySurfaceStyle(settings: LyraSettings): MotionStyle {
  const { backgroundMode, backgroundColor, opacity, blur, height } = settings;
  const radius = height < 230 ? '24px' : '32px';

  if (backgroundMode === 'transparent') {
    return {
      borderRadius: radius,
      background: 'transparent',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      borderColor: 'transparent',
      boxShadow: 'none',
    };
  }

  if (backgroundMode === 'dark_solid') {
    return {
      borderRadius: radius,
      background: `rgba(20, 22, 28, ${opacity})`,
      backdropFilter: blur > 0 ? `blur(${blur}px)` : 'none',
      WebkitBackdropFilter: blur > 0 ? `blur(${blur}px)` : 'none',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      color: '#f8fafc',
    };
  }

  if (backgroundMode === 'custom') {
    return {
      borderRadius: radius,
      background: hexToRgba(backgroundColor, opacity),
      backdropFilter: blur > 0 ? `blur(${blur}px) saturate(1.2)` : 'none',
      WebkitBackdropFilter: blur > 0 ? `blur(${blur}px) saturate(1.2)` : 'none',
    };
  }

  // Breeze light glassmorphism (default)
  return {
    borderRadius: radius,
    backgroundColor: `rgba(255, 255, 255, ${opacity})`,
    backgroundImage:
      'radial-gradient(at 0% 0%, rgba(244, 76, 38, 0.05) 0px, transparent 50%), radial-gradient(at 100% 100%, rgba(226, 228, 231, 0.5) 0px, transparent 50%)',
    backdropFilter: `blur(${blur}px) saturate(1.25)`,
    WebkitBackdropFilter: `blur(${blur}px) saturate(1.25)`,
  };
}

function findActiveLineIndex(
  lines: LyricLine[],
  currentTimeMs: number,
  syncLevel: string,
): number {
  if (lines.length === 0) return -1;
  if (syncLevel === 'plain') return 0;

  for (let i = lines.length - 1; i >= 0; i--) {
    if (currentTimeMs >= lines[i].start) {
      return i;
    }
  }
  return 0;
}

function findActiveWordIndex(words: LyricWord[], currentTimeMs: number): number {
  for (let i = words.length - 1; i >= 0; i--) {
    if (currentTimeMs >= words[i].start) {
      return i;
    }
  }
  return -1;
}

const EqualizerIndicator: React.FC<{ isPaused: boolean; accentColor: string }> = ({
  isPaused,
  accentColor,
}) => (
  <div className="breeze-eq" aria-label={isPaused ? 'Paused' : 'Playing'}>
    {[0, 1, 2, 3].map((i) => (
      <motion.span
        key={i}
        className="breeze-eq-bar"
        style={{ backgroundColor: accentColor }}
        animate={isPaused ? { height: 4 } : { height: [5, 13, 6, 11, 5] }}
        transition={
          isPaused
            ? { duration: 0.2 }
            : {
                duration: 0.75,
                repeat: Infinity,
                delay: i * 0.14,
                ease: 'easeInOut',
              }
        }
      />
    ))}
  </div>
);

const LyricsOverlay: React.FC = () => {
  const {
    currentTime,
    isPaused,
    duration,
    song,
    volume,
    isMuted,
    connectionStatus,
    isLive,
    lyricsState,
    togglePause,
    seekTo,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    retryLyrics,
    searchLyrics,
    selectLyrics,
  } = usePlayback();

  const { settings, updateSettings, openSettings } = useSettings();
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [showInfoPopover, setShowInfoPopover] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const currentTimeMs = currentTime * 1000;
  const syncedTimeMs = Math.max(0, currentTimeMs + (settings.lyricsOffsetMs || 0));
  const isDark = settings.backgroundMode === 'dark_solid';
  const accent = settings.accentColor || '#F44C26';

  const activeMockIndex = useMemo(() => {
    if (isLive) return -1;
    for (let i = mockWords.length - 1; i >= 0; i--) {
      if (currentTime >= mockWords[i].start) return i;
    }
    return -1;
  }, [currentTime, isLive]);

  const liveLines = lyricsState.lyrics?.lines ?? [];
  const liveSyncLevel = lyricsState.lyrics?.syncLevel ?? 'plain';

  const activeLineIndex = useMemo(() => {
    if (!isLive || !lyricsState.lyrics) return -1;
    return findActiveLineIndex(liveLines, syncedTimeMs, liveSyncLevel);
  }, [isLive, lyricsState.lyrics, liveLines, syncedTimeMs, liveSyncLevel]);

  const currentLiveLine = activeLineIndex >= 0 ? liveLines[activeLineIndex] : null;

  const activeWordIndex = useMemo(() => {
    if (!currentLiveLine?.words || currentLiveLine.words.length === 0) return -1;
    if (liveSyncLevel !== 'word' && liveSyncLevel !== 'syllable') return -1;
    return findActiveWordIndex(currentLiveLine.words, syncedTimeMs);
  }, [currentLiveLine, liveSyncLevel, syncedTimeMs]);

  const effectiveDuration = isLive ? duration : MOCK_LINE_DURATION;
  const rawProgress =
    effectiveDuration > 0 ? Math.min(currentTime / effectiveDuration, 1) : 0;
  const displayProgress = isDraggingSeek ? dragProgress : rawProgress;

  const computeRatioFromPointer = (clientX: number): number => {
    const el = progressBarRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleSeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = computeRatioFromPointer(e.clientX);
    setIsDraggingSeek(true);
    setDragProgress(ratio);
  };

  const handleSeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    setDragProgress(computeRatioFromPointer(e.clientX));
  };

  const handleSeekPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    const ratio = computeRatioFromPointer(e.clientX);
    setIsDraggingSeek(false);
    if (effectiveDuration > 0) {
      seekTo(ratio * effectiveDuration);
    }
  };

  const cycleDisplayMode = () => {
    const order: DisplayMode[] = ['expanded', 'compact', 'karaoke'];
    const idx = order.indexOf(settings.displayMode);
    updateSettings({ displayMode: order[(idx + 1) % order.length] });
  };

  const toggleCompactExpand = () => {
    updateSettings({
      displayMode: settings.displayMode === 'compact' ? 'expanded' : 'compact',
    });
  };

  const handleCloseOrHide = () => {
    if (settings.minimizeToTray) {
      updateSettings({ visible: false });
    } else {
      window.lyraAPI?.quit();
    }
  };

  const activeWordColor = settings.activeWordColor || '#F44C26';
  const baseInkColor = isDark ? '#F8FAFC' : settings.inactiveWordColor || '#181A1C';
  const mutedInkColor = isDark ? 'rgba(203, 213, 225, 0.55)' : '#66686D';

  const renderLine = (line: LyricLine, role: 'past1' | 'active' | 'next1' | 'next2') => {
    const isCurrent = role === 'active';

    if (
      isCurrent &&
      (liveSyncLevel === 'word' || liveSyncLevel === 'syllable') &&
      line.words &&
      line.words.length > 0
    ) {
      return (
        <div className="lyra-words-row">
          {line.words.map((w, idx) => (
            <Word
              key={`${line.id}-${idx}`}
              text={w.text}
              isActive={idx === activeWordIndex}
              isPast={idx < activeWordIndex}
              animationStyle={settings.animationStyle}
              activeColor={activeWordColor}
              inactiveColor={baseInkColor}
              accentColor={accent}
              textGlow={settings.textGlow}
              fontWeight={settings.fontWeight}
              isPaused={isPaused}
            />
          ))}
        </div>
      );
    }

    const color = isCurrent
      ? activeWordColor
      : role === 'next1'
        ? baseInkColor
        : mutedInkColor;

    return (
      <span
        className={`breeze-lyric-line breeze-lyric-line--${role}`}
        style={{
          color,
          textShadow:
            isCurrent && settings.textGlow
              ? `0 0 16px ${accent}59`
              : 'none',
        }}
      >
        {line.text}
      </span>
    );
  };

  const renderLyricsSection = () => {
    if (!isLive) {
      return (
        <div className="breeze-lyrics-stream">
          <div className="breeze-line-slot breeze-line-slot--past1">
            <span className="breeze-lyric-line" style={{ color: mutedInkColor }}>
              Gotta make you understand
            </span>
          </div>
          <div className="breeze-line-slot breeze-line-slot--active">
            <div className="lyra-words-row">
              {mockWords.map((word, index) => (
                <Word
                  key={index}
                  text={word.text}
                  isActive={index === activeMockIndex}
                  isPast={index < activeMockIndex}
                  animationStyle={settings.animationStyle}
                  activeColor={activeWordColor}
                  inactiveColor={baseInkColor}
                  accentColor={accent}
                  textGlow={settings.textGlow}
                  fontWeight={settings.fontWeight}
                  isPaused={isPaused}
                />
              ))}
            </div>
          </div>
          <div className="breeze-line-slot breeze-line-slot--next1">
            <span className="breeze-lyric-line" style={{ color: baseInkColor }}>
              Never gonna let you down
            </span>
          </div>
          <div className="breeze-line-slot breeze-line-slot--next2">
            <span className="breeze-lyric-line" style={{ color: mutedInkColor }}>
              Never gonna run around and desert you
            </span>
          </div>
        </div>
      );
    }

    switch (lyricsState.state) {
      case 'searching':
        return <span className="breeze-status-msg">Searching for lyrics...</span>;

      case 'retrying':
        return (
          <span className="breeze-status-msg">
            {lyricsState.message || 'Retrying...'}
          </span>
        );

      case 'instrumental':
        return <span className="breeze-status-msg">Instrumental track</span>;

      case 'not_found':
      case 'unavailable': {
        const label =
          lyricsState.state === 'unavailable'
            ? 'Lyrics provider unavailable'
            : 'Lyrics not found';
        return (
          <div className="breeze-status-action">
            <span className="breeze-status-msg">{label}</span>
            <button
              className="breeze-retry-btn"
              onClick={retryLyrics}
              style={{ borderColor: `${accent}55`, color: accent }}
            >
              <RotateCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        );
      }

      case 'found': {
        if (!currentLiveLine && liveLines.length === 0) {
          return <span className="breeze-status-msg">Lyrics found</span>;
        }

        if (liveSyncLevel === 'plain') {
          return (
            <div className="breeze-lyrics-stream breeze-lyrics-stream--plain" aria-label="Plain lyrics">
              {liveLines.map((line) => (
                <div key={line.id} className="breeze-line-slot breeze-line-slot--plain">
                  <span style={{ color: baseInkColor }}>{line.text || '\u00A0'}</span>
                </div>
              ))}
            </div>
          );
        }

        if (!currentLiveLine) {
          return <span className="breeze-status-msg">Lyrics found</span>;
        }

        if (settings.displayMode === 'compact' || settings.displayMode === 'karaoke') {
          return (
            <AnimatePresence mode="wait">
              <motion.div
                key={currentLiveLine.id}
                className="breeze-line-slot breeze-line-slot--active"
                initial={settings.animationStyle === 'none' ? false : { opacity: 0.4, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={settings.animationStyle === 'none' ? undefined : { opacity: 0.3, y: -5 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {renderLine(currentLiveLine, 'active')}
              </motion.div>
            </AnimatePresence>
          );
        }

        const slots: Array<{ offset: number; role: 'past1' | 'active' | 'next1' | 'next2' }> = [
          { offset: -1, role: 'past1' },
          { offset: 0, role: 'active' },
          { offset: 1, role: 'next1' },
          { offset: 2, role: 'next2' },
        ];

        return (
          <div className="breeze-lyrics-stream">
            {slots.map(({ offset, role }) => {
              const idx = activeLineIndex + offset;
              const line = idx >= 0 && idx < liveLines.length ? liveLines[idx] : null;
              return (
                <div
                  key={`${role}-${line?.id ?? 'empty'}`}
                  className={`breeze-line-slot breeze-line-slot--${role}`}
                  onClick={() => {
                    if (line && line.start > 0) {
                      seekTo(line.start / 1000);
                    }
                  }}
                >
                  {line ? renderLine(line, role) : <span>&nbsp;</span>}
                </div>
              );
            })}
          </div>
        );
      }

      case 'idle':
      default:
        return <span className="breeze-status-msg">Searching for lyrics...</span>;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className={`breeze-card lyra-mode--${settings.displayMode} ${
        settings.locked ? 'lyra-overlay--locked' : ''
      } ${isDark ? 'breeze-card--dark' : ''}`}
      style={{
        ...buildOverlaySurfaceStyle(settings),
        fontFamily: settings.fontFamily,
      }}
    >
      {/* Top subtle window drag pill */}
      <div className="breeze-drag-pill" aria-hidden="true" />

      {/* ── Header (AppBar) ───────────────────────────────── */}
      <header className="breeze-header">
        {/* Left: Music Identity Icon */}
        <div className="breeze-header-left">
          <button
            className="breeze-music-badge"
            onClick={cycleDisplayMode}
            title={`Display mode: ${settings.displayMode}`}
            aria-label="Music Track Icon"
          >
            <Music2 size={18} style={{ color: accent }} />
          </button>
        </div>

        {/* Center: Title + Expand Chevron + Artist + Equalizer */}
        <div className="breeze-header-center">
          <div className="breeze-title-row">
            <h1 className="breeze-song-title" title={song.title}>
              {song.title}
            </h1>
            <button
              className="breeze-chevron-btn"
              onClick={toggleCompactExpand}
              title={
                settings.displayMode === 'compact'
                  ? 'Expand lyrics view'
                  : 'Collapse to compact view'
              }
              aria-label="Toggle compact or expanded view"
            >
              <ChevronDown
                size={17}
                className={settings.displayMode === 'compact' ? 'is-rotated' : ''}
              />
            </button>
          </div>
          <p className="breeze-song-artist" title={song.artist}>
            {song.artist}
          </p>
          <EqualizerIndicator isPaused={isPaused} accentColor={accent} />
        </div>

        {/* Right: Lock/Pin, Power/Hide, Menu/Settings */}
        <nav className="breeze-header-right" aria-label="Window controls">
          <button
            className={`breeze-nav-btn ${settings.locked ? 'is-active' : ''}`}
            onClick={() => updateSettings({ locked: !settings.locked })}
            title={settings.locked ? 'Unlock overlay position' : 'Lock overlay position'}
            aria-label={settings.locked ? 'Unlock position' : 'Lock position'}
          >
            {settings.locked ? <Lock size={16} /> : <Unlock size={16} />}
          </button>
          <button
            className="breeze-nav-btn"
            onClick={() => void window.lyraAPI?.toggleFullscreen(true)}
            title="Full-Screen Player"
            aria-label="Full-Screen Player"
          >
            <Maximize2 size={15} />
          </button>
          <button
            className="breeze-nav-btn"
            onClick={handleCloseOrHide}
            title={settings.minimizeToTray ? 'Hide to tray' : 'Quit Lyra'}
            aria-label={settings.minimizeToTray ? 'Hide overlay' : 'Quit Lyra'}
          >
            <Power size={16} />
          </button>
          <button
            className="breeze-nav-btn"
            onClick={openSettings}
            title="Open Lyra Settings"
            aria-label="More options"
          >
            <Menu size={17} />
          </button>
        </nav>
      </header>

      {/* ── Lyrics Stream ─────────────────────────────────── */}
      <section
        className="breeze-lyrics-section"
        style={{
          fontSize:
            settings.displayMode === 'karaoke'
              ? `${Math.round(settings.fontSize * 1.15)}px`
              : `${settings.fontSize}px`,
          fontWeight: settings.fontWeight,
          letterSpacing: `${settings.letterSpacing}px`,
          textAlign: settings.textAlign,
        }}
        aria-label="Synced Lyrics"
      >
        {renderLyricsSection()}
      </section>

      {/* ── Playback Section (Scrubber + Transport) ───────── */}
      <footer className="breeze-footer">
        {/* Scrubber & Timestamps */}
        <div className="breeze-scrubber-wrap">
          <div
            ref={progressBarRef}
            className="breeze-scrubber-track"
            onPointerDown={handleSeekPointerDown}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={handleSeekPointerUp}
            role="slider"
            aria-label="Playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
          >
            <div
              className="breeze-scrubber-fill"
              style={{ width: `${displayProgress * 100}%`, backgroundColor: accent }}
            >
              <span
                className="breeze-scrubber-thumb"
                style={{ borderColor: accent }}
              />
            </div>
          </div>
          <div className="breeze-time-row">
            <span>
              {formatTime(isDraggingSeek ? dragProgress * effectiveDuration : currentTime)}
            </span>
            <span>{formatTime(effectiveDuration)}</span>
          </div>
        </div>

        {/* Transport & Accessory Controls */}
        <div className="breeze-controls-row">
          <button
            className="breeze-accessory-btn"
            onClick={cycleDisplayMode}
            title={`Display mode: ${settings.displayMode} (click to switch)`}
            aria-label="Toggle display mode"
          >
            <Layers size={18} />
          </button>

          <div className="breeze-transport">
            <button
              className="breeze-skip-btn"
              onClick={prevTrack}
              disabled={!isLive}
              title={isLive ? 'Previous track' : 'Connect YouTube Music to skip'}
              aria-label="Previous Track"
            >
              <SkipBack size={21} fill="currentColor" />
            </button>

            <button
              className="breeze-play-btn"
              onClick={togglePause}
              style={{
                backgroundColor: accent,
                boxShadow: `0 8px 22px ${accent}48`,
              }}
              title={isPaused ? 'Play' : 'Pause'}
              aria-label={isPaused ? 'Play playback' : 'Pause playback'}
            >
              {isPaused ? (
                <Play size={24} fill="currentColor" style={{ marginLeft: 2 }} />
              ) : (
                <Pause size={24} fill="currentColor" />
              )}
            </button>

            <button
              className="breeze-skip-btn"
              onClick={nextTrack}
              disabled={!isLive}
              title={isLive ? 'Next track' : 'Connect YouTube Music to skip'}
              aria-label="Next Track"
            >
              <SkipForward size={21} fill="currentColor" />
            </button>
          </div>

          <div className="breeze-right-accessories">
            <button
              className="breeze-accessory-btn"
              onClick={retryLyrics}
              disabled={!isLive}
              title={isLive ? 'Refresh lyrics (re-fetch)' : 'Refresh (connect YouTube Music)'}
              aria-label="Refresh lyrics"
            >
              <RotateCw size={16} />
            </button>

            <button
              className="breeze-accessory-btn"
              onClick={() => setShowSearchModal(true)}
              disabled={!isLive}
              title={isLive ? 'Search lyrics manually' : 'Search (connect YouTube Music)'}
              aria-label="Search lyrics manually"
            >
              <Search size={16} />
            </button>

            <div
              className="breeze-popover-wrap"
              onMouseEnter={() => isLive && setShowVolumeSlider(true)}
              onMouseLeave={() => setShowVolumeSlider(false)}
            >
              {showVolumeSlider && isLive && (
                <div className="breeze-popover breeze-volume-popover">
                  <button
                    className="breeze-mute-mini-btn"
                    onClick={toggleMute}
                    title={isMuted ? 'Unmute' : 'Mute'}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    style={{ accentColor: accent }}
                    aria-label="Volume"
                  />
                </div>
              )}
              <button
                className="breeze-accessory-btn"
                onClick={() => (isLive ? setShowVolumeSlider((v) => !v) : undefined)}
                disabled={!isLive}
                title={isLive ? 'Adjust volume' : 'Volume (connect YouTube Music)'}
                aria-label="Volume"
              >
                {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
            </div>

            <div className="breeze-popover-wrap">
              {showInfoPopover && (
                <div className="breeze-popover breeze-sync-popover">
                  <div className="breeze-sync-status">
                    <span
                      className={`lyra-conn-dot lyra-conn-dot--${connectionStatus.toLowerCase()}`}
                    />
                    <span>
                      {connectionStatus}
                      {isLive && lyricsState.lyrics?.attribution
                        ? ` · ${lyricsState.lyrics.attribution} (${lyricsState.lyrics.syncLevel})`
                        : ''}
                    </span>
                  </div>
                  <div className="breeze-sync-offset-row">
                    <span className="breeze-sync-label">Lyrics Sync</span>
                    <div className="breeze-sync-btns">
                      <button
                        className="breeze-offset-btn"
                        onClick={() =>
                          updateSettings({ lyricsOffsetMs: (settings.lyricsOffsetMs || 0) - 500 })
                        }
                        title="Delay lyrics by 0.5s"
                      >
                        -0.5s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() =>
                          updateSettings({ lyricsOffsetMs: (settings.lyricsOffsetMs || 0) - 100 })
                        }
                        title="Delay lyrics by 0.1s"
                      >
                        -0.1s
                      </button>
                      <button
                        className="breeze-offset-value"
                        onClick={() => updateSettings({ lyricsOffsetMs: 0 })}
                        title="Click to reset sync offset to 0.0s"
                      >
                        {settings.lyricsOffsetMs > 0 ? '+' : ''}
                        {((settings.lyricsOffsetMs || 0) / 1000).toFixed(1)}s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() =>
                          updateSettings({ lyricsOffsetMs: (settings.lyricsOffsetMs || 0) + 100 })
                        }
                        title="Advance lyrics by 0.1s"
                      >
                        +0.1s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() =>
                          updateSettings({ lyricsOffsetMs: (settings.lyricsOffsetMs || 0) + 500 })
                        }
                        title="Advance lyrics by 0.5s"
                      >
                        +0.5s
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <button
                className={`breeze-accessory-btn ${
                  settings.lyricsOffsetMs !== 0 ? 'is-offset-active' : ''
                }`}
                onClick={() => setShowInfoPopover((v) => !v)}
                title="Lyrics sync offset & provider status"
                aria-label="Sync offset and provider info"
              >
                <ListMusic size={18} />
              </button>
            </div>
          </div>
        </div>
      </footer>

      <LyricsSearchModal
        isOpen={showSearchModal}
        initialTitle={song.title}
        initialArtist={song.artist}
        accentColor={accent}
        onClose={() => setShowSearchModal(false)}
        onSearch={searchLyrics}
        onSelect={selectLyrics}
      />
    </motion.div>
  );
};

export default LyricsOverlay;
