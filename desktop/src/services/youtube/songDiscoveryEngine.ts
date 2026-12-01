export type SearchMode = 'original_first' | 'all_versions' | 'audio_only';

export type ResultConfidence = 'high' | 'medium' | 'low';

export interface RawYouTubeCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
  description?: string;
  artworkUrl?: string;
  durationSec: number;
  querySource?: string;
}

export interface RankedYouTubeResult extends RawYouTubeCandidate {
  id: string;
  artist: string;
  album: string;
  score: number;
  confidence: ResultConfidence;
  isOfficial: boolean;
  isTopicChannel: boolean;
  versionTag?: string;
}

export interface ParsedSearchIntent {
  raw: string;
  normalized: string;
  artistHint: string;
  songHint: string;
  tokens: string[];
}

const PENALTY_RULES: Array<{
  pattern: RegExp;
  label: string;
  penaltyOriginal: number;
  penaltyAudio: number;
  penaltyAll: number;
}> = [
  { pattern: /\bkaraoke\b/i, label: 'Karaoke', penaltyOriginal: 55, penaltyAudio: 55, penaltyAll: 12 },
  { pattern: /\bnightcore\b/i, label: 'Nightcore', penaltyOriginal: 55, penaltyAudio: 55, penaltyAll: 12 },
  { pattern: /\bslowed\b|\breverb\b/i, label: 'Slowed / Reverb', penaltyOriginal: 52, penaltyAudio: 52, penaltyAll: 10 },
  { pattern: /\bsped\s*up\b/i, label: 'Sped Up', penaltyOriginal: 50, penaltyAudio: 50, penaltyAll: 10 },
  { pattern: /\b8d\s*audio\b/i, label: '8D Audio', penaltyOriginal: 45, penaltyAudio: 45, penaltyAll: 8 },
  { pattern: /\bcover\b/i, label: 'Cover', penaltyOriginal: 45, penaltyAudio: 45, penaltyAll: 10 },
  { pattern: /\binstrumental\b/i, label: 'Instrumental', penaltyOriginal: 38, penaltyAudio: 38, penaltyAll: 8 },
  { pattern: /\bfan\s*made\b|\bfanmade\b/i, label: 'Fan-Made', penaltyOriginal: 40, penaltyAudio: 40, penaltyAll: 10 },
  { pattern: /\bremix\b/i, label: 'Remix', penaltyOriginal: 30, penaltyAudio: 30, penaltyAll: 5 },
  { pattern: /\blive\b|\bconcert\b|\btour\b/i, label: 'Live', penaltyOriginal: 26, penaltyAudio: 32, penaltyAll: 5 },
  { pattern: /\blyrics?\s*video\b|\blyric\s*video\b/i, label: 'Lyric Video', penaltyOriginal: 14, penaltyAudio: 12, penaltyAll: 2 },
];

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripNoiseSuffixes(title: string): string {
  return title
    .replace(/\((?:official\s*(?:music\s*)?(?:video|audio|hd|4k|lyric\s*video)?|audio|hd|4k|explicit)\)/gi, '')
    .replace(/\[(?:official\s*(?:music\s*)?(?:video|audio|hd|4k)?|audio|hd|4k|explicit)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSearchIntent(rawQuery: string): ParsedSearchIntent {
  const raw = rawQuery.trim();
  const normalized = normalizeText(raw);

  let artistHint = '';
  let songHint = raw;

  const dashMatch = raw.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  const byMatch = raw.match(/^(.+?)\s+\bby\b\s+(.+)$/i);

  if (dashMatch) {
    artistHint = dashMatch[1].trim();
    songHint = dashMatch[2].trim();
  } else if (byMatch) {
    songHint = byMatch[1].trim();
    artistHint = byMatch[2].trim();
  }

  const tokens = normalized.split(' ').filter((t) => t.length > 1);
  return {
    raw,
    normalized,
    artistHint,
    songHint,
    tokens,
  };
}

/**
 * Generate multiple complementary search queries from the user's input
 * to surface official recordings, Topic audio tracks, and exact matches.
 */
export function buildSearchQueries(rawQuery: string, mode: SearchMode = 'original_first'): string[] {
  const intent = parseSearchIntent(rawQuery);
  if (!intent.raw) return [];

  const base = intent.artistHint
    ? `${intent.artistHint} ${intent.songHint}`.trim()
    : intent.raw;
  const flipped = intent.artistHint
    ? `${intent.songHint} ${intent.artistHint}`.trim()
    : intent.raw;

  const candidates =
    mode === 'audio_only'
      ? [
          `${base} Official Audio`,
          `${flipped} Topic`,
          base,
        ]
      : [
          `${base} Official Audio`,
          `${base} Official Music Video`,
          base,
          `${flipped} Topic`,
        ];

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const q of candidates) {
    const key = q.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(q.trim());
  }
  return unique;
}

export function deduplicateCandidates(items: RawYouTubeCandidate[]): RawYouTubeCandidate[] {
  const map = new Map<string, RawYouTubeCandidate>();
  for (const item of items) {
    if (!item.videoId) continue;
    const existing = map.get(item.videoId);
    if (!existing) {
      map.set(item.videoId, item);
    } else {
      // Keep richer metadata if a later query returned duration or description
      map.set(item.videoId, {
        ...existing,
        durationSec: existing.durationSec > 0 ? existing.durationSec : item.durationSec,
        description: existing.description || item.description,
        artworkUrl: existing.artworkUrl || item.artworkUrl,
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Score, rank, and tag YouTube candidates so official original recordings
 * appear first while preserving user choice for alternate versions.
 */
export function rankAndScoreResults(
  candidates: RawYouTubeCandidate[],
  rawQuery: string,
  mode: SearchMode = 'original_first',
): RankedYouTubeResult[] {
  const intent = parseSearchIntent(rawQuery);
  const queryNorm = intent.normalized;
  const songNorm = normalizeText(intent.songHint);
  const artistNorm = normalizeText(intent.artistHint);
  const unique = deduplicateCandidates(candidates);

  const scored = unique.map((item): RankedYouTubeResult => {
    const title = item.title || 'Untitled';
    const cleanTitle = stripNoiseSuffixes(title);
    const titleNorm = normalizeText(title);
    const cleanTitleNorm = normalizeText(cleanTitle);
    const channelRaw = item.channelTitle || 'YouTube';
    const isTopicChannel = /\s*-\s*Topic$/i.test(channelRaw);
    const cleanChannel = channelRaw.replace(/\s*-\s*Topic$/i, '').trim();
    const channelNorm = normalizeText(cleanChannel);
    const descNorm = normalizeText(item.description || '');

    let score = 0;
    let hasOfficialEvidence = false;
    let penaltyCount = 0;
    let versionTag: string | undefined;

    // 1. Title & query matching
    if (cleanTitleNorm === songNorm || cleanTitleNorm === queryNorm) {
      score += 45;
    } else if (
      songNorm.length >= 3 &&
      (cleanTitleNorm.includes(songNorm) || titleNorm.includes(queryNorm))
    ) {
      score += 28;
    } else if (intent.tokens.length > 0) {
      const matched = intent.tokens.filter(
        (tok) => titleNorm.includes(tok) || channelNorm.includes(tok),
      ).length;
      const ratio = matched / intent.tokens.length;
      score += Math.round(ratio * 26);
      if (ratio < 0.4) score -= 18;
    }

    // 2. Artist matching
    if (artistNorm) {
      if (channelNorm.includes(artistNorm) || artistNorm.includes(channelNorm)) {
        score += 24;
      } else if (titleNorm.includes(artistNorm)) {
        score += 14;
      }
    } else if (intent.tokens.some((tok) => channelNorm.includes(tok))) {
      score += 12;
    }

    // 3. Official channel & Topic identification
    const isVevoOrOfficialChannel =
      /vevo$/i.test(channelRaw) || /\bofficial\b/i.test(channelRaw);
    const isProvidedToYouTube =
      descNorm.includes('provided to youtube by') ||
      descNorm.includes('auto generated by youtube');

    if (isTopicChannel) {
      score += mode === 'audio_only' ? 48 : 34;
      hasOfficialEvidence = true;
      versionTag = 'Topic Audio';
    }

    if (isVevoOrOfficialChannel) {
      score += 26;
      hasOfficialEvidence = true;
    }

    if (isProvidedToYouTube) {
      score += mode === 'audio_only' ? 32 : 24;
      hasOfficialEvidence = true;
    }

    // 4. Official Audio / Official Music Video title indicators
    const hasOfficialAudio = /\bofficial\s*audio\b/i.test(title);
    const hasOfficialVideo = /\bofficial\s*(music\s*)?video\b/i.test(title);

    if (hasOfficialAudio) {
      score += mode === 'audio_only' ? 32 : 24;
      hasOfficialEvidence = true;
      versionTag = versionTag || 'Official Audio';
    }
    if (hasOfficialVideo) {
      score += mode === 'audio_only' ? -8 : 20;
      hasOfficialEvidence = true;
      versionTag = versionTag || 'Official Video';
    }

    // 5. Contextual modifier penalties (do not penalize if user explicitly asked for it)
    for (const rule of PENALTY_RULES) {
      const userAskedForIt = rule.pattern.test(intent.raw);
      if (userAskedForIt) continue;

      if (rule.pattern.test(title)) {
        const penalty =
          mode === 'all_versions'
            ? rule.penaltyAll
            : mode === 'audio_only'
              ? rule.penaltyAudio
              : rule.penaltyOriginal;
        score -= penalty;
        penaltyCount++;
        if (!versionTag) versionTag = rule.label;
      }
    }

    // 6. Duration sanity
    if (item.durationSec > 0) {
      if (item.durationSec >= 90 && item.durationSec <= 480) {
        score += 8;
      } else if (item.durationSec < 45 || item.durationSec > 720) {
        score -= 28;
      }
    }

    const isOfficial = hasOfficialEvidence && penaltyCount === 0 && score >= 45;
    const confidence: ResultConfidence =
      score >= 60 && penaltyCount === 0
        ? 'high'
        : score >= 28
          ? 'medium'
          : 'low';

    return {
      ...item,
      id: `yt-${item.videoId}`,
      artist: cleanChannel || 'YouTube',
      album: isTopicChannel ? 'YouTube Music · Topic' : 'YouTube Music',
      score,
      confidence,
      isOfficial,
      isTopicChannel,
      versionTag,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}
