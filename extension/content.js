/**
 * Lyra Chrome Extension — Content Script for https://music.youtube.com/
 *
 * Inspects the active HTML media element and YouTube Music metadata
 * using multiple fallback strategies, then streams state updates to background.js.
 */

(() => {
  const UPDATE_INTERVAL_MS = 250;
  const TITLE_SELECTORS = [
    'ytmusic-player-bar .title.style-scope.ytmusic-player-bar',
    'ytmusic-player-bar yt-formatted-string.title',
    '.content-info-wrapper .title',
    'ytmusic-player-bar [class*="title"]',
  ];

  const ARTIST_LINK_SELECTORS = [
    'ytmusic-player-bar .byline.style-scope.ytmusic-player-bar a',
    'ytmusic-player-bar .subtitle yt-formatted-string.byline a',
    '.content-info-wrapper .byline a',
  ];

  const ARTIST_TEXT_SELECTORS = [
    'ytmusic-player-bar .byline.style-scope.ytmusic-player-bar',
    'ytmusic-player-bar yt-formatted-string.byline',
    '.content-info-wrapper .byline',
  ];

  let activeMedia = null;
  let lastTrackKey = '';
  let lastPaused = null;
  let lastSentAt = 0;
  let trackChangedAtMs = 0;
  let userSeekedAfterTrackChange = false;
  let mediaTimeOffset = 0;
  let heartbeatId = null;

  function safeSendMessage(payload) {
    try {
      if (!chrome.runtime?.id) return;
      chrome.runtime.sendMessage(payload, () => {
        // Consume lastError to prevent unchecked runtime.lastError warnings
        void chrome.runtime.lastError;
      });
    } catch {
      // Extension context invalidated (e.g. after extension reload)
    }
  }

  function queryFirstText(selectors) {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const text = el?.textContent?.trim();
      if (text) return text;
    }
    return '';
  }

  /**
   * Extract song title and artist using MediaSession API first,
   * then DOM fallback selectors, then document.title.
   */
  function extractMetadata() {
    const mediaMeta = navigator.mediaSession?.metadata;
    let title = mediaMeta?.title?.trim() || '';
    let artist = mediaMeta?.artist?.trim() || '';

    if (!title) {
      title = queryFirstText(TITLE_SELECTORS);
    }

    if (!artist) {
      // Try artist anchor links first (YouTube Music renders artist links before album/year)
      for (const selector of ARTIST_LINK_SELECTORS) {
        const links = Array.from(document.querySelectorAll(selector));
        if (links.length > 0) {
          // Only take links that appear before the first bullet separator if possible
          const firstLinkText = links[0]?.textContent?.trim();
          if (firstLinkText) {
            artist = firstLinkText;
            break;
          }
        }
      }
    }

    if (!artist) {
      const rawByline = queryFirstText(ARTIST_TEXT_SELECTORS);
      if (rawByline) {
        // YTM byline format: "Artist • Album • Year"
        artist = rawByline.split('•')[0].trim();
      }
    }

    if (!title && document.title) {
      const cleaned = document.title.replace(/\s*-\s*YouTube Music$/i, '').trim();
      if (cleaned && cleaned !== 'YouTube Music') {
        title = cleaned;
      }
    }

    let artwork = '';
    const mediaArtwork = mediaMeta?.artwork;
    if (Array.isArray(mediaArtwork) && mediaArtwork.length > 0) {
      artwork = mediaArtwork[mediaArtwork.length - 1]?.src || '';
    }
    if (!artwork) {
      const img =
        document.querySelector('ytmusic-player-bar img.image') ||
        document.querySelector('#song-image img');
      if (img && img.src && !img.src.startsWith('data:')) {
        artwork = img.src;
      }
    }

    let album = mediaMeta?.album?.trim() || '';
    if (!album) {
      const rawByline = queryFirstText(ARTIST_TEXT_SELECTORS);
      if (rawByline && rawByline.includes('•')) {
        const parts = rawByline.split('•').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2 && !/^\d{4}$/.test(parts[1])) {
          album = parts[1];
        }
      }
    }

    return {
      title,
      artist: artist || 'Unknown Artist',
      album,
      artwork,
    };
  }

  function extractVideoId() {
    try {
      // Check player bar watch link first (updates reliably on SPA auto-advance)
      const playerBarLink = document.querySelector('ytmusic-player-bar a[href*="watch?v="]');
      if (playerBarLink) {
        const href = playerBarLink.getAttribute('href') || '';
        const match = href.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
        if (match) return match[1];
      }

      const urlParams = new URLSearchParams(window.location.search);
      const fromQuery = urlParams.get('v');
      if (fromQuery && /^[a-zA-Z0-9_-]{6,}$/.test(fromQuery)) {
        return fromQuery;
      }

      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        const href = canonical.getAttribute('href') || '';
        const match = href.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
        if (match) return match[1];
      }
    } catch {
      // Ignore URL parsing errors
    }
    return undefined;
  }

  function findMediaElement() {
    const candidates = [
      ...Array.from(document.querySelectorAll('video.html5-main-video')),
      ...Array.from(document.querySelectorAll('ytmusic-player video')),
      ...Array.from(document.querySelectorAll('video')),
      ...Array.from(document.querySelectorAll('audio')),
    ];
    // Prefer an actively playing or loaded media element
    const playing = candidates.find((m) => m.isConnected && !m.paused && m.readyState > 0);
    if (playing) return playing;
    const loaded = candidates.find((m) => m.isConnected && (m.duration > 0 || m.readyState > 0));
    if (loaded) return loaded;
    return candidates.find((m) => m.isConnected) || null;
  }

  function parseClockSeconds(str) {
    if (!str) return null;
    const parts = str.trim().split(':').map((p) => parseInt(p, 10));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  function readPlayerBarTime() {
    let barTime = null;
    let barDuration = 0;

    const slider = document.querySelector('ytmusic-player-bar #progress-bar');
    if (slider) {
      const rawVal = slider.getAttribute('aria-valuenow') ?? slider.value;
      const rawMax = slider.getAttribute('aria-valuemax') ?? slider.max;
      const val = Number(rawVal);
      const max = Number(rawMax);
      if (Number.isFinite(val) && val >= 0) barTime = val;
      if (Number.isFinite(max) && max > 0) barDuration = max;
    }

    if (barTime === null || barDuration <= 0) {
      const timeInfo = document.querySelector('ytmusic-player-bar .time-info');
      const text = timeInfo?.textContent?.trim() || '';
      const slashIdx = text.indexOf('/');
      if (slashIdx > 0) {
        const parsedCur = parseClockSeconds(text.slice(0, slashIdx));
        const parsedDur = parseClockSeconds(text.slice(slashIdx + 1));
        if (barTime === null && parsedCur !== null) barTime = parsedCur;
        if (barDuration <= 0 && parsedDur !== null && parsedDur > 0) barDuration = parsedDur;
      }
    }

    return { barTime, barDuration };
  }

  function emitPlayback(eventType, force = false) {
    if (!activeMedia) return;

    const { title, artist, album, artwork } = extractMetadata();
    if (!title) return;
    const videoId = extractVideoId();

    const { barTime, barDuration } = readPlayerBarTime();

    let duration = Number.isFinite(activeMedia.duration) && activeMedia.duration > 0
      ? activeMedia.duration
      : 0;
    if (barDuration > 0 && (duration <= 0 || Math.abs(duration - barDuration) > 2)) {
      duration = barDuration;
    }

    const mediaTime = Number.isFinite(activeMedia.currentTime) && activeMedia.currentTime >= 0
      ? activeMedia.currentTime
      : 0;
    let currentTime = mediaTime;
    const paused = Boolean(activeMedia.paused);
    const buffering = !paused && activeMedia.readyState < 3;

    const trackKey = `${videoId || ''}:::${title}:::${artist}`;
    const now = Date.now();

    let resolvedType = eventType;
    if (trackKey !== lastTrackKey) {
      lastTrackKey = trackKey;
      trackChangedAtMs = now;
      userSeekedAfterTrackChange = false;
      mediaTimeOffset = 0;
      resolvedType = 'TRACK_CHANGED';
      force = true;
      // Always start a newly transitioned/autoplayed song at 0:00
      currentTime = 0;
    } else if (
      !userSeekedAfterTrackChange &&
      now - trackChangedAtMs < 1500 &&
      mediaTime > 5
    ) {
      // Guard against stale <video>.currentTime from the previous track during autoplay buffering
      currentTime = 0;
    } else {
      // Calibrate sub-millisecond offset when <video>.currentTime carries an MSE offset
      // (e.g. 217.45s while YouTube Music player bar shows 10s).
      if (barTime !== null) {
        const estimated = Math.max(0, mediaTime - mediaTimeOffset);
        if (Math.abs(estimated - barTime) > 2.5) {
          mediaTimeOffset = Math.max(0, mediaTime - barTime);
        }
      }
      currentTime = Math.max(0, mediaTime - mediaTimeOffset);

      if (lastPaused !== null && paused !== lastPaused) {
        resolvedType = paused ? 'PLAYBACK_PAUSED' : 'PLAYBACK_RESUMED';
        force = true;
      }
    }

    lastPaused = paused;

    if (!force && now - lastSentAt < UPDATE_INTERVAL_MS - 30) {
      return;
    }
    lastSentAt = now;

    safeSendMessage({
      type: resolvedType,
      videoId,
      title,
      artist,
      album,
      artwork,
      currentTime,
      duration,
      paused,
      buffering,
      volume: Number.isFinite(activeMedia.volume) ? activeMedia.volume : 1,
      muted: Boolean(activeMedia.muted),
    });
  }

  function attachMediaListeners(media) {
    if (!media || media === activeMedia) return;

    detachMediaListeners();
    activeMedia = media;

    activeMedia.addEventListener('play', onPlay);
    activeMedia.addEventListener('playing', onPlaying);
    activeMedia.addEventListener('pause', onPause);
    activeMedia.addEventListener('seeked', onSeeked);
    activeMedia.addEventListener('loadedmetadata', onLoadedMetadata);
    activeMedia.addEventListener('loadeddata', onLoadedData);
    activeMedia.addEventListener('canplay', onCanPlay);
    activeMedia.addEventListener('durationchange', onDurationChange);
    activeMedia.addEventListener('waiting', onWaiting);
    activeMedia.addEventListener('ended', onEnded);
    activeMedia.addEventListener('timeupdate', onTimeUpdate);

    emitPlayback('TRACK_CHANGED', true);
  }

  function detachMediaListeners() {
    if (!activeMedia) return;
    activeMedia.removeEventListener('play', onPlay);
    activeMedia.removeEventListener('playing', onPlaying);
    activeMedia.removeEventListener('pause', onPause);
    activeMedia.removeEventListener('seeked', onSeeked);
    activeMedia.removeEventListener('loadedmetadata', onLoadedMetadata);
    activeMedia.removeEventListener('loadeddata', onLoadedData);
    activeMedia.removeEventListener('canplay', onCanPlay);
    activeMedia.removeEventListener('durationchange', onDurationChange);
    activeMedia.removeEventListener('waiting', onWaiting);
    activeMedia.removeEventListener('ended', onEnded);
    activeMedia.removeEventListener('timeupdate', onTimeUpdate);
    activeMedia = null;
  }

  const onPlay = () => emitPlayback('PLAYBACK_RESUMED', true);
  const onPlaying = () => emitPlayback('PLAYBACK_RESUMED', true);
  const onPause = () => emitPlayback('PLAYBACK_PAUSED', true);
  const onSeeked = () => {
    userSeekedAfterTrackChange = true;
    emitPlayback('PLAYBACK_UPDATE', true);
  };
  const onLoadedMetadata = () => emitPlayback('TRACK_CHANGED', true);
  const onLoadedData = () => emitPlayback('PLAYBACK_UPDATE', true);
  const onCanPlay = () => emitPlayback('PLAYBACK_UPDATE', true);
  const onDurationChange = () => emitPlayback('PLAYBACK_UPDATE', true);
  const onWaiting = () => emitPlayback('PLAYBACK_UPDATE', true);
  const onEnded = () => emitPlayback('PLAYBACK_UPDATE', true);
  const onTimeUpdate = () => emitPlayback('PLAYBACK_UPDATE', false);

  function ensureMediaAttached() {
    if (activeMedia && !activeMedia.isConnected) {
      detachMediaListeners();
    }
    const media = findMediaElement();
    if (media && media !== activeMedia) {
      attachMediaListeners(media);
    }
  }

  // Initial registration with background service worker
  safeSendMessage({ type: 'YTM_READY' });
  ensureMediaAttached();

  // Watch SPA DOM mutations for player/media replacement or metadata updates
  const observer = new MutationObserver(() => {
    ensureMediaAttached();
    if (activeMedia) {
      emitPlayback('PLAYBACK_UPDATE', false);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  // Periodic heartbeat keeps playback position accurate and catches SPA track changes
  heartbeatId = setInterval(() => {
    ensureMediaAttached();
    if (activeMedia) {
      emitPlayback('PLAYBACK_UPDATE', !activeMedia.paused);
    }
  }, UPDATE_INTERVAL_MS);

  window.addEventListener('yt-navigate-finish', () => {
    ensureMediaAttached();
    emitPlayback('TRACK_CHANGED', true);
  });

  function clickFirstSelector(selectors) {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el instanceof HTMLElement) {
        const innerBtn = el.querySelector('button');
        if (innerBtn instanceof HTMLElement) {
          innerBtn.click();
          return true;
        }
        el.click();
        return true;
      }
    }
    return false;
  }

  // Execute playback commands sent from Lyra desktop overlay
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'COMMAND') return;

    const media = activeMedia || findMediaElement();
    switch (message.action) {
      case 'TOGGLE_PLAY': {
        const clicked = clickFirstSelector([
          'ytmusic-player-bar #play-pause-button',
          'ytmusic-player-bar .play-pause-button',
          '#play-pause-button',
        ]);
        if (!clicked && media) {
          if (media.paused) {
            void media.play().catch(() => {});
          } else {
            media.pause();
          }
        }
        setTimeout(() => emitPlayback('PLAYBACK_UPDATE', true), 60);
        break;
      }
      case 'SEEK':
        if (media && typeof message.value === 'number' && Number.isFinite(message.value)) {
          const maxDur = Number.isFinite(media.duration) ? media.duration : message.value;
          media.currentTime = Math.max(0, Math.min(message.value, maxDur));
          emitPlayback('PLAYBACK_UPDATE', true);
        }
        break;
      case 'SET_VOLUME':
        if (media && typeof message.value === 'number' && Number.isFinite(message.value)) {
          const vol = Math.max(0, Math.min(1, message.value));
          media.volume = vol;
          if (vol > 0 && media.muted) media.muted = false;
          const slider = document.querySelector('ytmusic-player-bar #volume-slider');
          if (slider) {
            slider.value = Math.round(vol * 100);
            slider.dispatchEvent(new Event('change', { bubbles: true }));
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          }
          emitPlayback('PLAYBACK_UPDATE', true);
        }
        break;
      case 'TOGGLE_MUTE': {
        const clickedMute = clickFirstSelector([
          'ytmusic-player-bar .volume',
          'ytmusic-player-bar tp-yt-paper-icon-button.volume',
        ]);
        if (!clickedMute && media) {
          media.muted = !media.muted;
        }
        setTimeout(() => emitPlayback('PLAYBACK_UPDATE', true), 60);
        break;
      }
      case 'NEXT_TRACK': {
        clickFirstSelector([
          'ytmusic-player-bar .next-button',
          'ytmusic-player-bar tp-yt-paper-icon-button.next-button',
          'ytmusic-player-bar [aria-label="Next"]',
        ]);
        break;
      }
      case 'PREV_TRACK': {
        clickFirstSelector([
          'ytmusic-player-bar .previous-button',
          'ytmusic-player-bar tp-yt-paper-icon-button.previous-button',
          'ytmusic-player-bar [aria-label="Previous"]',
        ]);
        break;
      }
      default:
        break;
    }

    sendResponse({ ok: true });
  });

  window.addEventListener('beforeunload', () => {
    if (heartbeatId !== null) clearInterval(heartbeatId);
    observer.disconnect();
    detachMediaListeners();
    safeSendMessage({ type: 'TAB_CLOSED' });
  });
})();
