export type SyncLevel = 'word' | 'syllable' | 'line' | 'plain';

export interface LyricWord {
  text: string;
  /** Start timestamp in milliseconds */
  start: number;
  /** End timestamp in milliseconds */
  end: number;
}

export interface LyricLine {
  id: string;
  text: string;
  /** Start timestamp in milliseconds */
  start: number;
  /** End timestamp in milliseconds */
  end: number;
  words?: LyricWord[];
}

export interface LyricsData {
  title: string;
  artist: string;
  album?: string;
  /** Duration in seconds */
  duration?: number;
  videoId?: string;
  provider: string;
  upstreamProvider?: string;
  attribution?: string;
  syncLevel: SyncLevel;
  instrumental?: boolean;
  lines: LyricLine[];
}

export interface LyricsQuery {
  videoId?: string;
  title: string;
  artist: string;
  /** Duration in seconds */
  duration?: number;
}

export interface ProviderCandidate {
  lyrics: LyricsData;
  isExactVideoId?: boolean;
  providerScore?: number;
}

export type LyricsRetrievalState =
  | 'idle'
  | 'searching'
  | 'retrying'
  | 'found'
  | 'not_found'
  | 'instrumental'
  | 'unavailable';

export interface LyricsResultEvent {
  state: LyricsRetrievalState;
  trackKey: string;
  lyrics: LyricsData | null;
  fromCache?: boolean;
  isSaved?: boolean;
  savedOffsetMs?: number;
  message?: string;
}

export interface LyricsProvider {
  readonly name: string;
  fetchLyrics(query: LyricsQuery, signal?: AbortSignal): Promise<ProviderCandidate[]>;
}
