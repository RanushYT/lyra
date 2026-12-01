import net from 'net';
import path from 'path';
import crypto from 'crypto';
import type { PlaybackPayload } from './wsServer';

const DISCORD_CLIENT_ID = '1577209542092263465';
const RECONNECT_INTERVAL_MS = 15000;
const SEEK_DRIFT_THRESHOLD_SEC = 2.0;

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

export interface DiscordRpcStatus {
  enabled: boolean;
  connected: boolean;
}

interface DiscordActivity {
  type?: number;
  details?: string;
  state?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  instance?: boolean;
}

function getIpcPath(index: number): string {
  if (process.platform === 'win32') {
    return `\\\\?\\pipe\\discord-ipc-${index}`;
  }
  const base =
    process.env.XDG_RUNTIME_DIR ||
    process.env.TMPDIR ||
    process.env.TMP ||
    process.env.TEMP ||
    '/tmp';
  return path.join(base, `discord-ipc-${index}`);
}

function encodeFrame(opcode: number, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

function clampText(value: string, maxLen = 128): string {
  const trimmed = value.trim();
  if (!trimmed) return 'LYRA';
  if (trimmed.length === 1) return `${trimmed} `;
  return trimmed.slice(0, maxLen);
}

/**
 * Dedicated Discord Rich Presence IPC client running strictly in the Electron main process.
 * Connects over Discord's local RPC pipe without exposing credentials or RPC state to the renderer.
 */
export class DiscordRpcService {
  private readonly clientId: string;
  private enabled = false;
  private connected = false;
  private connecting = false;
  private socket: net.Socket | null = null;
  private recvBuffer = Buffer.alloc(0);
  private reconnectTimer: NodeJS.Timeout | null = null;
  private destroyed = false;

  private lastPayload: PlaybackPayload | null = null;
  private lastSourceLabel = 'LYRA';
  private lastSentTrackKey = '';
  private lastSentPaused: boolean | null = null;
  private lastSentDuration = 0;
  private lastAnchorTimeSec = 0;
  private lastAnchorPerfMs = 0;

  private onStatusChange?: (status: DiscordRpcStatus) => void;

  constructor(
    clientId: string = DISCORD_CLIENT_ID,
    onStatusChange?: (status: DiscordRpcStatus) => void,
  ) {
    this.clientId = clientId;
    this.onStatusChange = onStatusChange;
  }

  public getStatus(): DiscordRpcStatus {
    return {
      enabled: this.enabled,
      connected: this.connected,
    };
  }

  public setEnabled(nextEnabled: boolean): void {
    if (this.destroyed) return;
    if (this.enabled === nextEnabled) return;
    this.enabled = nextEnabled;

    if (!this.enabled) {
      this.stopReconnectLoop();
      this.clearActivity();
      this.disconnectSocket();
      this.notifyStatus();
      return;
    }

    this.notifyStatus();
    this.startReconnectLoop();
    void this.connect();
  }

  public updatePlayback(payload: PlaybackPayload | null, sourceLabel = 'LYRA'): void {
    this.lastPayload = payload;
    this.lastSourceLabel = sourceLabel;

    if (!this.enabled || this.destroyed) return;
    if (!this.connected) return;

    if (!payload) {
      if (this.lastSentTrackKey !== '') {
        this.lastSentTrackKey = '';
        this.lastSentPaused = null;
        this.clearActivity();
      }
      return;
    }

    const trackKey = `${payload.videoId || ''}::${payload.title}::${payload.artist}::${payload.album || ''}::${payload.artwork || ''}`;
    const isPaused = Boolean(payload.paused || payload.buffering);
    const nowPerf = Date.now();

    let expectedElapsed = this.lastAnchorTimeSec;
    if (this.lastSentPaused === false && !isPaused) {
      expectedElapsed += (nowPerf - this.lastAnchorPerfMs) / 1000;
    }

    const trackChanged = trackKey !== this.lastSentTrackKey;
    const stateChanged = isPaused !== this.lastSentPaused;
    const durationChanged = Math.abs((payload.duration || 0) - this.lastSentDuration) > 1.5;
    const seeked = Math.abs(payload.currentTime - expectedElapsed) > SEEK_DRIFT_THRESHOLD_SEC;

    if (!trackChanged && !stateChanged && !durationChanged && !seeked) {
      return;
    }

    this.lastSentTrackKey = trackKey;
    this.lastSentPaused = isPaused;
    this.lastSentDuration = payload.duration || 0;
    this.lastAnchorTimeSec = payload.currentTime;
    this.lastAnchorPerfMs = nowPerf;

    this.sendActivity(payload, sourceLabel);
  }

  public destroy(): void {
    this.destroyed = true;
    this.enabled = false;
    this.stopReconnectLoop();
    this.clearActivity();
    this.disconnectSocket();
  }

  private notifyStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  private startReconnectLoop(): void {
    if (this.reconnectTimer || this.destroyed) return;
    this.reconnectTimer = setInterval(() => {
      if (this.enabled && !this.connected && !this.connecting && !this.destroyed) {
        void this.connect();
      }
    }, RECONNECT_INTERVAL_MS);
  }

  private stopReconnectLoop(): void {
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private async connect(): Promise<void> {
    if (!this.enabled || this.connected || this.connecting || this.destroyed) return;
    this.connecting = true;

    try {
      for (let i = 0; i < 10; i++) {
        if (!this.enabled || this.destroyed) break;
        const sock = await this.tryConnectPipe(getIpcPath(i));
        if (sock) {
          this.attachSocket(sock);
          return;
        }
      }
    } finally {
      this.connecting = false;
    }
  }

  private tryConnectPipe(ipcPath: string): Promise<net.Socket | null> {
    return new Promise((resolve) => {
      let settled = false;
      const sock = net.createConnection(ipcPath);

      const finish = (result: net.Socket | null) => {
        if (settled) return;
        settled = true;
        sock.removeAllListeners();
        if (!result) {
          sock.destroy();
        }
        resolve(result);
      };

      sock.setTimeout(1500, () => finish(null));
      sock.once('error', () => finish(null));
      sock.once('connect', () => {
        sock.setTimeout(0);
        finish(sock);
      });
    });
  }

  private attachSocket(sock: net.Socket): void {
    this.disconnectSocket();
    this.socket = sock;
    this.recvBuffer = Buffer.alloc(0);

    sock.on('data', (chunk) => {
      this.handleData(chunk);
    });

    sock.on('error', () => {
      this.handleDisconnect();
    });

    sock.on('close', () => {
      this.handleDisconnect();
    });

    this.writeFrame(OP_HANDSHAKE, {
      v: 1,
      client_id: this.clientId,
    });
  }

  private handleData(chunk: Buffer): void {
    this.recvBuffer = Buffer.concat([this.recvBuffer, chunk]);

    while (this.recvBuffer.length >= 8) {
      const opcode = this.recvBuffer.readUInt32LE(0);
      const length = this.recvBuffer.readUInt32LE(4);
      if (this.recvBuffer.length < 8 + length) {
        return;
      }

      const bodyBuf = this.recvBuffer.subarray(8, 8 + length);
      this.recvBuffer = this.recvBuffer.subarray(8 + length);

      if (opcode === OP_CLOSE) {
        this.handleDisconnect();
        return;
      }

      if (opcode === OP_PING) {
        this.writeFrame(OP_PONG, {});
        continue;
      }

      if (opcode === OP_FRAME) {
        try {
          const msg = JSON.parse(bodyBuf.toString('utf8')) as {
            cmd?: string;
            evt?: string;
          };
          if (msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            this.connected = true;
            this.lastSentTrackKey = '';
            this.notifyStatus();
            if (this.lastPayload) {
              this.updatePlayback(this.lastPayload, this.lastSourceLabel);
            }
          }
        } catch {
          // Ignore malformed RPC frames
        }
      }
    }
  }

  private handleDisconnect(): void {
    const wasConnected = this.connected;
    this.disconnectSocket();
    if (wasConnected) {
      this.notifyStatus();
    }
  }

  private disconnectSocket(): void {
    this.connected = false;
    this.lastSentTrackKey = '';
    this.lastSentPaused = null;
    if (this.socket) {
      try {
        this.socket.removeAllListeners();
        this.socket.destroy();
      } catch {
        // Ignore cleanup errors
      }
      this.socket = null;
    }
    this.recvBuffer = Buffer.alloc(0);
  }

  private writeFrame(opcode: number, payload: unknown): void {
    if (!this.socket || this.socket.destroyed) return;
    try {
      this.socket.write(encodeFrame(opcode, payload));
    } catch {
      this.handleDisconnect();
    }
  }

  private sendActivity(payload: PlaybackPayload, sourceLabel: string): void {
    const isPaused = Boolean(payload.paused || payload.buffering);
    const stateParts = [payload.artist];
    if (payload.album && payload.album !== 'YouTube' && payload.album !== 'YouTube Music') {
      stateParts.push(payload.album);
    }
    if (isPaused) {
      stateParts.push('Paused');
    }

    const nowMs = Date.now();
    const activity: DiscordActivity = {
      type: 2, // Listening
      details: clampText(payload.title),
      state: clampText(stateParts.join(' · ')),
      assets: {
        large_image:
          payload.artwork && /^https?:\/\//i.test(payload.artwork)
            ? payload.artwork
            : 'lyra_logo',
        large_text: clampText(payload.album || payload.title),
        small_text: clampText(isPaused ? 'Paused · LYRA' : sourceLabel),
      },
      instance: false,
    };

    if (!isPaused) {
      const start = Math.round(nowMs - payload.currentTime * 1000);
      const timestamps: { start: number; end?: number } = { start };
      if (payload.duration > 0) {
        timestamps.end = Math.round(nowMs + Math.max(0, payload.duration - payload.currentTime) * 1000);
      }
      activity.timestamps = timestamps;
    }

    this.writeFrame(OP_FRAME, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity,
      },
      nonce: crypto.randomUUID(),
    });
  }

  private clearActivity(): void {
    if (!this.connected) return;
    this.writeFrame(OP_FRAME, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity: undefined,
      },
      nonce: crypto.randomUUID(),
    });
  }
}
