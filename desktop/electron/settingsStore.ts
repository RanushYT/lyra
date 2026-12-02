import fs from 'fs';
import path from 'path';
import {
  DEFAULT_LYRA_SETTINGS,
  type LyraSettings,
} from '../src/types/settings';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sanitizeSettings(raw: Partial<LyraSettings>): LyraSettings {
  const merged: LyraSettings = {
    ...DEFAULT_LYRA_SETTINGS,
    ...raw,
    shortcuts: {
      ...DEFAULT_LYRA_SETTINGS.shortcuts,
      ...(raw.shortcuts ?? {}),
    },
  };

  merged.fontSize = clamp(Number(merged.fontSize) || 26, 14, 56);
  merged.fontWeight = clamp(Number(merged.fontWeight) || 600, 300, 800);
  merged.letterSpacing = clamp(Number(merged.letterSpacing) ?? 0.3, -1, 6);
  merged.opacity = clamp(Number(merged.opacity) ?? 0.9, 0.2, 1);
  merged.blur = clamp(Number(merged.blur) ?? 24, 0, 40);
  merged.width = clamp(Number(merged.width) || 620, 460, 1400);
  merged.height = clamp(Number(merged.height) || 470, 140, 820);
  merged.lyricsOffsetMs = clamp(Number(merged.lyricsOffsetMs) || 0, -15000, 15000);
  merged.dynamicAtmosphereIntensity = clamp(
    Number(merged.dynamicAtmosphereIntensity) || 0.45,
    0.15,
    0.85,
  );
  // Never store raw API keys in plaintext settings JSON (managed via encrypted SecretStore)
  merged.youtubeApiKey = '';
  if (typeof raw.offlineCacheEnabled !== 'boolean') {
    merged.offlineCacheEnabled = true;
  }
  // Never start with click-through enabled unless explicitly saved?
  // Prompt: "Do not enable click-through mode by default because users need to interact with the overlay."
  if (typeof raw.clickThrough !== 'boolean') {
    merged.clickThrough = false;
  }

  return merged;
}

export class SettingsStore {
  private readonly filePath: string | null;
  private settings: LyraSettings;

  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    this.settings = this.load();
  }

  public get(): LyraSettings {
    return this.settings;
  }

  public update(patch: Partial<LyraSettings>): LyraSettings {
    this.settings = sanitizeSettings({
      ...this.settings,
      ...patch,
      shortcuts: {
        ...this.settings.shortcuts,
        ...(patch.shortcuts ?? {}),
      },
    });
    this.save();
    return this.settings;
  }

  public reset(): LyraSettings {
    this.settings = sanitizeSettings(DEFAULT_LYRA_SETTINGS);
    this.save();
    return this.settings;
  }

  private load(): LyraSettings {
    if (!this.filePath) {
      return sanitizeSettings({});
    }
    try {
      if (!fs.existsSync(this.filePath)) {
        return sanitizeSettings({});
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LyraSettings>;
      if (parsed && typeof parsed === 'object') {
        // Migrate pre-Breeze saved configs to the Breeze White & Orange theme
        if (!parsed.themeVersion || parsed.themeVersion < 2) {
          return sanitizeSettings({
            ...DEFAULT_LYRA_SETTINGS,
            selectedMonitorId: parsed.selectedMonitorId ?? null,
            shortcuts: parsed.shortcuts ?? DEFAULT_LYRA_SETTINGS.shortcuts,
            minimizeToTray: parsed.minimizeToTray ?? true,
            startWithWindows: parsed.startWithWindows ?? false,
          });
        }
        return sanitizeSettings(parsed);
      }
      return sanitizeSettings({});
    } catch {
      return sanitizeSettings({});
    }
  }

  private save(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.settings, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Fail gracefully without crashing the app
    }
  }
}
