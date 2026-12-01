import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';

export type ConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';

export type IncomingMessageType =
  | 'AUTH'
  | 'TRACK_CHANGED'
  | 'PLAYBACK_UPDATE'
  | 'PLAYBACK_PAUSED'
  | 'PLAYBACK_RESUMED'
  | 'DISCONNECTED';

export interface PlaybackPayload {
  type: Exclude<IncomingMessageType, 'AUTH' | 'DISCONNECTED'>;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  currentTime: number;
  duration: number;
  paused: boolean;
  buffering?: boolean;
  volume?: number;
  muted?: boolean;
  receivedAt: number;
}

export type PlaybackCommandAction =
  | 'TOGGLE_PLAY'
  | 'NEXT_TRACK'
  | 'PREV_TRACK'
  | 'SEEK'
  | 'SET_VOLUME'
  | 'TOGGLE_MUTE';

export interface PlaybackCommand {
  action: PlaybackCommandAction;
  value?: number;
}

interface WsServerCallbacks {
  onStatusChange: (status: ConnectionStatus) => void;
  onPlaybackEvent: (payload: PlaybackPayload | null) => void;
}

const WS_HOST = '127.0.0.1';
const WS_PORT = 8765;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const AUTH_TIMEOUT_MS = 5000;
const EXPECTED_CLIENT_ID = 'lyra-ytm-extension';
const EXPECTED_PROTOCOL_VERSION = 1;

const VALID_PLAYBACK_TYPES = new Set([
  'TRACK_CHANGED',
  'PLAYBACK_UPDATE',
  'PLAYBACK_PAUSED',
  'PLAYBACK_RESUMED',
]);

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function isAllowedOrigin(origin: string | undefined): boolean {
  // Only allow Chrome extension origins; reject all web origins (http://, https://, etc.)
  return typeof origin === 'string' && origin.startsWith('chrome-extension://');
}

function validateAuthMessage(data: Record<string, unknown>): boolean {
  return (
    data.type === 'AUTH' &&
    data.client === EXPECTED_CLIENT_ID &&
    data.version === EXPECTED_PROTOCOL_VERSION
  );
}

function validatePlaybackMessage(data: Record<string, unknown>): PlaybackPayload | null {
  const { type, videoId, title, artist, album, artwork, currentTime, duration, paused, buffering, volume, muted } = data;

  if (typeof type !== 'string' || !VALID_PLAYBACK_TYPES.has(type)) {
    return null;
  }

  if (videoId !== undefined && (typeof videoId !== 'string' || videoId.length > 64)) {
    return null;
  }

  if (artwork !== undefined && (typeof artwork !== 'string' || artwork.length > 600)) {
    return null;
  }

  if (typeof title !== 'string' || title.trim().length === 0 || title.length > 300) {
    return null;
  }

  if (typeof artist !== 'string' || artist.length > 300) {
    return null;
  }

  if (typeof currentTime !== 'number' || !Number.isFinite(currentTime) || currentTime < 0) {
    return null;
  }

  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0) {
    return null;
  }

  if (typeof paused !== 'boolean') {
    return null;
  }

  if (buffering !== undefined && typeof buffering !== 'boolean') {
    return null;
  }

  const safeArtwork =
    typeof artwork === 'string' &&
    (artwork.startsWith('https://') || artwork.startsWith('http://'))
      ? artwork.trim()
      : undefined;

  return {
    type: type as PlaybackPayload['type'],
    videoId: typeof videoId === 'string' && videoId.trim().length > 0 ? videoId.trim() : undefined,
    title: title.trim(),
    artist: artist.trim(),
    album: typeof album === 'string' && album.trim().length > 0 ? album.trim().slice(0, 300) : undefined,
    artwork: safeArtwork,
    currentTime,
    duration,
    paused,
    buffering: buffering ?? false,
    volume: typeof volume === 'number' && Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : undefined,
    muted: typeof muted === 'boolean' ? muted : undefined,
    receivedAt: Date.now(),
  };
}

/**
 * Local-only WebSocket server for receiving YouTube Music playback state
 * from the Lyra Chrome Extension.
 */
export class LyraWebSocketServer {
  private wss: WebSocketServer | null = null;
  private activeClient: WebSocket | null = null;
  private callbacks: WsServerCallbacks;
  private currentStatus: ConnectionStatus = 'DISCONNECTED';
  private readonly port: number;

  constructor(callbacks: WsServerCallbacks, port: number = WS_PORT) {
    this.callbacks = callbacks;
    this.port = port;
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.currentStatus !== status) {
      this.currentStatus = status;
      this.callbacks.onStatusChange(status);
    }
  }

  public getStatus(): ConnectionStatus {
    return this.currentStatus;
  }

  public sendCommand(cmd: PlaybackCommand): boolean {
    if (!this.activeClient || this.activeClient.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.activeClient.send(JSON.stringify({ type: 'COMMAND', ...cmd }));
    return true;
  }

  public start(): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      host: WS_HOST,
      port: this.port,
      maxPayload: MAX_PAYLOAD_BYTES,
      verifyClient: (info: { origin?: string; req: IncomingMessage }) => {
        const remoteIp = info.req.socket.remoteAddress;
        const origin = info.origin || info.req.headers.origin;

        if (!isLoopbackAddress(remoteIp)) {
          return false;
        }
        if (!isAllowedOrigin(origin)) {
          return false;
        }
        return true;
      },
    });

    this.wss.on('connection', (ws: WebSocket) => {
      let isAuthenticated = false;
      this.setStatus('CONNECTING');

      const authTimer = setTimeout(() => {
        if (!isAuthenticated) {
          ws.close(4001, 'Authentication timeout');
        }
      }, AUTH_TIMEOUT_MS);

      ws.on('message', (rawData) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawData.toString('utf8'));
        } catch {
          return;
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return;
        }

        const record = parsed as Record<string, unknown>;

        if (!isAuthenticated) {
          if (validateAuthMessage(record)) {
            isAuthenticated = true;
            clearTimeout(authTimer);

            // Replace any previous stale client cleanly
            if (this.activeClient && this.activeClient !== ws) {
              this.activeClient.close(4000, 'Replaced by newer connection');
            }
            this.activeClient = ws;
            this.setStatus('CONNECTED');
          } else {
            clearTimeout(authTimer);
            ws.close(4003, 'Unauthorized');
          }
          return;
        }

        if (record.type === 'DISCONNECTED') {
          this.callbacks.onPlaybackEvent(null);
          return;
        }

        const payload = validatePlaybackMessage(record);
        if (payload) {
          this.callbacks.onPlaybackEvent(payload);
        }
      });

      ws.on('close', () => {
        clearTimeout(authTimer);
        if (this.activeClient === ws) {
          this.activeClient = null;
          this.setStatus('DISCONNECTED');
          this.callbacks.onPlaybackEvent(null);
        } else if (!this.activeClient && this.currentStatus === 'CONNECTING') {
          this.setStatus('DISCONNECTED');
        }
      });

      ws.on('error', () => {
        clearTimeout(authTimer);
        if (this.activeClient === ws) {
          this.activeClient = null;
          this.setStatus('DISCONNECTED');
          this.callbacks.onPlaybackEvent(null);
        }
      });
    });

    this.wss.on('error', (err) => {
      console.error('[Lyra WS] Server error:', err.message);
      this.setStatus('DISCONNECTED');
    });
  }

  public stop(): void {
    if (this.activeClient) {
      this.activeClient.close(1001, 'Server shutting down');
      this.activeClient = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.setStatus('DISCONNECTED');
  }
}
