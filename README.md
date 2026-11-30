# LYRA — Desktop Music Player & Synchronized Lyrics Studio

**LYRA** is an Electron-based Windows desktop music player and real-time synchronized lyrics application. It combines a **Breeze Studio** music interface, a **built-in YouTube IFrame player**, a **Chrome Manifest V3 extension** bridge for `music.youtube.com`, a **floating always-on-top lyrics overlay**, and a **4-mode Full-Screen Lyrics Player**.

---

## Table of Contents

- [Key Features](#key-features)
- [How It Works](#how-it-works)
- [Challenges Faced & How They Were Solved](#challenges-faced--how-they-were-solved)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Packaging a Windows `.exe`](#packaging-a-windows-exe)
- [Keyboard Shortcuts & Controls](#keyboard-shortcuts--controls)

---

## Key Features

### 1. Breeze Studio Desktop Music Interface
- **Modern Light Studio Theme:** Warm-white canvas (`#FAFAFB`), soft neutral sidebar (`#F5F5F7`), elevated cards, and studio coral-red (`#E13C20`) accents.
- **Navigation & Views:** `Home` (greeting, active source status, quick search, *Jump Back In*, *Featured Spotlight*, *Made For You*, *Trending Artists*, *Popular Playlists*), `Explore`, `Search`, `Library`, `Playlists`, and `Recently Played`.
- **YouTube Search & Link Resolution:** Search via the official **YouTube Data API v3** (optional API key in Settings) or paste any YouTube / YouTube Music video URL/ID to resolve via official **oEmbed**.
- **Import YouTube Playlists by Link:** Paste any public or unlisted YouTube / YouTube Music playlist URL (`?list=...`) in **Library → Playlists** to import its tracks, expand the tracklist, and play the entire queue.
- **Persistent Local Storage:** Automatically saves **Recently Played** (up to 50 tracks), **Imported Playlists**, **Liked Songs**, **Followed Artists**, and **UI preferences** in `localStorage`.

### 2. Full-Screen Lyrics Player (4 Display Modes)
Hover near the top or bottom of the Full-Screen Player to reveal auto-hiding controls, or press `Esc` to exit:
- **Standard:** Split-screen album artwork & metadata on the left with synced (or scrollable plain) lyrics on the right.
- **Kinetic Pop (Lyric Cloud):** Centered `ACTIVE PHRASE` spotlight surrounded by floating, tilted lyric pills and ambient echo text; click any synced pill to seek.
- **Focus Word:** Minimalist centered stage highlighting the active line/word with soft previous and next line previews.
- **Kinetic Poster:** High-impact kinetic typography that springs up from the bottom (`Framer Motion`), paired with the song's cover art on the left and a calm, fading **UP NEXT** lyrics list on the right.
- **Manual Lyrics Controls:** Refresh/retry button, manual lyrics search modal (`LyricsSearchModal`), real-time sync offset adjustment (`ms`), and Light/Dark theme toggle.

### 3. Floating Always-on-Top Lyrics Overlay
- **Three Overlay Modes:** `Compact` (single active line), `Expanded` (past, active, and upcoming lines), and `Karaoke` (centered word-by-word highlight).
- **7 Animation Styles:** `Karaoke Glow`, `Scale & Highlight`, `Smooth Fade`, `Slide Transition`, `Bounce`, `Minimal Highlight`, and `Disabled`.
- **Scrollable Plain Lyrics:** When only plain (unsynchronized) lyrics are available, all lines render in a scrollable container in both the overlay and Full-Screen Player.
- **Deep Customization & Multi-Monitor Support:** Font family/size/weight/spacing, `Glassmorphism`, `Transparent`, `Dark Solid`, `Light Solid`, custom colors/opacity/blur, monitor picker, lock/unlock drag position, and optional click-through mode.

### 4. Multi-Provider Lyrics Engine
- **Providers:** `LiriQoProvider` (primary) and `LRCLIBProvider` (secondary fallback).
- **Formats Supported:** Word-level & syllable-level `lyricsfile` YAML, standard timestamped `.lrc`, and plain text lyrics.
- **Persistent Cache:** Resolved lyrics are cached locally in Electron `userData` (`lyra-lyrics-cache.json`) for instant reload.

### 5. Desktop & System Tray Integration
- **System Tray:** Clicking or double-clicking the LYRA tray icon opens the **LYRA Music Player** window; right-click menu provides quick access to overlay visibility, lock, click-through, display mode, full-screen player, and settings.
- **Global Shortcuts:** `Ctrl+Shift+L` (Show/Hide Overlay), `Ctrl+Shift+K` (Lock/Unlock Position), `Ctrl+Shift+M` (Cycle Display Mode), `Ctrl+Alt+1`-`Ctrl+Alt+4` (Select Full-Screen Mode), `Ctrl+Alt+O` (Toggle Overlay Mode).

---

## How It Works

```text
┌─────────────────────────────────────┐      ┌─────────────────────────────────────┐
│   Built-in YouTube IFrame Player    │      │   Chrome MV3 Extension (content.js) │
│   (YouTubePlaybackAdapter - Prio 1) │      │   music.youtube.com -> ws:8765      │
└──────────────────┬──────────────────┘      └──────────────────┬──────────────────┘
                   │                                            │
                   ▼                                            ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│                 PlaybackManager + Electron Main Process (main.ts)                │
│  • Authoritative stateChanged events (playing/paused/loading/buffering/ended)    │
│  • Strict source priority: Built-in YouTube (1) > Chrome Extension (2)           │
│  • Bidirectional IPC: lyra:sync-builtin-playback & lyra:builtin-command          │
└──────────┬───────────────────────────────┬────────────────────────────┬──────────┘
           │                               │                            │
           ▼                               ▼                            ▼
┌─────────────────────┐      ┌──────────────────────────┐   ┌──────────────────────┐
│    NowPlayingBar    │      │      LyricsManager       │   │   FullscreenPlayer   │
│  (MusicApp Bottom)  │      │ LiriQo + LRCLIB + Cache  │   │  & LyricsOverlay     │
└─────────────────────┘      └──────────────────────────┘   └──────────────────────┘
```

1. **Dual Playback Sources & Priority:**
   - `PlaybackManager` (`src/services/playback/PlaybackManager.ts`) manages `YouTubePlaybackAdapter` (Priority 1) and `ChromeExtensionAdapter` (Priority 2).
   - While a built-in YouTube session is active (playing, paused, loading, or buffering), the Chrome extension cannot steal control. When built-in playback stops or ends, control automatically falls back to the Chrome extension if connected.
2. **Secure Local Communication:**
   - The Chrome extension (`extension/content.js` + `background.js`) connects to `ws://127.0.0.1:8765` with `chrome-extension://` origin validation and an `AUTH` handshake.
   - Electron windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`, communicating exclusively through `electron/preload.ts`.
3. **Lyrics Synchronization:**
   - Track metadata and millisecond playback timestamps trigger `LyricsManager`, which queries `LiriQo` and `LRCLIB`, parses word/line timings, and emits updates to `LyricsOverlay` and `FullscreenPlayer`.

---

## Challenges Faced & How They Were Solved

| Challenge | Root Cause | Solution Implemented |
|---|---|---|
| **Bottom `NowPlayingBar` froze and controls stopped responding** | React 18 `<StrictMode>` runs `useEffect` cleanup (destroying `PlaybackManager` and setting `managerRef.current = null`) before remounting, causing the second mount to exit early. | Added an `ensureManager()` helper in `usePlaybackManager.ts` called both during render and inside `useEffect` so remounts cleanly reinitialize `PlaybackManager` and adapters. |
| **Play/Pause/Loading icons went out of sync** | `PlaybackManager.applyActiveSnapshot()` did not emit events for `loading`, `buffering`, or `error` transitions. | Added a unified `stateChanged` event in `PlaybackSource.ts` and `PlaybackManager.ts`, and subscribed `usePlaybackManager` to it so icons always reflect the true adapter state. |
| **Built-in YouTube playback didn't appear or respond in Full-Screen Player** | `main.ts` dropped built-in updates whenever the Chrome WebSocket was connected, and routed commands only to `wsServer`. | Tracked `builtinPlayback` separately from `lastChromePlayback` in `main.ts`, added `lyra:builtin-command` IPC routing to `musicWindow`, and fell back to Chrome only when built-in playback stops. |
| **Chrome Extension stole focus when built-in player was paused** | `PlaybackManager` checked `status !== 'playing'` instead of checking whether a higher-priority session was active. | Added `SOURCE_PRIORITY`, `isSessionActive()`, and `evaluateSourcePriority()` in `PlaybackManager.ts`. |
| **Next song kept old progress bar & lyrics** | Automatic track transitions in Chrome/YouTube did not always reset cached progress and lyrics state cleanly. | Added track-change detection and state reset in the lyrics/playback pipeline so progress resets to `0:00` and new lyrics fetch immediately. |
| **Plain (unsynchronized) lyrics couldn't be scrolled** | Both `FullscreenPlayer` and `LyricsOverlay` rendered a fixed slice of lines around `activeLineIndex` (`0` for plain lyrics) inside `overflow: hidden`. | Added dedicated scrollable `.fs-lyrics-list--plain` and `.breeze-lyrics-stream--plain` views rendering all lines when `syncLevel === 'plain'`. |
| **Importing YouTube playlists without a Data API key** | Users without a Google API key could not import playlist URLs. | Added official YouTube Data API v3 import when an API key is set, plus an Electron main-process fallback (`lyra:fetch-yt-playlist`) using oEmbed and public playlist metadata. |
| **Windows `.exe` packaging failed on GitHub download timeouts** | `electron-builder` timed out fetching remote Electron/winCodeSign archives from GitHub. | Packaged directly from the local `node_modules/electron/dist` runtime with `--config.electronDist=node_modules/electron/dist --config.win.signAndEditExecutable=false`. |

---

## Project Structure

```text
lyra/
├── desktop/
│   ├── electron/
│   │   ├── main.ts              # Windows, IPC handlers, tray, playlist fetcher, priority routing
│   │   ├── preload.ts           # Secure contextBridge API (window.lyraAPI)
│   │   ├── settingsStore.ts     # Persistent JSON settings in Electron userData
│   │   ├── tray.ts              # System tray icon & context menu
│   │   └── wsServer.ts          # Localhost WebSocket server (127.0.0.1:8765)
│   ├── src/
│   │   ├── components/
│   │   │   ├── music/           # MusicApp, HomePage, ExplorePage, SearchPage, LibraryPage, NowPlayingBar, Sidebar, TopNavigation
│   │   │   ├── FullscreenPlayer.tsx   # Standard, Kinetic Pop, Focus Word, Kinetic Poster modes
│   │   │   ├── LyricsOverlay.tsx      # Floating always-on-top overlay
│   │   │   ├── LyricsSearchModal.tsx  # Manual lyrics search dialog
│   │   │   ├── SettingsWindow.tsx     # Appearance, layout, YouTube API key & sync settings
│   │   │   └── Word.tsx               # Animated word-level lyric renderer
│   │   ├── hooks/
│   │   │   ├── usePlaybackManager.ts  # Unified PlaybackManager React hook
│   │   │   ├── usePlayback.ts         # Overlay/Fullscreen playback & lyrics hook
│   │   │   └── useSettings.ts         # Persistent settings hook
│   │   ├── services/
│   │   │   ├── lyrics/          # LyricsManager, LiriQoProvider, LRCLIBProvider, parsers, matcher, cache
│   │   │   ├── playback/        # PlaybackManager, PlaybackSource, YouTubePlaybackAdapter, ChromeExtensionAdapter
│   │   │   ├── storage/         # musicLibraryStorage.ts (localStorage persistence)
│   │   │   └── youtube/         # youtubeSearchService.ts (search, oEmbed, playlist import)
│   │   └── styles/
│   │       ├── global.css       # Overlay, Full-Screen Player, and Settings styles
│   │       └── musicApp.css     # Breeze Studio music player styles
│   └── package.json
└── extension/
    ├── manifest.json            # Chrome Manifest V3 extension
    ├── background.js            # Extension service worker
    └── content.js               # YouTube Music DOM/media observer & command handler
```

---

## Getting Started

### 1. Run the Desktop App in Development

```powershell
cd desktop
npm install
npm run dev
```

Useful scripts inside `desktop/`:
- `npm run typecheck` — TypeScript check for both renderer and Electron main/preload
- `npm run build` — Typecheck + production Vite & Electron build

### 2. Load the Chrome Extension (Optional — for Chrome YouTube Music Sync)
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `lyra/extension`.
4. Open `https://music.youtube.com/` and play any song — LYRA will connect automatically over `ws://127.0.0.1:8765`.

### 3. Configure YouTube Search API Key (Optional)
- Open **Settings** inside LYRA and enter a **YouTube Data API v3** key to enable full YouTube music search inside the app. Even without a key, you can paste direct YouTube video links or playlist links (`?list=...`) to play and import them.

---

## Packaging a Windows `.exe`

To build the NSIS installer:
```powershell
cd desktop
npm run package
```

To package a standalone unpacked Windows executable (`release/win-unpacked/Lyra.exe`) directly from the local Electron runtime (offline-friendly):
```powershell
cd desktop
npm run build
npx electron-builder --win --dir --config.electronDist=node_modules/electron/dist --config.win.signAndEditExecutable=false
```

---

## Keyboard Shortcuts & Controls

| Shortcut | Scope | Action |
|---|---|---|
| `Ctrl+Shift+L` | Global | Show / Hide Floating Lyrics Overlay |
| `Ctrl+Shift+K` | Global | Lock / Unlock Overlay Position |
| `Ctrl+Shift+M` | Global | Cycle Overlay Display Mode |
| `Space` | Full-Screen Player | Play / Pause |
| `Esc` | Full-Screen Player | Exit Full-Screen Player |
