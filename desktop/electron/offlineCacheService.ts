import fs from 'fs';
import path from 'path';
import { net } from 'electron';

export const MAX_OFFLINE_SONGS = 30;

export interface OfflineCachedTrack {
  key: string;
  title: string;
  artist: string;
  videoId?: string;
  audioFile?: string;
  artworkFile?: string;
  bytes: number;
  cachedAt: number;
}

export interface OfflineCacheStats {
  enabled: boolean;
  count: number;
  maxCount: number;
  totalBytes: number;
}

export class OfflineCacheService {
  private readonly dir: string;
  private readonly indexPath: string;
  private enabled = true;
  private entries: OfflineCachedTrack[] = [];
  private inFlight = new Set<string>();

  constructor(baseUserDataDir: string, initialEnabled = true) {
    this.dir = path.join(baseUserDataDir, 'offline-cache');
    this.indexPath = path.join(this.dir, 'index.json');
    this.enabled = initialEnabled;
    this.loadIndex();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getStats(): OfflineCacheStats {
    const totalBytes = this.entries.reduce((acc, e) => acc + (e.bytes || 0), 0);
    return {
      enabled: this.enabled,
      count: this.entries.length,
      maxCount: MAX_OFFLINE_SONGS,
      totalBytes,
    };
  }

  public clear(): OfflineCacheStats {
    for (const entry of this.entries) {
      this.deleteEntryFiles(entry);
    }
    this.entries = [];
    this.saveIndex();
    return this.getStats();
  }

  public async recordTrack(input: {
    key: string;
    title: string;
    artist: string;
    videoId?: string;
    artworkUrl?: string;
    directAudioUrl?: string;
  }): Promise<void> {
    if (!this.enabled) return;
    if (!input.key || this.inFlight.has(input.key)) return;

    // Move existing entry to front (LRU)
    const existingIdx = this.entries.findIndex((e) => e.key === input.key);
    if (existingIdx >= 0) {
      const [existing] = this.entries.splice(existingIdx, 1);
      existing.cachedAt = Date.now();
      this.entries.unshift(existing);
      this.saveIndex();
      return;
    }

    this.inFlight.add(input.key);
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const safeStem = input.key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      let bytes = 0;
      let artworkFile: string | undefined;
      let audioFile: string | undefined;

      // Cache artwork thumbnail locally for offline UI display
      if (input.artworkUrl && /^https?:\/\//i.test(input.artworkUrl)) {
        const artTarget = path.join(this.dir, `${safeStem}.art`);
        const downloaded = await this.downloadToFile(input.artworkUrl, artTarget, 5 * 1024 * 1024);
        if (downloaded > 0) {
          artworkFile = path.basename(artTarget);
          bytes += downloaded;
        }
      }

      // Cache direct audio stream if a direct non-YouTube audio URL is provided
      if (input.directAudioUrl && /^https?:\/\//i.test(input.directAudioUrl)) {
        const extMatch = input.directAudioUrl.split('?')[0].match(/\.(mp3|m4a|ogg|wav|flac|webm)$/i);
        const ext = extMatch ? extMatch[0].toLowerCase() : '.audio';
        const audioTarget = path.join(this.dir, `${safeStem}${ext}`);
        const downloaded = await this.downloadToFile(
          input.directAudioUrl,
          audioTarget,
          40 * 1024 * 1024,
        );
        if (downloaded > 0) {
          audioFile = path.basename(audioTarget);
          bytes += downloaded;
        }
      }

      const entry: OfflineCachedTrack = {
        key: input.key,
        title: input.title,
        artist: input.artist,
        videoId: input.videoId,
        artworkFile,
        audioFile,
        bytes,
        cachedAt: Date.now(),
      };

      this.entries.unshift(entry);
      while (this.entries.length > MAX_OFFLINE_SONGS) {
        const evicted = this.entries.pop();
        if (evicted) this.deleteEntryFiles(evicted);
      }
      this.saveIndex();
    } catch {
      // Never interrupt playback on cache failure
    } finally {
      this.inFlight.delete(input.key);
    }
  }

  private async downloadToFile(
    url: string,
    destPath: string,
    maxBytes: number,
  ): Promise<number> {
    try {
      const res = await net.fetch(url);
      if (!res.ok) return 0;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > maxBytes) return 0;
      fs.writeFileSync(destPath, buf);
      return buf.length;
    } catch {
      return 0;
    }
  }

  private deleteEntryFiles(entry: OfflineCachedTrack): void {
    for (const file of [entry.audioFile, entry.artworkFile]) {
      if (!file) continue;
      try {
        const p = path.join(this.dir, file);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  private loadIndex(): void {
    try {
      if (!fs.existsSync(this.indexPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
      if (Array.isArray(parsed)) {
        this.entries = parsed.slice(0, MAX_OFFLINE_SONGS);
      }
    } catch {
      this.entries = [];
    }
  }

  private saveIndex(): void {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.indexPath, JSON.stringify(this.entries, null, 2), 'utf8');
    } catch {
      // Ignore write errors
    }
  }
}
