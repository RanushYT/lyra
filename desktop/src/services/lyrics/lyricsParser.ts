import { load as loadYaml } from 'js-yaml';
import type { LyricLine, LyricWord, SyncLevel } from './LyricsProvider';

const LRC_LINE_REGEX = /^((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$/;
const LRC_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Parse standard LRC syncedLyrics into millisecond-normalized LyricLine[].
 * Never invents word timestamps.
 */
export function parseLrcLyrics(lrc: string, trackDurationSec?: number): LyricLine[] {
  if (!lrc || typeof lrc !== 'string') return [];

  const parsed: Array<{ start: number; text: string }> = [];

  for (const rawLine of lrc.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const match = trimmed.match(LRC_LINE_REGEX);
    if (!match) continue;

    const tagGroup = match[1];
    const text = match[2].trim();

    let tagMatch: RegExpExecArray | null;
    LRC_TAG_REGEX.lastIndex = 0;
    while ((tagMatch = LRC_TAG_REGEX.exec(tagGroup)) !== null) {
      const minutes = parseInt(tagMatch[1], 10);
      const seconds = parseInt(tagMatch[2], 10);
      const fracRaw = tagMatch[3] || '0';
      const fracMs =
        fracRaw.length === 1
          ? parseInt(fracRaw, 10) * 100
          : fracRaw.length === 2
            ? parseInt(fracRaw, 10) * 10
            : parseInt(fracRaw.slice(0, 3), 10);

      const startMs = minutes * 60_000 + seconds * 1000 + fracMs;
      if (text.length > 0) {
        parsed.push({ start: startMs, text });
      }
    }
  }

  parsed.sort((a, b) => a.start - b.start);

  const trackEndMs =
    typeof trackDurationSec === 'number' && trackDurationSec > 0
      ? Math.round(trackDurationSec * 1000)
      : undefined;

  return parsed.map((item, idx) => {
    const next = parsed[idx + 1];
    const end = next
      ? Math.max(item.start, next.start)
      : trackEndMs && trackEndMs > item.start
        ? trackEndMs
        : item.start + 4000;

    return {
      id: `lrc-${idx}`,
      text: item.text,
      start: item.start,
      end,
    };
  });
}

/**
 * Parse plain (unsynchronized) text lyrics into LyricLine[].
 */
export function parsePlainLyrics(plain: string): LyricLine[] {
  if (!plain || typeof plain !== 'string') return [];

  return plain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((text, idx) => ({
      id: `plain-${idx}`,
      text,
      start: 0,
      end: 0,
    }));
}

interface RawLyricsfileWord {
  text?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
}

interface RawLyricsfileLine {
  text?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
  words?: unknown;
}

interface RawLyricsfileDoc {
  metadata?: {
    title?: unknown;
    artist?: unknown;
    album?: unknown;
    duration_ms?: unknown;
  };
  lines?: unknown;
}

/**
 * Parse LRCLIB `lyricsfile` YAML document.
 * Preserves native millisecond timestamps (`start_ms` / `end_ms`).
 * Only sets syncLevel = 'word' if actual word timestamps are present.
 */
export function parseLyricsfileYaml(yamlContent: string): {
  lines: LyricLine[];
  syncLevel: SyncLevel;
  durationMs?: number;
} | null {
  if (!yamlContent || typeof yamlContent !== 'string') return null;

  let doc: RawLyricsfileDoc | null = null;
  try {
    const loaded = loadYaml(yamlContent);
    if (!loaded || typeof loaded !== 'object') return null;
    doc = loaded as RawLyricsfileDoc;
  } catch {
    return null;
  }

  if (!Array.isArray(doc.lines) || doc.lines.length === 0) {
    return null;
  }

  let hasAnyWordTiming = false;
  let hasAnyLineTiming = false;
  const lines: LyricLine[] = [];

  for (let i = 0; i < doc.lines.length; i++) {
    const rawLine = doc.lines[i] as RawLyricsfileLine;
    if (!rawLine || typeof rawLine !== 'object') continue;

    const text = typeof rawLine.text === 'string' ? rawLine.text.trim() : '';
    if (!text) continue;

    const start =
      typeof rawLine.start_ms === 'number' && Number.isFinite(rawLine.start_ms)
        ? rawLine.start_ms
        : 0;
    const end =
      typeof rawLine.end_ms === 'number' && Number.isFinite(rawLine.end_ms)
        ? rawLine.end_ms
        : start;

    if (start > 0 || end > 0) {
      hasAnyLineTiming = true;
    }

    let words: LyricWord[] | undefined;
    if (Array.isArray(rawLine.words) && rawLine.words.length > 0) {
      const parsedWords: LyricWord[] = [];
      for (const rawWord of rawLine.words as RawLyricsfileWord[]) {
        if (!rawWord || typeof rawWord !== 'object') continue;
        const wText = typeof rawWord.text === 'string' ? rawWord.text.trim() : '';
        if (!wText) continue;

        const wStart =
          typeof rawWord.start_ms === 'number' && Number.isFinite(rawWord.start_ms)
            ? rawWord.start_ms
            : start;
        const wEnd =
          typeof rawWord.end_ms === 'number' && Number.isFinite(rawWord.end_ms)
            ? rawWord.end_ms
            : wStart;

        parsedWords.push({ text: wText, start: wStart, end: wEnd });
      }

      if (parsedWords.length > 0) {
        hasAnyWordTiming = true;
        words = parsedWords;
      }
    }

    lines.push({
      id: `lf-${i}`,
      text,
      start,
      end,
      words,
    });
  }

  if (lines.length === 0) return null;

  const syncLevel: SyncLevel = hasAnyWordTiming
    ? 'word'
    : hasAnyLineTiming
      ? 'line'
      : 'plain';

  const durationMs =
    typeof doc.metadata?.duration_ms === 'number' && Number.isFinite(doc.metadata.duration_ms)
      ? doc.metadata.duration_ms
      : undefined;

  return { lines, syncLevel, durationMs };
}
