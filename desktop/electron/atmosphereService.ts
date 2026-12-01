import type { PlaybackPayload } from './wsServer';
import type { LyricsResultEvent } from '../src/services/lyrics/LyricsProvider';
import type { AtmosphereStyle, LyraSettings } from '../src/types/settings';
import {
  ANIBG_MOOD_SCENES,
  analyzeSongMood,
  selectAtmosphereBackground,
  type AtmosphereMood,
  type AtmosphereState,
} from '../src/services/atmosphere/dynamicAtmosphereEngine';

const MAX_CACHE = 100;
const MAX_RECENT_IDS = 6;

interface AniBgSearchResultItem {
  id?: string;
  title?: string;
  name?: string;
  image_url?: string;
  url?: string;
  cover?: string;
}

export class AtmosphereService {
  private enabled = false;
  private style: AtmosphereStyle = 'anime';
  private currentPlayback: PlaybackPayload | null = null;
  private currentLyrics: LyricsResultEvent | null = null;
  private currentTrackKey = '';
  private manualVariantOffset = 0;

  private cache = new Map<string, AtmosphereState>();
  private recentImageIds: string[] = [];
  private currentState: AtmosphereState | null = null;
  private requestSeq = 0;

  private readonly onStateChange: (state: AtmosphereState | null) => void;

  constructor(onStateChange: (state: AtmosphereState | null) => void) {
    this.onStateChange = onStateChange;
  }

  public getState(): AtmosphereState | null {
    return this.currentState;
  }

  public applySettings(settings: LyraSettings): void {
    const prevEnabled = this.enabled;
    const prevStyle = this.style;
    this.enabled = Boolean(settings.dynamicAtmosphereEnabled);
    this.style = settings.dynamicAtmosphereStyle || 'anime';

    if (!this.enabled) {
      if (prevEnabled || this.currentState !== null) {
        this.currentState = null;
        this.onStateChange(null);
      }
      return;
    }

    if (!prevEnabled || prevStyle !== this.style) {
      void this.recompute(false);
    }
  }

  public handlePlayback(payload: PlaybackPayload | null): void {
    this.currentPlayback = payload;
    if (!payload) {
      this.currentTrackKey = '';
      if (this.currentState !== null) {
        this.currentState = null;
        this.onStateChange(null);
      }
      return;
    }

    const nextKey = `${payload.videoId || ''}::${payload.title.toLowerCase()}::${payload.artist.toLowerCase()}`;
    if (nextKey === this.currentTrackKey) {
      return; // Do NOT recompute on playback position ticks
    }

    this.currentTrackKey = nextKey;
    this.manualVariantOffset = 0;
    if (this.enabled) {
      void this.recompute(false);
    }
  }

  public handleLyrics(event: LyricsResultEvent): void {
    this.currentLyrics = event;
    if (!this.enabled || !this.currentPlayback) return;
    if (event.state === 'found' || event.state === 'instrumental') {
      void this.recompute(true);
    }
  }

  public refresh(): AtmosphereState | null {
    if (!this.enabled || !this.currentPlayback) return this.currentState;
    this.manualVariantOffset += 1;
    void this.recompute(true);
    return this.currentState;
  }

  private async queryAniBgSearch(
    mood: AtmosphereMood,
  ): Promise<{ id: string; imageUrl: string; label: string } | null> {
    const q = ANIBG_MOOD_SCENES[mood]?.searchQuery;
    if (!q) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(
        `https://anibg.com/api/v1/search?q=${encodeURIComponent(q)}`,
        { signal: controller.signal },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        results?: AniBgSearchResultItem[];
        scenes?: AniBgSearchResultItem[];
        data?: AniBgSearchResultItem[];
      };
      const list = json.results ?? json.scenes ?? json.data ?? [];
      if (!Array.isArray(list) || list.length === 0) return null;

      const withUrl = list.filter((item) => {
        const u = item.image_url || item.url || item.cover;
        return typeof u === 'string' && /^https?:\/\//i.test(u);
      });
      if (withUrl.length === 0) return null;

      const nonRecent = withUrl.filter(
        (item) => item.id && !this.recentImageIds.includes(item.id),
      );
      const pool = nonRecent.length > 0 ? nonRecent : withUrl;
      const picked = pool[this.manualVariantOffset % pool.length];
      const rawUrl = (picked.image_url || picked.url || picked.cover)!;
      const sizedUrl = rawUrl.includes('?') ? rawUrl : `${rawUrl}?w=1280`;

      return {
        id: picked.id || sizedUrl,
        imageUrl: sizedUrl,
        label: picked.title || picked.name || 'AniBG Scene',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async recompute(bypassCache: boolean): Promise<void> {
    if (!this.enabled || !this.currentPlayback) return;

    const trackKey = this.currentTrackKey;
    const cacheKey = `${trackKey}::${this.style}`;
    if (!bypassCache) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        this.currentState = cached;
        this.onStateChange(cached);
        return;
      }
    }

    const seq = ++this.requestSeq;

    try {
      const lyricsText =
        this.currentLyrics?.lyrics?.lines?.map((l) => l.text).join(' ') ?? '';
      const analysis = analyzeSongMood({
        title: this.currentPlayback.title,
        artist: this.currentPlayback.artist,
        album: this.currentPlayback.album,
        lyricsText,
        instrumental: Boolean(this.currentLyrics?.lyrics?.instrumental),
      });

      const direct = selectAtmosphereBackground(
        analysis.mood,
        this.style,
        this.recentImageIds,
        this.manualVariantOffset,
      );

      // Emit immediately with AniBG direct URL so UI updates without waiting
      const immediateState: AtmosphereState = {
        enabled: true,
        trackKey,
        mood: analysis.mood,
        style: this.style,
        provider: this.style === 'minimalist' ? 'Fallback' : 'AniBG',
        imageUrl: direct.imageUrl,
        fallbackUrl: direct.fallbackUrl,
        albumArtwork: this.currentPlayback.artwork,
        sceneLabel: direct.sceneLabel,
        analysisSource: analysis.source,
        updatedAt: Date.now(),
      };

      this.currentState = immediateState;
      this.onStateChange(immediateState);

      let finalId = direct.id;
      let finalState = immediateState;

      // Enrich asynchronously with AniBG JSON search API if not minimalist
      if (this.style !== 'minimalist' && typeof fetch === 'function') {
        const apiMatch = await this.queryAniBgSearch(analysis.mood);
        if (seq !== this.requestSeq || !this.enabled || this.currentTrackKey !== trackKey) {
          return;
        }
        if (apiMatch) {
          finalId = apiMatch.id;
          finalState = {
            ...immediateState,
            provider: 'AniBG',
            imageUrl: apiMatch.imageUrl,
            sceneLabel: `${apiMatch.label} (AniBG)`,
            updatedAt: Date.now(),
          };
          this.currentState = finalState;
          this.onStateChange(finalState);
        }
      }

      this.recentImageIds = [
        finalId,
        ...this.recentImageIds.filter((id) => id !== finalId),
      ].slice(0, MAX_RECENT_IDS);

      if (this.cache.size >= MAX_CACHE) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      this.cache.set(cacheKey, finalState);
    } catch {
      // Never interrupt music playback on atmosphere failure
    }
  }
}
