export type PlaybackSourceId = 'chrome_extension' | 'youtube_iframe' | 'none';

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export interface PlaybackMetadata {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  /** Duration in seconds (0 if unavailable) */
  duration: number;
  source: PlaybackSourceId;
  videoId?: string;
}

export interface PlaybackSnapshot {
  source: PlaybackSourceId;
  status: PlaybackStatus;
  metadata: PlaybackMetadata | null;
  /** Current playback position in seconds */
  currentTime: number;
  /** Track duration in seconds */
  duration: number;
  /** Volume in [0, 1] */
  volume: number;
  isMuted: boolean;
  connected: boolean;
  errorMessage?: string;
}

export type PlaybackEventMap = {
  stateChanged: PlaybackSnapshot;
  trackChanged: PlaybackMetadata | null;
  playbackStarted: PlaybackSnapshot;
  playbackPaused: PlaybackSnapshot;
  playbackProgress: { currentTime: number; duration: number };
  playbackEnded: PlaybackSnapshot;
  volumeChanged: { volume: number; isMuted: boolean };
  playbackError: { message: string; source: PlaybackSourceId };
  sourceChanged: { previous: PlaybackSourceId; current: PlaybackSourceId };
};

export interface PlaybackSource {
  readonly id: PlaybackSourceId;
  readonly label: string;
  isAvailable(): boolean;
  play(): Promise<void> | void;
  pause(): Promise<void> | void;
  stop?(): Promise<void> | void;
  next(): Promise<void> | void;
  previous(): Promise<void> | void;
  seekTo(seconds: number): Promise<void> | void;
  setVolume(volume: number): Promise<void> | void;
  toggleMute(): Promise<void> | void;
  getState(): PlaybackSnapshot;
  subscribe(listener: (snapshot: PlaybackSnapshot) => void): () => void;
  destroy(): void;
}
