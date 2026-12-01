import fs from 'fs';
import path from 'path';
import type { LyricsData, LyricsQuery } from './LyricsProvider';
import { normalizeMetadataText } from './lyricsMatcher';

export interface SavedSongLyricsEntry {
  key: string;
  videoId?: string;
  title: string;
  artist: string;
  offsetMs: number;
  lyrics?: LyricsData;
  updatedAt: number;
}

/**
 * Permanent per-song storage for user-saved lyrics files and audio sync offsets.
 * Unlike LyricsCache, entries here do not expire and survive restarts and retries.
 */
export class SavedLyricsStore {
  private readonly filePath: string | null;
  private byKey = new Map<string, SavedSongLyricsEntry>();
  private byVideoId = new Map<string, SavedSongLyricsEntry>();

  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    this.loadFromDisk();
  }

  public static buildKey(query: Pick<LyricsQuery, 'title' | 'artist'>): string {
    return `${normalizeMetadataText(query.title)}::${normalizeMetadataText(query.artist)}`;
  }

  public get(query: LyricsQuery | null | undefined): SavedSongLyricsEntry | null {
    if (!query || !query.title) return null;

    if (query.videoId) {
      const byVid = this.byVideoId.get(query.videoId);
      if (byVid && normalizeMetadataText(byVid.title) === normalizeMetadataText(query.title)) {
        return byVid;
      }
    }

    const key = SavedLyricsStore.buildKey(query);
    return this.byKey.get(key) ?? null;
  }

  public saveLyrics(
    query: LyricsQuery,
    lyrics: LyricsData,
    offsetMs?: number,
  ): SavedSongLyricsEntry {
    const key = SavedLyricsStore.buildKey(query);
    const existing = this.get(query);
    const entry: SavedSongLyricsEntry = {
      key,
      videoId: query.videoId || lyrics.videoId || existing?.videoId,
      title: query.title || lyrics.title,
      artist: query.artist || lyrics.artist,
      offsetMs: typeof offsetMs === 'number' ? offsetMs : (existing?.offsetMs ?? 0),
      lyrics,
      updatedAt: Date.now(),
    };

    this.byKey.set(key, entry);
    if (entry.videoId) {
      this.byVideoId.set(entry.videoId, entry);
    }
    this.saveToDisk();
    return entry;
  }

  public saveOffset(query: LyricsQuery, offsetMs: number): SavedSongLyricsEntry {
    const key = SavedLyricsStore.buildKey(query);
    const existing = this.get(query);
    const clamped = Math.max(-15000, Math.min(15000, Math.round(offsetMs)));

    const entry: SavedSongLyricsEntry = {
      key,
      videoId: query.videoId || existing?.videoId,
      title: query.title || existing?.title || '',
      artist: query.artist || existing?.artist || '',
      offsetMs: clamped,
      lyrics: existing?.lyrics,
      updatedAt: Date.now(),
    };

    this.byKey.set(key, entry);
    if (entry.videoId) {
      this.byVideoId.set(entry.videoId, entry);
    }
    this.saveToDisk();
    return entry;
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as {
        entries?: SavedSongLyricsEntry[];
      };
      if (!Array.isArray(parsed?.entries)) return;
      for (const entry of parsed.entries) {
        if (!entry || !entry.key) continue;
        this.byKey.set(entry.key, entry);
        if (entry.videoId) {
          this.byVideoId.set(entry.videoId, entry);
        }
      }
    } catch {
      // Ignore corrupt saved lyrics file
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload = {
        entries: Array.from(this.byKey.values()),
      };
      fs.writeFileSync(this.filePath, JSON.stringify(payload), 'utf8');
    } catch {
      // Ignore disk write errors
    }
  }
}
