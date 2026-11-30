import type { LyricsQuery, ProviderCandidate, SyncLevel } from './LyricsProvider';

const SYNC_LEVEL_BONUS: Record<SyncLevel, number> = {
  word: 0.08,
  syllable: 0.06,
  line: 0.03,
  plain: 0.0,
};

/** Minimum confidence score (0..1+) required to accept a lyrics match */
export const MIN_MATCH_CONFIDENCE = 0.58;

/**
 * Normalize a song title or artist for comparison:
 * - Lowercase, strip diacritics
 * - Remove common version/remaster/video tags in brackets or after dashes
 * - Collapse whitespace & punctuation
 */
export function normalizeMetadataText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(([^)]*(remaster|remastered|official|video|audio|lyrics|live|feat\.?|ft\.?|version|edit|deluxe)[^)]*)\)/gi, ' ')
    .replace(/\[([^\]]*(remaster|remastered|official|video|audio|lyrics|live|feat\.?|ft\.?|version|edit|deluxe)[^\]]*)\]/gi, ' ')
    .replace(/\b(feat\.?|ft\.?|featuring)\b.*$/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text: string): string[] {
  const norm = normalizeMetadataText(text);
  return norm ? norm.split(' ') : [];
}

/**
 * Token + exact-match similarity in [0, 1].
 */
export function computeTextSimilarity(a: string, b: string): number {
  const normA = normalizeMetadataText(a);
  const normB = normalizeMetadataText(b);

  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  if (normA.includes(normB) || normB.includes(normA)) {
    const shorter = Math.min(normA.length, normB.length);
    const longer = Math.max(normA.length, normB.length);
    return 0.75 + 0.25 * (shorter / longer);
  }

  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  return (2 * intersection) / (tokensA.size + tokensB.size);
}

/**
 * Score a candidate against the active track query.
 * Returns -1 if the candidate fails hard constraints (e.g. huge duration mismatch).
 */
export function scoreCandidate(query: LyricsQuery, candidate: ProviderCandidate): number {
  const { lyrics, isExactVideoId } = candidate;

  // Must have either usable lyric lines or be explicitly instrumental
  if (!lyrics.instrumental && lyrics.lines.length === 0) {
    return -1;
  }

  const titleScore = computeTextSimilarity(query.title, lyrics.title);

  // If title is completely unrelated and not an exact videoId match, reject
  if (!isExactVideoId && titleScore < 0.45) {
    return -1;
  }

  const queryArtistKnown =
    query.artist.trim().length > 0 &&
    query.artist.trim().toLowerCase() !== 'unknown artist';

  const artistScore = queryArtistKnown
    ? computeTextSimilarity(query.artist, lyrics.artist)
    : 0.65;

  if (!isExactVideoId && queryArtistKnown && artistScore < 0.3) {
    return -1;
  }

  // Duration check
  let durationScore = 0.7;
  if (
    typeof query.duration === 'number' &&
    query.duration > 0 &&
    typeof lyrics.duration === 'number' &&
    lyrics.duration > 0
  ) {
    const diff = Math.abs(query.duration - lyrics.duration);
    if (diff > 25 && !isExactVideoId) {
      return -1;
    }
    if (diff <= 2) durationScore = 1.0;
    else if (diff <= 5) durationScore = 0.85;
    else if (diff <= 10) durationScore = 0.6;
    else durationScore = 0.25;
  }

  const baseScore = titleScore * 0.48 + artistScore * 0.34 + durationScore * 0.18;
  const videoIdBonus = isExactVideoId ? 0.15 : 0;
  const syncBonus = SYNC_LEVEL_BONUS[lyrics.syncLevel] ?? 0;

  return baseScore + videoIdBonus + syncBonus;
}

/**
 * Select the highest-confidence candidate that meets MIN_MATCH_CONFIDENCE.
 */
export function selectBestCandidate(
  query: LyricsQuery,
  candidates: ProviderCandidate[],
): { candidate: ProviderCandidate; score: number } | null {
  let best: { candidate: ProviderCandidate; score: number } | null = null;

  for (const candidate of candidates) {
    const score = scoreCandidate(query, candidate);
    if (score >= MIN_MATCH_CONFIDENCE) {
      if (!best || score > best.score) {
        best = { candidate, score };
      }
    }
  }

  return best;
}
