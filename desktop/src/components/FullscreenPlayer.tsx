import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
  Moon,
  Sun,
  MoreHorizontal,
  Music2,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Volume2,
  VolumeX,
  ListMusic,
  RotateCw,
  RotateCcw,
  ImagePlus,
  Bookmark,
  BookmarkCheck,
  Search,
  Copy,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import Word from './Word';
import LyricsSearchModal from './LyricsSearchModal';
import AtmosphereBackdrop from './AtmosphereBackdrop';
import { usePlayback } from '../hooks/usePlayback';
import { useSettings } from '../hooks/useSettings';
import type { LyricLine, LyricWord } from '../services/lyrics/LyricsProvider';

type FullscreenLyricMode = 'standard' | 'kinetic' | 'focus' | 'poster';
const MODE_STORAGE_KEY = 'lyra:fullscreen:lyric_mode:v1';
const BG_STORAGE_KEY = 'lyra:fullscreen:custom_bg:v1';

const KINETIC_SLOTS: Array<{
  offset: number;
  style: Pick<React.CSSProperties, 'top' | 'bottom' | 'left' | 'right'>;
  rotate: number;
  showTime?: boolean;
  showDot?: 'left' | 'right';
}> = [
  { offset: -2, style: { top: '14%', left: '8%' }, rotate: -1.5, showTime: true },
  { offset: -1, style: { top: '18%', right: '9%' }, rotate: 1.2 },
  { offset: 1, style: { top: '48%', right: '6%' }, rotate: -0.8, showDot: 'left' },
  { offset: 2, style: { bottom: '18%', left: '9%' }, rotate: 1.1 },
  { offset: 3, style: { bottom: '16%', right: '11%' }, rotate: -1.4, showDot: 'right' },
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function findActiveLineIndex(lines: LyricLine[], currentTimeMs: number, syncLevel: string): number {
  if (lines.length === 0) return -1;
  if (syncLevel === 'plain') return 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (currentTimeMs >= lines[i].start) return i;
  }
  return 0;
}

function findActiveWordIndex(words: LyricWord[], currentTimeMs: number): number {
  for (let i = words.length - 1; i >= 0; i--) {
    if (currentTimeMs >= words[i].start) return i;
  }
  return -1;
}

const FullscreenPlayer: React.FC = () => {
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
    saveCurrentLyrics,
    setSongOffset,
  } = usePlayback();

  const { settings, updateSettings, openSettings } = useSettings();
  const [showSyncPopover, setShowSyncPopover] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const [showTopBar, setShowTopBar] = useState(false);
  const [showBottomBar, setShowBottomBar] = useState(false);
  const [isWindowed, setIsWindowed] = useState(false);
  const [lyricMode, setLyricMode] = useState<FullscreenLyricMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (
        saved === 'standard' ||
        saved === 'kinetic' ||
        saved === 'focus' ||
        saved === 'poster'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'standard';
  });
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const [customBg, setCustomBg] = useState<string | null>(() => {
    try {
      return localStorage.getItem(BG_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const handleSelectCustomBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomBg(reader.result);
        try {
          localStorage.setItem(BG_STORAGE_KEY, reader.result);
          window.dispatchEvent(new CustomEvent('lyra:custom-bg-changed', { detail: reader.result }));
        } catch {
          // Image may exceed localStorage quota; keep in session memory
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetCustomBg = () => {
    setCustomBg(null);
    try {
      localStorage.removeItem(BG_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('lyra:custom-bg-changed', { detail: null }));
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === BG_STORAGE_KEY) {
        setCustomBg(e.newValue);
      }
    };
    const onCustomBg = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail;
      setCustomBg(detail ?? null);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('lyra:custom-bg-changed', onCustomBg);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('lyra:custom-bg-changed', onCustomBg);
    };
  }, []);

  const selectLyricMode = (mode: FullscreenLyricMode) => {
    setLyricMode(mode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const y = e.clientY;
    const h = window.innerHeight;
    setShowTopBar(y <= 84);
    setShowBottomBar(y >= h - 135 || isDraggingSeek || showSyncPopover);
  };

  const handleMouseLeave = () => {
    if (!isDraggingSeek && !showSyncPopover) {
      setShowTopBar(false);
      setShowBottomBar(false);
    }
  };

  const isDark = settings.backgroundMode === 'dark_solid';
  const accent = settings.accentColor || '#F44C26';
  const effectiveOffsetMs =
    typeof lyricsState.savedOffsetMs === 'number'
      ? lyricsState.savedOffsetMs
      : settings.lyricsOffsetMs || 0;
  const syncedTimeMs = Math.max(0, currentTime * 1000 + effectiveOffsetMs);

  // Preload cover artwork before revealing Full-Screen content so orange fallback never flashes
  const [loadedArtworkUrl, setLoadedArtworkUrl] = useState<string | null>(null);
  const [revealTimedOut, setRevealTimedOut] = useState(false);

  useEffect(() => {
    const art = isLive ? song.artwork : undefined;
    if (!art) {
      setLoadedArtworkUrl(null);
      if (!isLive) {
        setRevealTimedOut(false);
        const idleTimer = setTimeout(() => setRevealTimedOut(true), 220);
        return () => clearTimeout(idleTimer);
      }
      setRevealTimedOut(true);
      return;
    }
    let cancelled = false;
    setRevealTimedOut(false);

    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLoadedArtworkUrl(art);
    };
    img.onerror = () => {
      if (!cancelled) setRevealTimedOut(true);
    };
    img.src = art;

    const fallbackTimer = setTimeout(() => {
      if (!cancelled) setRevealTimedOut(true);
    }, 650);

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
    };
  }, [isLive, song.artwork]);

  const coverReady = !isLive || !song.artwork || loadedArtworkUrl === song.artwork || revealTimedOut;
  const isContentReady = isLive ? coverReady : revealTimedOut;

  useEffect(() => {
    const unsubWinMode = window.lyraAPI?.onFullscreenWindowMode((isFull) => {
      setIsWindowed(!isFull);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.lyraAPI?.toggleFullscreen(false);
      } else if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unsubWinMode?.();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [togglePause]);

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

  const effectiveDuration = isLive ? duration : 0;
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

  const exitFullscreen = () => {
    void window.lyraAPI?.toggleFullscreen(false);
  };

  const toggleTheme = () => {
    updateSettings({
      backgroundMode: isDark ? 'light_solid' : 'dark_solid',
      inactiveWordColor: isDark ? '#181A1C' : '#F8FAFC',
    });
  };

  const activeWordColor = settings.activeWordColor || '#F44C26';
  const baseInkColor = isDark ? '#F8FAFC' : '#181A1C';

  const renderLyricsStream = () => {
    if (!isLive) {
      return (
        <div className="fs-status-msg">
          {connectionStatus === 'CONNECTING'
            ? 'Connecting to playback...'
            : 'Loading lyrics...'}
        </div>
      );
    }

    switch (lyricsState.state) {
      case 'searching':
        return <div className="fs-status-msg">Searching for lyrics...</div>;
      case 'retrying':
        return <div className="fs-status-msg">{lyricsState.message || 'Retrying...'}</div>;
      case 'instrumental':
        return <div className="fs-status-msg">Instrumental track</div>;
      case 'not_found':
      case 'unavailable':
        return (
          <div className="fs-status-action">
            <span className="fs-status-msg">
              {lyricsState.state === 'unavailable'
                ? 'Lyrics provider unavailable'
                : 'Lyrics not found'}
            </span>
            <button className="breeze-retry-btn" onClick={retryLyrics}>
              <RotateCw size={13} />
              <span>Retry</span>
            </button>
          </div>
        );
      case 'found': {
        if (!currentLiveLine && liveLines.length === 0) {
          return <div className="fs-status-msg">Lyrics found</div>;
        }

        if (liveSyncLevel === 'plain') {
          return (
            <div className="fs-lyrics-list fs-lyrics-list--plain" aria-label="Plain lyrics">
              {liveLines.map((line) => (
                <div
                  key={line.id}
                  className="fs-lyric-row fs-lyric-row--plain"
                  style={{ color: baseInkColor }}
                >
                  {line.text || '\u00A0'}
                </div>
              ))}
            </div>
          );
        }

        const offsets = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
        return (
          <div className="fs-lyrics-list">
            {offsets.map((offset) => {
              const idx = activeLineIndex + offset;
              const line = idx >= 0 && idx < liveLines.length ? liveLines[idx] : null;
              if (!line) {
                return (
                  <div key={`empty-${offset}`} className="fs-lyric-row fs-lyric-row--empty">
                    &nbsp;
                  </div>
                );
              }

              if (offset === 0) {
                const hasWords =
                  (liveSyncLevel === 'word' || liveSyncLevel === 'syllable') &&
                  line.words &&
                  line.words.length > 0;
                return (
                  <div
                    key={line.id}
                    className="fs-lyric-row fs-lyric-row--active"
                    onClick={() => {
                      if (line.start > 0) {
                        seekTo(line.start / 1000);
                      }
                    }}
                  >
                    {hasWords ? (
                      <div className="lyra-words-row" style={{ justifyContent: 'flex-start' }}>
                        {line.words!.map((w, wIdx) => (
                          <Word
                            key={`${line.id}-${wIdx}`}
                            text={w.text}
                            isActive={wIdx === activeWordIndex}
                            isPast={wIdx < activeWordIndex}
                            animationStyle={settings.animationStyle}
                            activeColor={activeWordColor}
                            inactiveColor={baseInkColor}
                            accentColor={accent}
                            textGlow={settings.textGlow}
                            fontWeight={800}
                            isPaused={isPaused}
                          />
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: activeWordColor }}>{line.text}</span>
                    )}
                  </div>
                );
              }

              const dist = Math.abs(offset);
              return (
                <div
                  key={line.id}
                  className={`fs-lyric-row fs-lyric-row--dist-${dist}`}
                  onClick={() => {
                    if (line.start > 0) {
                      seekTo(line.start / 1000);
                    }
                  }}
                >
                  {line.text}
                </div>
              );
            })}
          </div>
        );
      }
      default:
        return <div className="fs-status-msg">Waiting for YouTube Music playback...</div>;
    }
  };

  const hasDynamicBg = !customBg && settings.dynamicAtmosphereEnabled;

  return (
    <div
      className={`fs-shell ${isDark ? 'fs-shell--dark' : ''} ${
        customBg || hasDynamicBg ? 'has-custom-bg' : ''
      } ${isContentReady ? 'is-ready' : 'is-entering'} ${isWindowed ? 'is-windowed' : ''}`}
      style={{ fontFamily: settings.fontFamily }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {customBg ? (
        <>
          <div
            className="fs-custom-bg"
            style={{ backgroundImage: `url(${customBg})` }}
            aria-hidden="true"
          />
          <div className="fs-custom-bg-scrim" aria-hidden="true" />
        </>
      ) : (
        <AtmosphereBackdrop
          enabled={settings.dynamicAtmosphereEnabled}
          intensity={settings.dynamicAtmosphereIntensity}
          smoothTransition={settings.dynamicAtmosphereSmoothTransition}
          artworkFallback={settings.dynamicAtmosphereArtworkFallback}
          isDark={isDark}
          variant="fullscreen"
        />
      )}
      <input
        ref={bgInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleSelectCustomBg}
      />
      {/* ── Top Bar (auto-appears when cursor is near top) ─── */}
      <header
        className={`fs-topbar ${showTopBar ? 'is-visible' : ''}`}
        onMouseEnter={() => setShowTopBar(true)}
      >
        <div className="fs-topbar-left">
          <button
            className="fs-top-icon-btn"
            onClick={prevTrack}
            disabled={!isLive}
            title="Previous track"
            aria-label="Previous track"
          >
            <ArrowLeft size={16} />
          </button>
          <button
            className="fs-top-icon-btn"
            onClick={nextTrack}
            disabled={!isLive}
            title="Next track"
            aria-label="Next track"
          >
            <ArrowRight size={16} />
          </button>
          <div className="fs-source-pill">
            <span
              className="fs-pill-dot"
              style={{
                backgroundColor: connectionStatus === 'CONNECTED' ? accent : '#9ca3af',
              }}
            />
            <span>
              Playing from: <strong>{isLive ? 'YouTube Music' : 'LYRA'}</strong>
            </span>
          </div>
        </div>

        <div className="fs-mode-switcher" role="tablist" aria-label="Full-screen lyric display mode">
          {(
            [
              { id: 'standard', label: 'Standard' },
              { id: 'kinetic', label: 'Kinetic Pop' },
              { id: 'focus', label: 'Focus Word' },
              { id: 'poster', label: 'Kinetic Poster' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={lyricMode === m.id}
              className={`fs-mode-btn ${lyricMode === m.id ? 'is-active' : ''}`}
              onClick={() => selectLyricMode(m.id)}
            >
              {lyricMode === m.id && (
                <span className="fs-mode-dot" style={{ backgroundColor: accent }} />
              )}
              <span>{m.label}</span>
            </button>
          ))}
        </div>

        <div className="fs-topbar-right">
          <button
            className="fs-top-icon-btn"
            onClick={() => bgInputRef.current?.click()}
            title="Set custom background image"
            aria-label="Set custom background image"
          >
            <ImagePlus size={15} />
          </button>
          {customBg && (
            <button
              className="fs-reset-bg-btn"
              onClick={handleResetCustomBg}
              title="Reset background to default"
              aria-label="Reset background to default"
            >
              <RotateCcw size={13} />
              <span>Reset BG</span>
            </button>
          )}
          <button
            className="fs-top-icon-btn"
            onClick={async () => {
              const isFull = await window.lyraAPI?.toggleFullscreenWindowMode();
              if (typeof isFull === 'boolean') setIsWindowed(!isFull);
            }}
            title={isWindowed ? 'Enter Full Screen' : 'Switch to Windowed Mode'}
            aria-label={isWindowed ? 'Enter Full Screen' : 'Switch to Windowed Mode'}
          >
            {isWindowed ? <Maximize2 size={14} /> : <Copy size={14} />}
          </button>
          <button
            className="fs-top-icon-btn"
            onClick={toggleTheme}
            title={isDark ? 'Switch to Light Breeze theme' : 'Switch to Dark theme'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            className="fs-top-icon-btn"
            onClick={openSettings}
            title="Settings"
            aria-label="Open Settings"
          >
            <MoreHorizontal size={16} />
          </button>
          <button
            className="fs-top-icon-btn"
            onClick={exitFullscreen}
            title="Close Lyrics Window (Esc)"
            aria-label="Close Lyrics Window"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* ── Main Content (Standard Split / Kinetic Pop / Focus Word) ── */}
      {lyricMode === 'standard' ? (
        <div className="fs-body">
          <aside className="fs-left-pane">
            <div className="fs-album-card">
              {isLive && song.artwork ? (
                <img src={song.artwork} alt={song.title} className="fs-album-img" />
              ) : (
                <div className="fs-album-fallback">
                  <div className="fs-vinyl-ring">
                    <div className="fs-vinyl-core">
                      <Music2 size={32} style={{ color: '#FFFFFF' }} />
                    </div>
                  </div>
                  <span className="fs-album-sub">LYRIX AUDIO</span>
                </div>
              )}
            </div>

            <div className="fs-track-details">
              <h1 className="fs-title" title={isLive ? song.title : 'LYRIX'}>
                {isLive ? song.title : 'LYRIX'}
              </h1>
              <p className="fs-artist" title={isLive ? song.artist : 'Waiting for playback'}>
                {isLive ? song.artist : 'Waiting for playback'}
              </p>
              <div className="fs-meta-tags">
                <span className="fs-meta-tag">
                  {isLive && lyricsState.lyrics
                    ? `${lyricsState.lyrics.syncLevel.toUpperCase()} SYNC`
                    : 'WORD SYNC'}
                </span>
                {isLive && lyricsState.lyrics?.attribution && (
                  <span className="fs-meta-tag">{lyricsState.lyrics.attribution}</span>
                )}
              </div>
            </div>
          </aside>

          <main className="fs-right-pane">{renderLyricsStream()}</main>
        </div>
      ) : lyricMode === 'kinetic' ? (
        <main className="fs-kinetic-stage">
          {isLive && lyricsState.state === 'found' && currentLiveLine ? (
            <>
              {/* Subtle faint ambient echo phrases */}
              {liveLines[activeLineIndex - 3] && (
                <div className="fs-kinetic-echo fs-kinetic-echo--top">
                  {liveLines[activeLineIndex - 3].text}
                </div>
              )}
              {liveLines[activeLineIndex + 4] && (
                <div className="fs-kinetic-echo fs-kinetic-echo--bottom">
                  {liveLines[activeLineIndex + 4].text}
                </div>
              )}

              {/* Floating surrounding lyric bubbles */}
              <AnimatePresence mode="popLayout">
                {KINETIC_SLOTS.map((slot, sIdx) => {
                  const idx = activeLineIndex + slot.offset;
                  const line = idx >= 0 && idx < liveLines.length ? liveLines[idx] : null;
                  if (!line || !line.text.trim()) return null;
                  const shift = ((activeLineIndex + sIdx) % 3) * 6 - 6;
                  return (
                    <motion.button
                      key={`kin-${line.id}-${slot.offset}`}
                      type="button"
                      className="fs-kinetic-bubble"
                      style={slot.style}
                      initial={{ opacity: 0, scale: 0.9, y: 10, rotate: slot.rotate }}
                      animate={{ opacity: 1, scale: 1, y: shift, rotate: slot.rotate }}
                      exit={{ opacity: 0, scale: 0.92, y: -8, rotate: slot.rotate }}
                      transition={{ duration: 0.32, ease: 'easeOut' }}
                      onClick={() => {
                        if (liveSyncLevel !== 'plain' && line.start > 0) {
                          seekTo(line.start / 1000);
                        }
                      }}
                    >
                      {slot.showTime && line.start > 0 && (
                        <span className="fs-kinetic-time" style={{ color: accent }}>
                          {formatTime(line.start / 1000)}
                        </span>
                      )}
                      {slot.showDot === 'left' && (
                        <span className="fs-kinetic-dot" style={{ backgroundColor: accent }} />
                      )}
                      <span>{line.text}</span>
                      {slot.showDot === 'right' && (
                        <span className="fs-kinetic-dot" style={{ backgroundColor: accent }} />
                      )}
                    </motion.button>
                  );
                })}
              </AnimatePresence>

              {/* Center Active Phrase */}
              <div className="fs-kinetic-center">
                <div className="fs-kinetic-active-pill">
                  <span className="fs-kinetic-dot" style={{ backgroundColor: accent }} />
                  <span>ACTIVE PHRASE · {formatTime(currentTime)}</span>
                </div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentLiveLine.id}
                    className="fs-kinetic-hero-line"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 0.98 }}
                    transition={{ duration: 0.24, ease: 'easeOut' }}
                  >
                    {currentLiveLine.words &&
                    currentLiveLine.words.length > 0 &&
                    (liveSyncLevel === 'word' || liveSyncLevel === 'syllable') ? (
                      <div className="lyra-words-row" style={{ justifyContent: 'center' }}>
                        {currentLiveLine.words.map((w, wIdx) => (
                          <Word
                            key={`${currentLiveLine.id}-k-${wIdx}`}
                            text={w.text}
                            isActive={wIdx === activeWordIndex}
                            isPast={wIdx < activeWordIndex}
                            animationStyle={settings.animationStyle}
                            activeColor={activeWordColor}
                            inactiveColor={baseInkColor}
                            accentColor={accent}
                            textGlow={settings.textGlow}
                            fontWeight={800}
                            isPaused={isPaused}
                          />
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: baseInkColor }}>{currentLiveLine.text}</span>
                    )}
                  </motion.div>
                </AnimatePresence>
                <p className="fs-kinetic-sub">
                  {song.artist} — {song.title}
                </p>
              </div>
            </>
          ) : (
            <div className="fs-kinetic-center">{renderLyricsStream()}</div>
          )}
        </main>
      ) : lyricMode === 'focus' ? (
        <main className="fs-focus-stage">
          {isLive && lyricsState.state === 'found' && currentLiveLine ? (
            <div className="fs-focus-inner">
              <div className="fs-focus-whisper">
                {activeLineIndex > 0 ? liveLines[activeLineIndex - 1]?.text : '\u00A0'}
              </div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`focus-${currentLiveLine.id}`}
                  className="fs-focus-hero"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                >
                  {currentLiveLine.words &&
                  currentLiveLine.words.length > 0 &&
                  (liveSyncLevel === 'word' || liveSyncLevel === 'syllable') ? (
                    <div className="lyra-words-row" style={{ justifyContent: 'center' }}>
                      {currentLiveLine.words.map((w, wIdx) => (
                        <Word
                          key={`${currentLiveLine.id}-f-${wIdx}`}
                          text={w.text}
                          isActive={wIdx === activeWordIndex}
                          isPast={wIdx < activeWordIndex}
                          animationStyle={settings.animationStyle}
                          activeColor={activeWordColor}
                          inactiveColor={baseInkColor}
                          accentColor={accent}
                          textGlow={settings.textGlow}
                          fontWeight={800}
                          isPaused={isPaused}
                        />
                      ))}
                    </div>
                  ) : (
                    <span style={{ color: activeWordColor }}>{currentLiveLine.text}</span>
                  )}
                </motion.div>
              </AnimatePresence>
              <div className="fs-focus-next">
                {activeLineIndex + 1 < liveLines.length
                  ? liveLines[activeLineIndex + 1]?.text
                  : '\u00A0'}
              </div>
              <div className="fs-focus-track-pill">
                <span>{song.title}</span>
                <span>·</span>
                <span>{song.artist}</span>
              </div>
            </div>
          ) : (
            <div className="fs-focus-inner">{renderLyricsStream()}</div>
          )}
        </main>
      ) : (
        <main className="fs-poster-stage">
          {isLive && lyricsState.state === 'found' && currentLiveLine ? (
            (() => {
              const upcoming = [1, 2, 3, 4, 5]
                .map((off) => liveLines[activeLineIndex + off])
                .filter((l): l is LyricLine => Boolean(l && l.text.trim()));
              const rawTokens = currentLiveLine.text.trim().split(/\s+/).filter(Boolean);
              const word1 = rawTokens[0] ?? currentLiveLine.text;
              const word2 = rawTokens[1] ?? '';
              const restTokens = rawTokens.slice(2);

              return (
                <div className="fs-poster-grid">
                  {/* Left Cover Art Column */}
                  <div className="fs-poster-col fs-poster-col--left">
                    <div className="fs-album-card" style={{ maxWidth: 270 }}>
                      {song.artwork ? (
                        <img src={song.artwork} alt={song.title} className="fs-album-img" />
                      ) : (
                        <div className="fs-album-fallback">
                          <div className="fs-vinyl-ring">
                            <div className="fs-vinyl-core">
                              <Music2 size={32} style={{ color: '#FFFFFF' }} />
                            </div>
                          </div>
                          <span className="fs-album-sub">LYRIX AUDIO</span>
                        </div>
                      )}
                    </div>
                    <div className="fs-track-details">
                      <h2 className="fs-title" style={{ fontSize: 22 }} title={song.title}>
                        {song.title}
                      </h2>
                      <p className="fs-artist" title={song.artist}>
                        {song.artist}
                      </p>
                    </div>
                  </div>

                  {/* Center Kinetic Typography Poster */}
                  <div className="fs-poster-center">
                    <div className="fs-kinetic-active-pill">
                      <span className="fs-kinetic-dot" style={{ backgroundColor: accent }} />
                      <span>LIVE LYRIC IMPACT · {formatTime(currentTime)}</span>
                    </div>

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={`poster-${currentLiveLine.id}`}
                        className="fs-poster-typo"
                        initial={{ opacity: 0, y: 90, scale: 0.88 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -48, scale: 0.92 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                      >
                        <motion.div
                          className="fs-poster-word-primary"
                          style={{ color: accent }}
                          initial={{ opacity: 0, y: 80, scale: 0.85, rotate: -3 }}
                          animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                          transition={{ type: 'spring', stiffness: 340, damping: 22 }}
                        >
                          {word1.toUpperCase()}
                        </motion.div>
                        {word2 && (
                          <motion.div
                            className="fs-poster-word-outline"
                            initial={{ opacity: 0, y: 95, scale: 0.85, rotate: 2 }}
                            animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                            transition={{ type: 'spring', stiffness: 320, damping: 22, delay: 0.04 }}
                          >
                            {word2.toUpperCase()}
                          </motion.div>
                        )}
                        {restTokens.length > 0 && (
                          <div className="fs-poster-stickers">
                            {restTokens.map((tok, rIdx) => {
                              const isHighlighted =
                                rIdx % 2 === 1 || activeWordIndex === rIdx + 2;
                              const isLast = rIdx === restTokens.length - 1;
                              const tilt = rIdx % 2 === 0 ? -2.5 : 2;
                              return (
                                <motion.span
                                  key={`st-${rIdx}`}
                                  className={`fs-poster-sticker ${
                                    isLast
                                      ? 'is-pill'
                                      : isHighlighted
                                        ? 'is-coral'
                                        : 'is-white'
                                  }`}
                                  initial={{ opacity: 0, y: 110, scale: 0.78, rotate: tilt * 2 }}
                                  animate={{ opacity: 1, y: 0, scale: 1, rotate: tilt }}
                                  transition={{
                                    type: 'spring',
                                    stiffness: 310,
                                    damping: 20,
                                    delay: 0.07 + rIdx * 0.035,
                                  }}
                                >
                                  {tok.toUpperCase()}
                                </motion.span>
                              );
                            })}
                          </div>
                        )}
                      </motion.div>
                    </AnimatePresence>

                    <p className="fs-poster-hint">
                      Click any upcoming stanza to seek · Press Space to pause
                    </p>
                  </div>

                  {/* Right Calm Upcoming Lyrics Column */}
                  <div className="fs-poster-col fs-poster-col--right">
                    <div className="fs-poster-calm-upcoming" aria-label="Upcoming lyrics">
                      <span className="fs-poster-calm-label">UP NEXT</span>
                      <div className="fs-poster-calm-list">
                        {upcoming.map((uLine, uIdx) => (
                          <button
                            key={`up-${uLine.id}`}
                            type="button"
                            className={`fs-poster-calm-line fs-poster-calm-line--${uIdx}`}
                            onClick={() => {
                              if (liveSyncLevel !== 'plain' && uLine.start > 0) {
                                seekTo(uLine.start / 1000);
                              }
                            }}
                          >
                            {uLine.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="fs-focus-inner">{renderLyricsStream()}</div>
          )}
        </main>
      )}

      {/* ── Bottom Full-Width Player Bar (auto-appears near bottom) ── */}
      <footer
        className={`fs-player-bar ${
          showBottomBar || isDraggingSeek || showSyncPopover ? 'is-visible' : ''
        }`}
      >
        <div className="fs-scrubber-row">
          <span className="fs-time-label">
            {formatTime(isDraggingSeek ? dragProgress * effectiveDuration : currentTime)}
          </span>
          <div
            ref={progressBarRef}
            className="fs-scrubber-track"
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
              className="fs-scrubber-fill"
              style={{ width: `${displayProgress * 100}%`, backgroundColor: accent }}
            >
              <span className="fs-scrubber-thumb" style={{ borderColor: accent }} />
            </div>
          </div>
          <span className="fs-time-label">{formatTime(effectiveDuration)}</span>
        </div>

        <div className="fs-controls-grid">
          <div className="fs-mini-track">
            <div className="fs-mini-art">
              {song.artwork ? (
                <img src={song.artwork} alt={song.title} />
              ) : (
                <Music2 size={16} style={{ color: '#FFFFFF' }} />
              )}
            </div>
            <div className="fs-mini-meta">
              <span className="fs-mini-title">{song.title}</span>
              <span className="fs-mini-artist">{song.artist}</span>
            </div>
          </div>

          <div className="fs-transport-center">
            <button
              className="breeze-skip-btn"
              onClick={prevTrack}
              disabled={!isLive}
              title="Previous track"
              aria-label="Previous track"
            >
              <SkipBack size={20} fill="currentColor" />
            </button>
            <button
              className="fs-play-circle"
              onClick={togglePause}
              style={{ backgroundColor: accent }}
              title={isPaused ? 'Play' : 'Pause'}
              aria-label={isPaused ? 'Play' : 'Pause'}
            >
              {isPaused ? (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              ) : (
                <Pause size={20} fill="currentColor" />
              )}
            </button>
            <button
              className="breeze-skip-btn"
              onClick={nextTrack}
              disabled={!isLive}
              title="Next track"
              aria-label="Next track"
            >
              <SkipForward size={20} fill="currentColor" />
            </button>
          </div>

          <div className="fs-controls-right">
            <button
              className="breeze-accessory-btn"
              onClick={retryLyrics}
              disabled={!isLive}
              title={isLive ? 'Refresh lyrics (re-fetch)' : 'Refresh (connect YouTube Music)'}
              aria-label="Refresh lyrics"
            >
              <RotateCw size={17} />
            </button>

            <button
              className="breeze-accessory-btn"
              onClick={() => setShowSearchModal(true)}
              disabled={!isLive}
              title={isLive ? 'Search lyrics manually' : 'Search (connect YouTube Music)'}
              aria-label="Search lyrics manually"
            >
              <Search size={17} />
            </button>

            <div className="breeze-popover-wrap">
              {showSyncPopover && (
                <div className="breeze-popover breeze-sync-popover">
                  <div className="breeze-sync-status">
                    <span
                      className={`lyra-conn-dot lyra-conn-dot--${connectionStatus.toLowerCase()}`}
                    />
                    <span>{connectionStatus}</span>
                  </div>
                  <div className="breeze-sync-offset-row">
                    <span className="breeze-sync-label">Song Sync</span>
                    <div className="breeze-sync-btns">
                      <button
                        className="breeze-offset-btn"
                        onClick={() => void setSongOffset(effectiveOffsetMs - 500)}
                      >
                        -0.5s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() => void setSongOffset(effectiveOffsetMs - 100)}
                      >
                        -0.1s
                      </button>
                      <button
                        className="breeze-offset-value"
                        onClick={() => void setSongOffset(0)}
                        title="Reset this song's sync offset"
                      >
                        {effectiveOffsetMs > 0 ? '+' : ''}
                        {(effectiveOffsetMs / 1000).toFixed(1)}s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() => void setSongOffset(effectiveOffsetMs + 100)}
                      >
                        +0.1s
                      </button>
                      <button
                        className="breeze-offset-btn"
                        onClick={() => void setSongOffset(effectiveOffsetMs + 500)}
                      >
                        +0.5s
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <button
                className={`breeze-accessory-btn ${
                  lyricsState.isSaved ? 'is-offset-active' : ''
                }`}
                onClick={() => void saveCurrentLyrics()}
                disabled={!isLive || !lyricsState.lyrics}
                title={
                  lyricsState.isSaved
                    ? 'Lyrics & sync saved for this song'
                    : 'Save current lyrics & sync for this song'
                }
                aria-label="Save lyrics for this song"
              >
                {lyricsState.isSaved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
              </button>
              <button
                className={`breeze-accessory-btn ${
                  effectiveOffsetMs !== 0 ? 'is-offset-active' : ''
                }`}
                onClick={() => setShowSyncPopover((v) => !v)}
                title="Lyrics sync offset (saved per song)"
                aria-label="Lyrics sync offset"
              >
                <ListMusic size={18} />
              </button>
            </div>

            <button
              className="breeze-accessory-btn"
              onClick={exitFullscreen}
              title="Switch to floating overlay"
              aria-label="Floating overlay mode"
            >
              <Maximize2 size={16} />
            </button>

            <div className="fs-inline-volume">
              <button
                className="breeze-accessory-btn"
                onClick={toggleMute}
                disabled={!isLive}
                title={isMuted ? 'Unmute' : 'Mute'}
                aria-label="Mute"
              >
                {isMuted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                disabled={!isLive}
                onChange={(e) => setVolume(Number(e.target.value))}
                style={{ accentColor: accent }}
                aria-label="Volume"
              />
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
    </div>
  );
};

export default FullscreenPlayer;
