import React, { useState } from 'react';
import {
  Sliders,
  Type,
  Palette,
  Monitor,
  Keyboard,
  RotateCcw,
  Music2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
} from 'lucide-react';
import { useSettings } from '../hooks/useSettings';
import type {
  AnimationStyle,
  BackgroundMode,
  DisplayMode,
  PositionPreset,
  TextAlign,
} from '../types/settings';

type SettingsTab = 'display' | 'typography' | 'colors' | 'position' | 'controls';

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

const BACKGROUND_OPTIONS: Array<{ id: BackgroundMode; label: string }> = [
  { id: 'glassmorphism', label: 'Glassmorphism' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'dark_solid', label: 'Dark Solid' },
  { id: 'light_solid', label: 'Light Solid' },
  { id: 'custom', label: 'Custom Color' },
];

const SettingsWindow: React.FC = () => {
  const { settings, monitors, updateSettings, resetSettings } = useSettings();
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'display', label: 'Display & Motion', icon: <Sliders size={15} /> },
    { id: 'typography', label: 'Typography', icon: <Type size={15} /> },
    { id: 'colors', label: 'Colors & Theme', icon: <Palette size={15} /> },
    { id: 'position', label: 'Position & Monitors', icon: <Monitor size={15} /> },
    { id: 'controls', label: 'Shortcuts & System', icon: <Keyboard size={15} /> },
  ];

  return (
    <div className="settings-shell">
      {/* Sidebar */}
      <aside className="settings-sidebar">
        <div className="settings-brand">
          <Music2 size={16} style={{ color: settings.accentColor }} />
          <span>LYRA SETTINGS</span>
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
            onClick={() => updateSettings({ visible: !settings.visible })}
          >
            {settings.visible ? <EyeOff size={13} /> : <Eye size={13} />}
            <span>{settings.visible ? 'Hide Overlay' : 'Show Overlay'}</span>
          </button>
          <button
            className="settings-quick-btn"
            onClick={() => updateSettings({ locked: !settings.locked })}
          >
            {settings.locked ? <Unlock size={13} /> : <Lock size={13} />}
            <span>{settings.locked ? 'Unlock Position' : 'Lock Position'}</span>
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
            <h2>Display Mode</h2>
            <p className="settings-desc">Choose how lyrics are laid out in the floating overlay.</p>
            <div className="settings-card-grid">
              {(
                [
                  { id: 'compact', title: 'Compact', desc: 'Single active line, minimal footprint' },
                  { id: 'expanded', title: 'Expanded', desc: 'Previous, current, and next lyric lines' },
                  { id: 'karaoke', title: 'Karaoke', desc: 'Large centered word-by-word highlight' },
                ] as Array<{ id: DisplayMode; title: string; desc: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  className={`settings-choice-card ${
                    settings.displayMode === m.id ? 'is-selected' : ''
                  }`}
                  onClick={() => updateSettings({ displayMode: m.id })}
                >
                  <strong>{m.title}</strong>
                  <span>{m.desc}</span>
                </button>
              ))}
            </div>

            <h2>Animation Style</h2>
            <p className="settings-desc">Select word highlight motion (playback timestamps remain source of truth).</p>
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

            <h2>Overlay Dimensions</h2>
            <div className="settings-field">
              <label>Width: {settings.width} px</label>
              <input
                type="range"
                min={520}
                max={1400}
                step={10}
                value={settings.width}
                onChange={(e) => updateSettings({ width: Number(e.target.value) })}
              />
            </div>
            <div className="settings-field">
              <label>Height: {settings.height} px</label>
              <input
                type="range"
                min={130}
                max={440}
                step={10}
                value={settings.height}
                onChange={(e) => updateSettings({ height: Number(e.target.value) })}
              />
            </div>
          </section>
        )}

        {activeTab === 'typography' && (
          <section className="settings-section">
            <h2>Typography</h2>
            <p className="settings-desc">Customize font family, scale, spacing, and alignment.</p>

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
            <h2>Background & Surface</h2>
            <p className="settings-desc">Configure backdrop style, opacity, and glass blur.</p>

            <div className="settings-segmented settings-segmented--wrap">
              {BACKGROUND_OPTIONS.map((bg) => (
                <button
                  key={bg.id}
                  className={settings.backgroundMode === bg.id ? 'is-selected' : ''}
                  onClick={() => updateSettings({ backgroundMode: bg.id })}
                >
                  {bg.label}
                </button>
              ))}
            </div>

            <div className="settings-field">
              <label>Opacity: {Math.round(settings.opacity * 100)}%</label>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.02}
                value={settings.opacity}
                onChange={(e) => updateSettings({ opacity: Number(e.target.value) })}
              />
            </div>

            <div className="settings-field">
              <label>Background Blur: {settings.blur} px</label>
              <input
                type="range"
                min={0}
                max={40}
                step={2}
                value={settings.blur}
                onChange={(e) => updateSettings({ blur: Number(e.target.value) })}
              />
            </div>

            <h2>Colors</h2>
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
              <label className="settings-color-item">
                <span>Background Base</span>
                <input
                  type="color"
                  value={settings.backgroundColor}
                  onChange={(e) => updateSettings({ backgroundColor: e.target.value })}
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
          </section>
        )}

        {activeTab === 'position' && (
          <section className="settings-section">
            <h2>Monitor Selection</h2>
            <p className="settings-desc">Choose which connected display hosts the lyrics overlay.</p>

            <div className="settings-list">
              {monitors.map((m) => {
                const isSelected =
                  settings.selectedMonitorId === m.id ||
                  (settings.selectedMonitorId === null && m.isPrimary);
                return (
                  <button
                    key={m.id}
                    className={`settings-list-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => updateSettings({ selectedMonitorId: m.id })}
                  >
                    <div>
                      <strong>{m.label}</strong>
                      <span>
                        Origin ({m.bounds.x}, {m.bounds.y})
                      </span>
                    </div>
                    <span className="settings-radio-dot" />
                  </button>
                );
              })}
            </div>

            <h2>Position Preset</h2>
            <div className="settings-segmented">
              {(['top', 'center', 'bottom', 'custom'] as PositionPreset[]).map((pos) => (
                <button
                  key={pos}
                  className={settings.positionPreset === pos ? 'is-selected' : ''}
                  onClick={() => updateSettings({ positionPreset: pos })}
                >
                  {pos.charAt(0).toUpperCase() + pos.slice(1)}
                </button>
              ))}
            </div>

            <h2>Window Behavior</h2>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.alwaysOnTop}
                onChange={(e) => updateSettings({ alwaysOnTop: e.target.checked })}
              />
              <span>Always on top of other windows</span>
            </label>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.locked}
                onChange={(e) => updateSettings({ locked: e.target.checked })}
              />
              <span>Lock overlay position and size</span>
            </label>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.clickThrough}
                onChange={(e) => updateSettings({ clickThrough: e.target.checked })}
              />
              <span>Click-through mode (mouse passes through overlay; disable via Tray)</span>
            </label>
          </section>
        )}

        {activeTab === 'controls' && (
          <section className="settings-section">
            <h2>Global Keyboard Shortcuts</h2>
            <p className="settings-desc">
              Use Electron accelerator format (e.g. CommandOrControl+Shift+L).
            </p>

            <div className="settings-field">
              <label>Show / Hide Lyrics</label>
              <input
                type="text"
                value={settings.shortcuts.toggleVisibility}
                onChange={(e) =>
                  updateSettings({
                    shortcuts: { ...settings.shortcuts, toggleVisibility: e.target.value },
                  })
                }
              />
            </div>

            <div className="settings-field">
              <label>Lock / Unlock Overlay</label>
              <input
                type="text"
                value={settings.shortcuts.toggleLock}
                onChange={(e) =>
                  updateSettings({
                    shortcuts: { ...settings.shortcuts, toggleLock: e.target.value },
                  })
                }
              />
            </div>

            <div className="settings-field">
              <label>Cycle Display Mode</label>
              <input
                type="text"
                value={settings.shortcuts.cycleMode}
                onChange={(e) =>
                  updateSettings({
                    shortcuts: { ...settings.shortcuts, cycleMode: e.target.value },
                  })
                }
              />
            </div>

            <h2>YouTube Data API v3 (Optional)</h2>
            <p className="settings-desc">
              Add your YouTube Data API v3 key to enable full keyword search inside Lyra Music.
            </p>
            <div className="settings-field">
              <label>YouTube API Key</label>
              <input
                type="text"
                placeholder="AIza..."
                value={settings.youtubeApiKey || ''}
                onChange={(e) => updateSettings({ youtubeApiKey: e.target.value.trim() })}
              />
            </div>

            <h2>System Integration</h2>
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.minimizeToTray}
                onChange={(e) => updateSettings({ minimizeToTray: e.target.checked })}
              />
              <span>Minimize to system tray when hiding overlay</span>
            </label>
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
