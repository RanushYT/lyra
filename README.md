# LYRA — Desktop Lyrics Overlay (Stage 5)

**Lyra** is a customizable Windows desktop application that displays animated, word-synchronized song lyrics in a floating, always-on-top glassmorphism overlay, connected in real time to **YouTube Music** via a Chrome Manifest V3 extension.

---

## Key Features

### Stage 1–4 Core
- **Frameless Floating Overlay** with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and minimal `contextBridge` IPC
- **Real-Time YouTube Music Detection** via Chrome MV3 extension (`lyra/extension/`) over a localhost-only WebSocket (`ws://127.0.0.1:8765`) with `chrome-extension://` origin checks and `AUTH` handshake
- **Automatic Multi-Provider Lyrics Retrieval** (`LiriQo` primary + `LRCLIB` secondary) with confidence ranking, `lyricsfile` YAML / LRC / plain parsing, millisecond timestamps, and persistent local caching
- **Word-by-Word & Line Synchronization** using YouTube Music timestamps as the source of truth

### Stage 5 UI, Customization & Desktop Experience
- **Three Display Modes**:
  - **Compact**: Single active lyric line with large readable typography and word highlighting
  - **Expanded**: Previous, current, and next lyric lines with smooth transitions
  - **Karaoke**: Large centered word-by-word highlighting with scale and glow
- **Animation Styles**:
  - `Karaoke Glow`, `Scale & Highlight`, `Smooth Fade`, `Slide Transition`, `Bounce`, `Minimal Highlight`, and `Disabled`
- **Dedicated Settings Window**:
  - **Typography**: Font family, font size, font weight, letter spacing, text alignment
  - **Colors & Background**: `Glassmorphism`, `Transparent`, `Dark Solid`, `Light Solid`, `Custom Color`, opacity slider, blur slider, active/inactive/accent/background color pickers, text glow toggle
  - **Position & Multi-Monitor**: Detect connected displays, move overlay to selected monitor, handle monitor disconnection gracefully, `Top` / `Center` / `Bottom` / `Custom` drag positioning, Lock/Unlock, Always-on-Top, optional Click-Through mode (disabled by default)
  - **Desktop Controls**: System tray icon & menu, global shortcuts (`Ctrl+Shift+L` Show/Hide, `Ctrl+Shift+K` Lock/Unlock, `Ctrl+Shift+M` Cycle Mode), Minimize to Tray, Start with Windows
- **Persistent Settings**: Saved automatically in Electron `userData` (`lyra-settings.json`) and restored across restarts

---

## Installation & Running

```powershell
cd e:\Lyrics\lyra\desktop
npm install
npm run dev
```

Other scripts:
- `npm run typecheck` — TypeScript check (renderer + Electron)
- `npm run build` — Typecheck + production Vite/Electron build
- `npm run package` — Build Windows NSIS installer in `desktop/release/`

### Load the Chrome Extension
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode**, click **Load unpacked**, and select `e:\Lyrics\lyra\extension`.
3. Open `https://music.youtube.com/` and play any song.

---

## Known Limitations (Stage 5)

- **Visual screenshots & 30-minute continuous live playback test:** Automated build, TypeScript checks, WebSocket/lyrics/settings persistence tests ran in this session; visual inspection of all themes/modes, multi-monitor dragging, and a 30-minute continuous YouTube Music playback soak test should be verified interactively on your Windows desktop.
- **Read-only overlay Play/Pause when connected:** Reflects YouTube Music's actual playback state rather than sending remote play/pause commands back to Chrome.
