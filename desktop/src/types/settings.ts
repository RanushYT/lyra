export type DisplayMode = 'compact' | 'expanded' | 'karaoke';

export type AnimationStyle =
  | 'smooth_fade'
  | 'scale_highlight'
  | 'karaoke_glow'
  | 'slide'
  | 'bounce'
  | 'minimal'
  | 'none';

export type BackgroundMode =
  | 'transparent'
  | 'glassmorphism'
  | 'dark_solid'
  | 'light_solid'
  | 'custom';

export type AtmosphereStyle =
  | 'photorealistic'
  | 'anime'
  | 'digital_art'
  | 'minimalist';

export type PositionPreset = 'top' | 'center' | 'bottom' | 'custom';
export type TextAlign = 'left' | 'center' | 'right';

export interface ShortcutSettings {
  toggleVisibility: string;
  toggleLock: string;
  cycleMode: string;
}

export interface LyraSettings {
  themeVersion?: number;
  displayMode: DisplayMode;
  animationStyle: AnimationStyle;
  lyricsOffsetMs: number;

  // Typography
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  textAlign: TextAlign;

  // Colors
  activeWordColor: string;
  inactiveWordColor: string;
  backgroundColor: string;
  accentColor: string;
  textGlow: boolean;

  // Background
  backgroundMode: BackgroundMode;
  opacity: number;
  blur: number;

  // Window & Position
  width: number;
  height: number;
  positionPreset: PositionPreset;
  customX: number | null;
  customY: number | null;
  selectedMonitorId: number | null;
  locked: boolean;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  visible: boolean;

  // Desktop Controls
  shortcuts: ShortcutSettings;
  minimizeToTray: boolean;
  startWithWindows: boolean;
  discordRpcEnabled: boolean;
  youtubeApiKey: string;
  offlineCacheEnabled: boolean;

  // Dynamic Atmosphere
  dynamicAtmosphereEnabled: boolean;
  dynamicAtmosphereStyle: AtmosphereStyle;
  dynamicAtmosphereIntensity: number;
  dynamicAtmosphereSmoothTransition: boolean;
  dynamicAtmosphereArtworkFallback: boolean;
}

export interface MonitorInfo {
  id: number;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
}

export const DEFAULT_LYRA_SETTINGS: LyraSettings = {
  themeVersion: 2,
  displayMode: 'expanded',
  animationStyle: 'karaoke_glow',
  lyricsOffsetMs: 0,

  fontFamily: "'Figtree', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
  fontSize: 25,
  fontWeight: 700,
  letterSpacing: -0.2,
  textAlign: 'center',

  activeWordColor: '#F44C26',
  inactiveWordColor: '#181A1C',
  backgroundColor: '#FFFFFF',
  accentColor: '#F44C26',
  textGlow: true,

  backgroundMode: 'light_solid',
  opacity: 0.95,
  blur: 24,

  width: 620,
  height: 470,
  positionPreset: 'bottom',
  customX: null,
  customY: null,
  selectedMonitorId: null,
  locked: false,
  alwaysOnTop: true,
  clickThrough: false,
  visible: true,

  shortcuts: {
    toggleVisibility: 'CommandOrControl+Shift+L',
    toggleLock: 'CommandOrControl+Shift+K',
    cycleMode: 'CommandOrControl+Shift+M',
  },
  minimizeToTray: true,
  startWithWindows: false,
  discordRpcEnabled: true,
  youtubeApiKey: '',
  offlineCacheEnabled: true,

  dynamicAtmosphereEnabled: false,
  dynamicAtmosphereStyle: 'photorealistic',
  dynamicAtmosphereIntensity: 0.45,
  dynamicAtmosphereSmoothTransition: true,
  dynamicAtmosphereArtworkFallback: true,
};
