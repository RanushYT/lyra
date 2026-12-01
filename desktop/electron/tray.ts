import { Menu, Tray, nativeImage } from 'electron';
import zlib from 'zlib';
import type { DisplayMode, LyraSettings } from '../src/types/settings';

function createTrayIconBuffer(size = 16): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf: Buffer) => {
    let c = -1;
    for (let i = 0; i < buf.length; i++) {
      c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
    }
    return (c ^ -1) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.46;
  const innerR = size * 0.2;

  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const idx = row + 1 + x * 4;
      const dist = Math.hypot(x - cx + 0.5, y - cy + 0.5);
      if (dist <= outerR) {
        if (dist <= innerR) {
          raw[idx] = 255;
          raw[idx + 1] = 255;
          raw[idx + 2] = 255;
          raw[idx + 3] = 255;
        } else {
          raw[idx] = 139;
          raw[idx + 1] = 124;
          raw[idx + 2] = 248;
          raw[idx + 3] = 255;
        }
      }
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface TrayActions {
  onToggleVisibility: () => void;
  onToggleLock: () => void;
  onToggleClickThrough: () => void;
  onSetDisplayMode: (mode: DisplayMode) => void;
  onOpenSettings: () => void;
  onOpenMusicApp: () => void;
  onToggleFullscreen: () => void;
  onQuit: () => void;
}

export class LyraTrayManager {
  private tray: Tray | null = null;
  private actions: TrayActions;

  constructor(actions: TrayActions) {
    this.actions = actions;
  }

  public init(settings: LyraSettings): void {
    if (this.tray) return;
    const icon = nativeImage.createFromBuffer(createTrayIconBuffer(16));
    this.tray = new Tray(icon);
    this.tray.setToolTip('Lyrix — Open Music Player');
    this.tray.on('click', () => {
      this.actions.onOpenMusicApp();
    });
    this.tray.on('double-click', () => {
      this.actions.onOpenMusicApp();
    });
    this.updateMenu(settings);
  }

  public updateMenu(settings: LyraSettings): void {
    if (!this.tray) return;
    const menu = Menu.buildFromTemplate([
      {
        label: settings.visible ? 'Hide Lyrics Overlay' : 'Show Lyrics Overlay',
        click: () => this.actions.onToggleVisibility(),
      },
      {
        label: settings.locked ? 'Unlock Overlay Position' : 'Lock Overlay Position',
        type: 'checkbox',
        checked: settings.locked,
        click: () => this.actions.onToggleLock(),
      },
      {
        label: 'Click-Through Mode',
        type: 'checkbox',
        checked: settings.clickThrough,
        click: () => this.actions.onToggleClickThrough(),
      },
      { type: 'separator' },
      {
        label: 'Display Mode',
        submenu: [
          {
            label: 'Compact',
            type: 'radio',
            checked: settings.displayMode === 'compact',
            click: () => this.actions.onSetDisplayMode('compact'),
          },
          {
            label: 'Expanded',
            type: 'radio',
            checked: settings.displayMode === 'expanded',
            click: () => this.actions.onSetDisplayMode('expanded'),
          },
          {
            label: 'Karaoke',
            type: 'radio',
            checked: settings.displayMode === 'karaoke',
            click: () => this.actions.onSetDisplayMode('karaoke'),
          },
        ],
      },
      { type: 'separator' },
      {
        label: 'Open Lyrix Music Player',
        click: () => this.actions.onOpenMusicApp(),
      },
      {
        label: 'Full-Screen Player',
        click: () => this.actions.onToggleFullscreen(),
      },
      {
        label: 'Settings...',
        click: () => this.actions.onOpenSettings(),
      },
      { type: 'separator' },
      {
        label: 'Quit Lyrix',
        click: () => this.actions.onQuit(),
      },
    ]);
    this.tray.setContextMenu(menu);
  }

  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
