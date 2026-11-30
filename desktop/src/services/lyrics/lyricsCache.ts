import fs from 'fs';
import path from 'path';
import type { LyricsData, LyricsQuery, SyncLevel } from './LyricsProvider';
import { normalizeMetadataText } from './lyricsMatcher';

export interface CachedLyricsEntry {
  key: string;
  videoId?: string;
  title: string;
  artist: string;
  provider: string;
  syncLevel: SyncLevel;
  retrievedAt: number;
  lyrics: LyricsData;
}

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CACHE_ENTRIES = 500;

export class LyricsCache {
  private readonly filePath: string | null;
  private readonly ttlMs: number;
  private byKey = new Map<string, CachedLyricsEntry>();
  private byVideoId = new Map<string, CachedLyricsEntry>();

  constructor(filePath: string | null = null, ttlMs: number = DEFAULT_TTL_MS) {
    this.filePath = filePath;
    this.ttlMs = ttlMs;
    this.loadFromDisk();
  }

  public static buildMetadataKey(query: Pick<LyricsQuery, 'title' | 'artist' | 'duration'>): string {
    const normTitle = normalizeMetadataText(query.title);
    const normArtist = normalizeMetadataText(query.artist);
    const durBucket =
      typeof query.duration === 'number' && query.duration > 0
        ? Math.round(query.duration / 2) * 2
        : 0;
    return `${normTitle}::${normArtist}::${durBucket}`;
  }

  public get(query: LyricsQuery): CachedLyricsEntry | null {
    const now = Date.now();

    if (query.videoId) {
      const byVid = this.byVideoId.get(query.videoId);
      if (byVid) {
        const sameTitle =
          normalizeMetadataText(byVid.title) === normalizeMetadataText(query.title);
        if (sameTitle && now - byVid.retrievedAt <= this.ttlMs) {
          return byVid;
        }
        if (now - byVid.retrievedAt > this.ttlMs) {
          this.deleteEntry(byVid);
        }
      }
    }

    const metaKey = LyricsCache.buildMetadataKey(query);
    const byMeta = this.byKey.get(metaKey);
    if (byMeta) {
      if (now - byMeta.retrievedAt <= this.ttlMs) {
        return byMeta;
      }
      this.deleteEntry(byMeta);
    }

    return null;
  }

  public set(query: LyricsQuery, lyrics: LyricsData): CachedLyricsEntry {
    const key = LyricsCache.buildMetadataKey(query);
    const entry: CachedLyricsEntry = {
      key,
      videoId: query.videoId || lyrics.videoId,
      title: lyrics.title,
      artist: lyrics.artist,
      provider: lyrics.provider,
      syncLevel: lyrics.syncLevel,
      retrievedAt: Date.now(),
      lyrics,
    };

    this.byKey.set(key, entry);
    if (entry.videoId) {
      this.byVideoId.set(entry.videoId, entry);
    }

    this.evictIfNeeded();
    this.saveToDisk();
    return entry;
  }

  public invalidate(query: LyricsQuery): void {
    if (query.videoId) {
      const byVid = this.byVideoId.get(query.videoId);
      if (byVid) this.deleteEntry(byVid);
    }
    const metaKey = LyricsCache.buildMetadataKey(query);
    const byMeta = this.byKey.get(metaKey);
    if (byMeta) this.deleteEntry(byMeta);
    this.saveToDisk();
  }

  public clear(): void {
    this.byKey.clear();
    this.byVideoId.clear();
    this.saveToDisk();
  }

  private deleteEntry(entry: CachedLyricsEntry): void {
    this.byKey.delete(entry.key);
    if (entry.videoId) {
      this.byVideoId.delete(entry.videoId);
    }
  }

  private evictIfNeeded(): void {
    if (this.byKey.size <= MAX_CACHE_ENTRIES) return;
    const entries = Array.from(this.byKey.values()).sort((a, b) => a.retrievedAt - b.retrievedAt);
    const toRemove = entries.length - MAX_CACHE_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      this.deleteEntry(entries[i]);
    }
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;

      const now = Date.now();
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as CachedLyricsEntry;
        if (
          typeof entry.key === 'string' &&
          typeof entry.retrievedAt === 'number' &&
          now - entry.retrievedAt <= this.ttlMs &&
          entry.lyrics
        ) {
          this.byKey.set(entry.key, entry);
          if (entry.videoId) {
            this.byVideoId.set(entry.videoId, entry);
          }
        }
      }
    } catch {
      // Degrade gracefully if cache file is corrupted or unreadable
      this.byKey.clear();
      this.byVideoId.clear();
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const entries = Array.from(this.byKey.values());
      const tempPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(entries), 'utf8');
      fs.renameSync(tempPath, this.filePath);
    } catch {
      // Ignore disk write failures gracefully; in-memory cache remains active
    }
  }
}
