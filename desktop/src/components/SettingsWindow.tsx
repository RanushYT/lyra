import React, { useEffect, useRef, useState } from 'react';
import {
  Sliders,
  Type,
  Palette,
  Settings2,
  RotateCcw,
  Music2,
  Maximize2,
  ShieldCheck,
  KeyRound,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { useSettings } from '../hooks/useSettings';
import type { AnimationStyle, AtmosphereStyle, TextAlign } from '../types/settings';

type SettingsTab = 'display' | 'atmosphere' | 'typography' | 'colors' | 'system';
type FullscreenLyricMode = 'standard' | 'kinetic' | 'focus' | 'poster';

const FULLSCREEN_MODE_KEY = 'lyra:fullscreen:lyric_mode:v1';
const FULLSCREEN_BG_KEY = 'lyra:fullscreen:custom_bg:v1';

const FONT_OPTIONS = [
  { label: 'Figtree (Breeze Default)', value: "'Figtree', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" },
  { label: 'Segoe UI (System)', value: "'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" },
  { label: 'Inter / Modern Sans', value: "'Inter', 'Segoe UI', system-ui, sans-serif" },
  { label: 'Georgia Serif', value: "Georgia, 'Times New Roman', serif" },
  { label: 'Cascadia / Monospace', value: "'Cascadia Code', Consolas, monospace" },
];

const ANIMATION_OPTIONS: Array<{ id: AnimationStyle; label: string; desc: string }> = [
  { id: 'karaoke_glow', label: 'Karaoke Glow', desc: 'Scale highlight with soft accent glow' },
  { id: 'scale_highlight', label: 'Scale & Highlight', desc: 'Crisp scale up on active word' },
  { id: 'smooth_fade', label: 'Smooth Fade', desc: 'Gentle opacity and color transition' },
  { id: 'slide', label: 'Slide Transition', desc: 'Subtle vertical lift on active word' },
  { id: 'bounce', label: 'Bounce', desc: 'Spring physics pop on active word' },
  { id: 'minimal', label: 'Minimal Highlight', desc: 'Color-only transition without motion' },
  { id: 'none', label: 'Disabled', desc: 'Instant switching with zero animation' },
];

const FULLSCREEN_MODE_OPTIONS: Array<{
  id: FullscreenLyricMode;
  title: string;
  desc: string;
}> = [
  { id: 'standard', title: 'Standard', desc: 'Album cover on left with synced lyrics list' },
  { id: 'kinetic', title: 'Kinetic Pop', desc: 'Floating lyric cloud around active phrase' },
  { id: 'focus', title: 'Focus Word', desc: 'Centered spotlight with subtle line previews' },
  { id: 'poster', title: 'Kinetic Poster', desc: 'Bold stacked typography with calm upcoming lines' },
];

interface SettingsWindowProps {
  embedded?: boolean;
}

const SettingsWindow: React.FC<SettingsWindowProps> = ({ embedded = false }) => {
  const { settings, updateSettings, resetSettings } = useSettings();
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');
  const [fullscreenMode, setFullscreenMode] = useState<FullscreenLyricMode>(() => {
    try {
      const saved = localStorage.getItem(FULLSCREEN_MODE_KEY);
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
  const [apiKeyStatus, setApiKeyStatus] = useState<{
    configured: boolean;
    source: 'custom' | 'env' | 'none';
  }>({ configured: false, source: 'none' });
  const [discordStatus, setDiscordStatus] = useState<{
    enabled: boolean;
    connected: boolean;
  }>({ enabled: true, connected: false });
  const [atmosphereInfo, setAtmosphereInfo] = useState<{
    mood: string;
    sceneLabel: string;
    analysisSource: string;
  } | null>(null);
  const [offlineStats, setOfflineStats] = useState<{
    enabled: boolean;
    count: number;
    maxCount: number;
    totalBytes: number;
  }>({ enabled: true, count: 0, maxCount: 30, totalBytes: 0 });
  const [customApiKeyDraft, setCustomApiKeyDraft] = useState('');
  const [showApiOverride, setShowApiOverride] = useState(false);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [customBg, setCustomBg] = useState<string | null>(() => {
    try {
      return localStorage.getItem(FULLSCREEN_BG_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    void window.lyraAPI?.getApiKeyStatus().then((status) => {
      if (status) setApiKeyStatus(status);
    });
    void window.lyraAPI?.getDiscordRpcStatus().then((status) => {
      if (status) setDiscordStatus(status);
    });
    void window.lyraAPI?.getOfflineCacheStats().then((stats) => {
      if (stats) setOfflineStats(stats);
    });
    void window.lyraAPI?.getAtmosphereState().then((st) => {
      if (st) {
        setAtmosphereInfo({
          mood: st.mood,
          sceneLabel: st.sceneLabel,
          analysisSource: st.analysisSource,
        });
      } else {
        setAtmosphereInfo(null);
      }
    });
    const unsubAtm = window.lyraAPI?.onAtmosphereUpdate((st) => {
      if (st) {
        setAtmosphereInfo({
          mood: st.mood,
          sceneLabel: st.sceneLabel,
          analysisSource: st.analysisSource,
        });
      } else {
        setAtmosphereInfo(null);
      }
    });
    return () => {
      unsubAtm?.();
    };
  }, [settings.discordRpcEnabled, settings.dynamicAtmosphereEnabled, settings.dynamicAtmosphereStyle]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FULLSCREEN_BG_KEY) setCustomBg(e.newValue);
    };
    const onCustomBg = (e: Event) => {
      setCustomBg((e as CustomEvent<string | null>).detail ?? null);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('lyra:custom-bg-changed', onCustomBg);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('lyra:custom-bg-changed', onCustomBg);
    };
  }, []);

  const handleSelectCustomBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomBg(reader.result);
        try {
          localStorage.setItem(FULLSCREEN_BG_KEY, reader.result);
          window.dispatchEvent(new CustomEvent('lyra:custom-bg-changed', { detail: reader.result }));
        } catch {
          // Ignore quota errors
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetCustomBg = () => {
    setCustomBg(null);
    try {
      localStorage.removeItem(FULLSCREEN_BG_KEY);
      window.dispatchEvent(new CustomEvent('lyra:custom-bg-changed', { detail: null }));
    } catch {
      // Ignore
    }
  };

  const handleSelectFullscreenMode = (mode: FullscreenLyricMode) => {
    setFullscreenMode(mode);
    try {
      localStorage.setItem(FULLSCREEN_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'display', label: 'Full-Screen & Motion', icon: <Sliders size={15} /> },
    { id: 'atmosphere', label: 'Dynamic Atmosphere', icon: <Sparkles size={15} /> },
    { id: 'typography', label: 'Typography', icon: <Type size={15} /> },
    { id: 'colors', label: 'Colors & Theme', icon: <Palette size={15} /> },
    { id: 'system', label: 'API & System', icon: <Settings2 size={15} /> },
  ];

  const isDarkTheme = settings.backgroundMode === 'dark_solid';

  return (
    <div className={`settings-shell ${embedded ? 'is-embedded' : ''}`}>
      {/* Sidebar */}
      <aside className="settings-sidebar">
        <div className="settings-brand">
          <Music2 size={16} style={{ color: settings.accentColor }} />
          <span>LYRIX SETTINGS</span>
        </div>

        <nav className="settings-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`settings-nav-item ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-sidebar-footer">
          <button
            className="settings-quick-btn"
            onClick={() => void window.lyraAPI?.toggleFullscreen(true)}
          >
            <Maximize2 size={13} />
            <span>Open Full-Screen Player</span>
          </button>
          <button className="settings-reset-btn" onClick={resetSettings}>
            <RotateCcw size={13} />
            <span>Reset Defaults</span>
          </button>
        </div>
      </aside>

      {/* Content */}
      <main className="settings-content">
        {activeTab === 'display' && (
          <section className="settings-section">
            <h2>Full-Screen Lyric Style</h2>
            <p className="settings-desc">
              Choose how lyrics are presented in the Full-Screen Player.
            </p>
            <div className="settings-card-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {FULLSCREEN_MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  className={`settings-choice-card ${
                    fullscreenMode === m.id ? 'is-selected' : ''
                  }`}
                  onClick={() => handleSelectFullscreenMode(m.id)}
                >
                  <div className="settings-choice-head">
                    <strong>{m.title}</strong>
                    {fullscreenMode === m.id && <span className="settings-choice-dot" />}
                  </div>
                  <span>{m.desc}</span>
                </button>
              ))}
            </div>

            <h2>Word Animation Style</h2>
            <p className="settings-desc">
              Select word highlight motion (playback timestamps remain source of truth).
            </p>
            <div className="settings-list">
              {ANIMATION_OPTIONS.map((anim) => (
                <button
                  key={anim.id}
                  className={`settings-list-row ${
                    settings.animationStyle === anim.id ? 'is-selected' : ''
                  }`}
                  onClick={() => updateSettings({ animationStyle: anim.id })}
                >
                  <div>
                    <strong>{anim.label}</strong>
                    <span>{anim.desc}</span>
                  </div>
                  <span className="settings-radio-dot" />
                </button>
              ))}
            </div>

            <h2>Lyrics Sync Offset</h2>
            <p className="settings-desc">
              Manually shift lyrics earlier (+) or later (-) if they are out of sync with audio.
            </p>
            <div className="settings-field">
              <label>
                Offset: {settings.lyricsOffsetMs > 0 ? '+' : ''}
                {((settings.lyricsOffsetMs || 0) / 1000).toFixed(1)} s
              </label>
              <input
                type="range"
                min={-5000}
                max={5000}
                step={100}
                value={settings.lyricsOffsetMs || 0}
                onChange={(e) => updateSettings({ lyricsOffsetMs: Number(e.target.value) })}
              />
            </div>
          </section>
        )}

        {activeTab === 'atmosphere' && (
          <section className="settings-section">
            <h2>Dynamic Atmosphere (Powered by AniBG)</h2>
            <p className="settings-desc">
              Automatically adapts the player background using AniBG anime scenery based on the emotional mood and lyrics of the currently playing song.
            </p>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.dynamicAtmosphereEnabled}
                onChange={(e) => updateSettings({ dynamicAtmosphereEnabled: e.target.checked })}
              />
              <span>Enable Dynamic Atmosphere</span>
            </label>

            <h2>Visual Style</h2>
            <p className="settings-desc">Choose the visual aesthetic used for mood-matched backgrounds.</p>
            <div className="settings-card-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {(
                [
                  { id: 'anime', title: 'Anime (AniBG)', desc: 'Crisp AniBG anime scenery matching song mood' },
                  { id: 'photorealistic', title: 'Soft Cinematic', desc: 'Balanced cinematic AniBG atmosphere' },
                  { id: 'digital_art', title: 'Digital Art', desc: 'Vibrant saturated AniBG color treatment' },
                  { id: 'minimalist', title: 'Minimalist', desc: 'Clean mood gradients without photography' },
                ] as Array<{ id: AtmosphereStyle; title: string; desc: string }>
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`settings-choice-card ${
                    settings.dynamicAtmosphereStyle === st.id ? 'is-selected' : ''
                  }`}
                  onClick={() => updateSettings({ dynamicAtmosphereStyle: st.id })}
                >
                  <div className="settings-choice-head">
                    <strong>{st.title}</strong>
                    {settings.dynamicAtmosphereStyle === st.id && (
                      <span className="settings-choice-dot" />
                    )}
                  </div>
                  <span>{st.desc}</span>
                </button>
              ))}
            </div>

            <div className="settings-field">
              <label>
                Background Intensity: {Math.round(settings.dynamicAtmosphereIntensity * 100)}%
              </label>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.05}
                value={settings.dynamicAtmosphereIntensity}
                onChange={(e) =>
                  updateSettings({ dynamicAtmosphereIntensity: Number(e.target.value) })
                }
              />
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.dynamicAtmosphereSmoothTransition}
                onChange={(e) =>
                  updateSettings({ dynamicAtmosphereSmoothTransition: e.target.checked })
                }
              />
              <span>Smooth crossfade transitions between songs</span>
            </label>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.dynamicAtmosphereArtworkFallback}
                onChange={(e) =>
                  updateSettings({ dynamicAtmosphereArtworkFallback: e.target.checked })
                }
              />
              <span>Use album artwork as fallback if image retrieval fails</span>
            </label>

            <div className="settings-bg-card">
              <div className="settings-bg-meta">
                <strong>
                  {atmosphereInfo
                    ? `Current Mood: ${atmosphereInfo.mood.toUpperCase()}`
                    : settings.dynamicAtmosphereEnabled
                      ? 'Waiting for active song'
                      : 'Dynamic Atmosphere Disabled'}
                </strong>
                <span>
                  {atmosphereInfo
                    ? `${atmosphereInfo.sceneLabel} (${atmosphereInfo.analysisSource === 'lyrics+metadata' ? 'Lyrics + Metadata' : 'Metadata'})`
                    : 'Play any song to analyze its mood and set the atmosphere'}
                </span>
              </div>
              <button
                type="button"
                className="settings-quick-btn"
                disabled={!settings.dynamicAtmosphereEnabled}
                onClick={() => void window.lyraAPI?.refreshAtmosphere()}
              >
                <RefreshCw size={13} />
                <span>Refresh Background</span>
              </button>
            </div>
          </section>
        )}

        {activeTab === 'typography' && (
          <section className="settings-section">
            <h2>Typography</h2>
            <p className="settings-desc">
              Customize font family, scale, spacing, and alignment for Full-Screen Lyrics.
            </p>

            <div className="settings-field">
              <label>Font Family</label>
              <select
                value={settings.fontFamily}
                onChange={(e) => updateSettings({ fontFamily: e.target.value })}
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label>Font Size: {settings.fontSize} px</label>
              <input
                type="range"
                min={14}
                max={56}
                step={1}
                value={settings.fontSize}
                onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
              />
            </div>

            <div className="settings-field">
              <label>Font Weight: {settings.fontWeight}</label>
              <input
                type="range"
                min={300}
                max={800}
                step={100}
                value={settings.fontWeight}
                onChange={(e) => updateSettings({ fontWeight: Number(e.target.value) })}
              />
            </div>

            <div className="settings-field">
              <label>Letter Spacing: {settings.letterSpacing} px</label>
              <input
                type="range"
                min={-1}
                max={6}
                step={0.5}
                value={settings.letterSpacing}
                onChange={(e) => updateSettings({ letterSpacing: Number(e.target.value) })}
              />
            </div>

            <div className="settings-field">
              <label>Text Alignment</label>
              <div className="settings-segmented">
                {(['left', 'center', 'right'] as TextAlign[]).map((align) => (
                  <button
                    key={align}
                    className={settings.textAlign === align ? 'is-selected' : ''}
                    onClick={() => updateSettings({ textAlign: align })}
                  >
                    {align.charAt(0).toUpperCase() + align.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'colors' && (
          <section className="settings-section">
            <h2>Full-Screen Appearance</h2>
            <p className="settings-desc">
              Switch between Light Breeze and Dark Studio backgrounds in Full-Screen mode.
            </p>

            <div className="settings-segmented">
              <button
                className={!isDarkTheme ? 'is-selected' : ''}
                onClick={() => updateSettings({ backgroundMode: 'light_solid' })}
              >
                Light Breeze
              </button>
              <button
                className={isDarkTheme ? 'is-selected' : ''}
                onClick={() => updateSettings({ backgroundMode: 'dark_solid' })}
              >
                Dark Studio
              </button>
            </div>

            <h2>Lyric Colors</h2>
            <div className="settings-color-grid">
              <label className="settings-color-item">
                <span>Active Word</span>
                <input
                  type="color"
                  value={settings.activeWordColor}
                  onChange={(e) => updateSettings({ activeWordColor: e.target.value })}
                />
              </label>
              <label className="settings-color-item">
                <span>Inactive Word</span>
                <input
                  type="color"
                  value={settings.inactiveWordColor}
                  onChange={(e) => updateSettings({ inactiveWordColor: e.target.value })}
                />
              </label>
              <label className="settings-color-item">
                <span>Accent Color</span>
                <input
                  type="color"
                  value={settings.accentColor}
                  onChange={(e) => updateSettings({ accentColor: e.target.value })}
                />
              </label>
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.textGlow}
                onChange={(e) => updateSettings({ textGlow: e.target.checked })}
              />
              <span>Enable active word text glow</span>
            </label>

            <h2>Full-Screen Background Image</h2>
            <p className="settings-desc">
              Upload a custom background photo for Full-Screen mode, or reset to the default theme.
            </p>
            <div className="settings-bg-card">
              <div
                className="settings-bg-preview"
                style={
                  customBg
                    ? { backgroundImage: `url(${customBg})` }
                    : undefined
                }
              >
                {!customBg && <ImagePlus size={20} />}
              </div>
              <div className="settings-bg-meta">
                <strong>{customBg ? 'Custom Background Active' : 'Default Theme Background'}</strong>
                <span>
                  {customBg
                    ? 'Displayed behind Full-Screen lyrics with an adaptive readability scrim'
                    : 'Using Breeze Light / Dark Studio gradient'}
                </span>
              </div>
              <div className="settings-bg-actions">
                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleSelectCustomBg}
                />
                <button
                  type="button"
                  className="settings-quick-btn"
                  onClick={() => bgFileInputRef.current?.click()}
                >
                  <ImagePlus size={14} />
                  <span>{customBg ? 'Change Image' : 'Choose Image'}</span>
                </button>
                {customBg && (
                  <button
                    type="button"
                    className="settings-reset-btn"
                    onClick={handleResetCustomBg}
                  >
                    <RotateCcw size={13} />
                    <span>Reset to Default</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'system' && (
          <section className="settings-section">
            <h2>YouTube Data API v3</h2>
            <p className="settings-desc">
              Keys are stored strictly in the Electron main process (via .env or Windows DPAPI encryption) and never exposed to the renderer.
            </p>
            <div className="settings-api-card">
              <div className="settings-api-header">
                <div className="settings-api-status-left">
                  <div className={`settings-api-icon ${apiKeyStatus.configured ? 'is-ok' : ''}`}>
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <strong>
                      {apiKeyStatus.source === 'custom'
                        ? 'Custom Encrypted Key'
                        : apiKeyStatus.source === 'env'
                          ? 'Built-in Studio Key'
                          : 'No API Key Configured'}
                    </strong>
                    <span>
                      {apiKeyStatus.configured
                        ? 'Encrypted & secured in main process'
                        : 'Optional — add a key for full keyword search'}
                    </span>
                  </div>
                </div>

                <div className="settings-api-actions">
                  {apiKeyStatus.configured && (
                    <span className="settings-api-badge">ACTIVE</span>
                  )}
                  <button
                    type="button"
                    className="settings-api-toggle-btn"
                    onClick={() => setShowApiOverride((v) => !v)}
                  >
                    <KeyRound size={13} />
                    <span>{showApiOverride ? 'Cancel' : 'Change Key'}</span>
                    {showApiOverride ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>
              </div>

              {showApiOverride && (
                <div className="settings-api-expand">
                  <div className="settings-api-input-row">
                    <input
                      type="password"
                      autoComplete="off"
                      placeholder="Paste YouTube Data API v3 key (AIza...)..."
                      value={customApiKeyDraft}
                      onChange={(e) => setCustomApiKeyDraft(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="settings-api-save-btn"
                      disabled={!customApiKeyDraft.trim()}
                      onClick={async () => {
                        if (!window.lyraAPI?.setYouTubeApiKey) return;
                        const next = await window.lyraAPI.setYouTubeApiKey(customApiKeyDraft.trim());
                        setApiKeyStatus(next);
                        setCustomApiKeyDraft('');
                        setShowApiOverride(false);
                      }}
                    >
                      Save Key
                    </button>
                    {apiKeyStatus.source === 'custom' && (
                      <button
                        type="button"
                        className="settings-reset-btn"
                        onClick={async () => {
                          if (!window.lyraAPI?.setYouTubeApiKey) return;
                          const next = await window.lyraAPI.setYouTubeApiKey('');
                          setApiKeyStatus(next);
                          setShowApiOverride(false);
                        }}
                      >
                        Reset to Built-in
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <h2>Discord Rich Presence</h2>
            <p className="settings-desc">
              Automatically display your currently playing song, artist, artwork, and elapsed time on Discord.
            </p>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.discordRpcEnabled}
                onChange={(e) => updateSettings({ discordRpcEnabled: e.target.checked })}
              />
              <span>
                Enable Discord Rich Presence{' '}
                <strong style={{ marginLeft: 6, fontSize: 12, color: discordStatus.connected ? '#0d9488' : '#6b7280' }}>
                  ({!settings.discordRpcEnabled
                    ? 'Disabled'
                    : discordStatus.connected
                      ? 'Connected to Discord'
                      : 'Waiting for Discord'})
                </strong>
              </span>
            </label>

            <h2>Offline Storage (Last 30 Songs)</h2>
            <p className="settings-desc">
              Automatically saves track metadata, cover artwork, lyrics, and direct audio streams for your last 30 played songs locally. Note: Official YouTube IFrame streams require an active internet connection.
            </p>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.offlineCacheEnabled}
                onChange={(e) => updateSettings({ offlineCacheEnabled: e.target.checked })}
              />
              <span>
                Cache last 30 played songs for offline storage{' '}
                <strong style={{ marginLeft: 6, fontSize: 12, color: '#6b7280' }}>
                  ({offlineStats.count}/{offlineStats.maxCount} songs ·{' '}
                  {(offlineStats.totalBytes / (1024 * 1024)).toFixed(1)} MB)
                </strong>
              </span>
            </label>
            <div style={{ marginTop: 8, marginBottom: 16 }}>
              <button
                type="button"
                className="settings-reset-btn"
                onClick={async () => {
                  const next = await window.lyraAPI?.clearOfflineCache();
                  if (next) setOfflineStats(next);
                }}
              >
                Clear Offline Cache
              </button>
            </div>

            <h2>System Integration</h2>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.startWithWindows}
                onChange={(e) => updateSettings({ startWithWindows: e.target.checked })}
              />
              <span>Start Lyra automatically with Windows</span>
            </label>
          </section>
        )}
      </main>
    </div>
  );
};

export default SettingsWindow;
