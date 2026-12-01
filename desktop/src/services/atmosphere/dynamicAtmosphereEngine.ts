import type { AtmosphereStyle } from '../../types/settings';

export type AtmosphereMood =
  | 'romantic'
  | 'sad'
  | 'happy'
  | 'energetic'
  | 'chill'
  | 'nostalgic'
  | 'dark'
  | 'motivational'
  | 'friendship'
  | 'party';

export interface MoodAnalysisInput {
  title: string;
  artist: string;
  album?: string;
  lyricsText?: string;
  instrumental?: boolean;
}

export interface MoodAnalysisResult {
  mood: AtmosphereMood;
  confidence: number; // 0..1
  source: 'lyrics+metadata' | 'metadata_only';
}

export interface AtmosphereState {
  enabled: boolean;
  trackKey: string;
  mood: AtmosphereMood;
  style: AtmosphereStyle;
  provider: 'AniBG' | 'Fallback';
  imageUrl: string;
  fallbackUrl: string;
  albumArtwork?: string;
  sceneLabel: string;
  analysisSource: 'lyrics+metadata' | 'metadata_only';
  updatedAt: number;
}

const MOOD_KEYWORDS: Record<AtmosphereMood, string[]> = {
  romantic: [
    'love', 'heart', 'kiss', 'forever', 'darling', 'baby', 'hold me', 'holding hands',
    'romance', 'soulmate', 'yours', 'mine', 'adore', 'sweetheart', 'wedding', 'pyar',
    'ishq', 'mohabbat', 'dil', 'jaan', 'beloved', 'embrace', 'whisper', 'moonlight',
  ],
  sad: [
    'cry', 'tears', 'broken', 'alone', 'lonely', 'goodbye', 'miss you', 'hurt', 'pain',
    'rain', 'empty', 'sorry', 'lost', 'heartbreak', 'fade', 'cold', 'grief', 'leaving',
    'tanha', 'dard', 'aansu', 'judai', 'bewafa', 'sorrow', 'ache', 'weep',
  ],
  happy: [
    'happy', 'smile', 'sunshine', 'bright', 'joy', 'laugh', 'wonderful', 'beautiful day',
    'celebrate', 'good vibes', 'cheer', 'paradise', 'golden', 'bloom', 'glow', 'glad',
    'khushi', 'muskurana', 'delight', 'sunny',
  ],
  energetic: [
    'run', 'fire', 'burn', 'thunder', 'lightning', 'power', 'fast', 'speed', 'rush',
    'unstoppable', 'electric', 'explode', 'wild', 'adrenaline', 'beast', 'charge',
    'jump', 'scream', 'rock', 'harder', 'ignite',
  ],
  chill: [
    'chill', 'calm', 'breeze', 'ocean', 'waves', 'coffee', 'lofi', 'slow', 'quiet',
    'peace', 'soft', 'drift', 'float', 'night', 'sleep', 'dream', 'cozy', 'ambient',
    'relax', 'late night', 'binaural', 'acoustic',
  ],
  nostalgic: [
    'remember', 'memories', 'yesterday', 'old days', 'childhood', 'back then', 'years ago',
    'photograph', 'summer of', 'young', 'retro', '80s', '90s', 'vintage', 'time flies',
    'used to', 'flashback', 'yaad', 'yaadein', 'rewind',
  ],
  dark: [
    'shadow', 'dark', 'nightmare', 'ghost', 'demon', 'bleed', 'void', 'abyss', 'sin',
    'fear', 'haunt', 'blood', 'monster', 'dead', 'grave', 'ashes', 'midnight', 'eclipse',
    'obsidian', 'curse',
  ],
  motivational: [
    'rise', 'dream', 'fight', 'win', 'victory', 'strong', 'never give up', 'climb',
    'mountain', 'shine', 'believe', 'courage', 'hero', 'champion', 'stand up', 'goal',
    'conquer', 'overcome', 'inspire', 'fly', 'wings',
  ],
  friendship: [
    'friend', 'friends', 'together', 'by my side', 'brother', 'sister', 'crew', 'homie',
    'count on me', 'always there', 'buddy', 'dost', 'yaar', 'yaari', 'companion',
  ],
  party: [
    'party', 'dance', 'club', 'dj', 'tonight', 'drinks', 'hands up', 'floor', 'disco',
    'bass', 'weekend', 'shots', 'rave', 'festival', 'groove', 'boogie', 'celebration',
  ],
};

const MOOD_PALETTES: Record<
  AtmosphereMood,
  { c1: string; c2: string; c3: string; accent: string; label: string }
> = {
  romantic: { c1: '#2a0f1e', c2: '#7c2448', c3: '#e16b5a', accent: '#fda4af', label: 'Warm Sunset Romance' },
  sad: { c1: '#0f172a', c2: '#1e293b', c3: '#334155', accent: '#93c5fd', label: 'Melancholic Rain' },
  happy: { c1: '#422006', c2: '#d97706', c3: '#f59e0b', accent: '#fde68a', label: 'Golden Sunshine' },
  energetic: { c1: '#2e0707', c2: '#b91c1c', c3: '#ea580c', accent: '#fb923c', label: 'Electric Pulse' },
  chill: { c1: '#071b26', c2: '#0f4c5c', c3: '#1e6091', accent: '#67e8f9', label: 'Cozy Midnight Breeze' },
  nostalgic: { c1: '#2b1c12', c2: '#78350f', c3: '#b45309', accent: '#fcd34d', label: 'Vintage Film Glow' },
  dark: { c1: '#050508', c2: '#18181b', c3: '#31102f', accent: '#c084fc', label: 'Nocturnal Shadow' },
  motivational: { c1: '#0c192c', c2: '#1d4ed8', c3: '#0284c7', accent: '#7dd3fc', label: 'Alpine Sunrise' },
  friendship: { c1: '#14261c', c2: '#047857', c3: '#0d9488', accent: '#6ee7b7', label: 'Warm Horizon' },
  party: { c1: '#1e0b36', c2: '#7e22ce', c3: '#db2777', accent: '#f472b6', label: 'Neon Club Lights' },
};

// AniBG scene paths & search terms per mood (Day / Sunset / Night variations)
export const ANIBG_MOOD_SCENES: Record<
  AtmosphereMood,
  { searchQuery: string; scenes: Array<{ id: string; path: string; label: string }> }
> = {
  romantic: {
    searchQuery: 'sunset beach romance',
    scenes: [
      { id: 'anibg-rom-1', path: 'sunset-beach', label: 'Sunset Beach' },
      { id: 'anibg-rom-2', path: 'park/sunset', label: 'Park at Sunset' },
      { id: 'anibg-rom-3', path: 'rooftop/sunset', label: 'Rooftop Sunset' },
    ],
  },
  sad: {
    searchQuery: 'rain night street',
    scenes: [
      { id: 'anibg-sad-1', path: 'rain/night', label: 'Rainy Night' },
      { id: 'anibg-sad-2', path: 'train-station/night', label: 'Night Train Station' },
      { id: 'anibg-sad-3', path: 'street/night', label: 'Lonely Night Street' },
    ],
  },
  happy: {
    searchQuery: 'sunny park day',
    scenes: [
      { id: 'anibg-hap-1', path: 'park/day', label: 'Sunlit Park' },
      { id: 'anibg-hap-2', path: 'beach/day', label: 'Bright Beach Day' },
      { id: 'anibg-hap-3', path: 'school/day', label: 'Sunny Courtyard' },
    ],
  },
  energetic: {
    searchQuery: 'city night lights',
    scenes: [
      { id: 'anibg-ene-1', path: 'city/night', label: 'Neon City Night' },
      { id: 'anibg-ene-2', path: 'rooftop/day', label: 'Open Sky Rooftop' },
      { id: 'anibg-ene-3', path: 'street/sunset', label: 'Golden Rush Street' },
    ],
  },
  chill: {
    searchQuery: 'cozy bedroom night',
    scenes: [
      { id: 'anibg-chi-1', path: 'bedroom/night', label: 'Cozy Night Bedroom' },
      { id: 'anibg-chi-2', path: 'cafe/night', label: 'Quiet Night Cafe' },
      { id: 'anibg-chi-3', path: 'living-room/sunset', label: 'Warm Living Room' },
    ],
  },
  nostalgic: {
    searchQuery: 'classroom sunset',
    scenes: [
      { id: 'anibg-nos-1', path: 'classroom/sunset', label: 'Classroom at Sunset' },
      { id: 'anibg-nos-2', path: 'train-station/sunset', label: 'Evening Station' },
      { id: 'anibg-nos-3', path: 'shrine/sunset', label: 'Shrine at Dusk' },
    ],
  },
  dark: {
    searchQuery: 'dark forest night',
    scenes: [
      { id: 'anibg-drk-1', path: 'forest/night', label: 'Midnight Forest' },
      { id: 'anibg-drk-2', path: 'shrine/night', label: 'Moonlit Shrine' },
      { id: 'anibg-drk-3', path: 'alley/night', label: 'Shadowed Alley' },
    ],
  },
  motivational: {
    searchQuery: 'mountain sunrise',
    scenes: [
      { id: 'anibg-mot-1', path: 'mountain/day', label: 'Mountain Horizon' },
      { id: 'anibg-mot-2', path: 'rooftop/day', label: 'Skyline Overlook' },
      { id: 'anibg-mot-3', path: 'hill/sunset', label: 'Hilltop Sunrise' },
    ],
  },
  friendship: {
    searchQuery: 'classroom day cafe',
    scenes: [
      { id: 'anibg-frd-1', path: 'classroom/day', label: 'Daytime Classroom' },
      { id: 'anibg-frd-2', path: 'cafe/day', label: 'Afternoon Cafe' },
      { id: 'anibg-frd-3', path: 'bridge/sunset', label: 'Evening Bridge' },
    ],
  },
  party: {
    searchQuery: 'festival night lights',
    scenes: [
      { id: 'anibg-pty-1', path: 'festival/night', label: 'Night Festival' },
      { id: 'anibg-pty-2', path: 'city/night', label: 'Vibrant City Night' },
      { id: 'anibg-pty-3', path: 'arcade/night', label: 'Neon Arcade' },
    ],
  },
};

export function buildAniBgUrl(scenePath: string, width: 640 | 1280 | 1920 = 1280, seed?: number): string {
  const clean = scenePath.replace(/^\/+|\/+$/g, '');
  const seedParam = typeof seed === 'number' && seed > 0 ? `&seed=${seed}` : '';
  return `https://anibg.com/bg/${clean}.jpg?w=${width}${seedParam}`;
}

function buildStyledSvgDataUri(mood: AtmosphereMood, style: AtmosphereStyle, variant = 0): string {
  const pal = MOOD_PALETTES[mood];
  const cx1 = 22 + ((variant * 19) % 56);
  const cy1 = 24 + ((variant * 13) % 42);
  const cx2 = 76 - ((variant * 17) % 45);
  const cy2 = 72 - ((variant * 11) % 35);

  const extraShapes =
    style === 'anime'
      ? `<circle cx="${cx1}%" cy="${cy1}%" r="140" fill="${pal.accent}" opacity="0.28" />
         <path d="M0 720 Q 420 560, 860 680 T 1600 620 L 1600 900 L 0 900 Z" fill="${pal.c1}" opacity="0.55" />`
      : `<circle cx="${cx1}%" cy="${cy1}%" r="320" fill="${pal.accent}" opacity="0.18" />
         <circle cx="${cx2}%" cy="${cy2}%" r="260" fill="${pal.c3}" opacity="0.24" />`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${pal.c1}" />
        <stop offset="55%" stop-color="${pal.c2}" />
        <stop offset="100%" stop-color="${pal.c3}" />
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#bg)" />
    ${extraShapes}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Analyze song metadata and lyrics to determine its primary emotional mood.
 */
export function analyzeSongMood(input: MoodAnalysisInput): MoodAnalysisResult {
  const titleLower = (input.title || '').toLowerCase();
  const artistLower = (input.artist || '').toLowerCase();
  const albumLower = (input.album || '').toLowerCase();
  const lyricsLower = (input.lyricsText || '').toLowerCase();
  const hasLyrics = lyricsLower.trim().length > 20;

  const scores = new Map<AtmosphereMood, number>();
  const allMoods = Object.keys(MOOD_KEYWORDS) as AtmosphereMood[];
  for (const m of allMoods) scores.set(m, 0);

  for (const mood of allMoods) {
    let total = 0;
    for (const kw of MOOD_KEYWORDS[mood]) {
      if (lyricsLower && lyricsLower.includes(kw)) total += 2.5;
      if (titleLower.includes(kw)) total += 2.0;
      if (albumLower.includes(kw)) total += 1.2;
      if (artistLower.includes(kw)) total += 1.0;
    }
    scores.set(mood, total);
  }

  if (input.instrumental) {
    scores.set('chill', (scores.get('chill') || 0) + 2.5);
  }

  let bestMood: AtmosphereMood = 'chill';
  let bestScore = -1;
  let secondScore = 0;

  for (const [mood, val] of scores.entries()) {
    if (val > bestScore) {
      secondScore = bestScore;
      bestScore = val;
      bestMood = mood;
    } else if (val > secondScore) {
      secondScore = val;
    }
  }

  if (bestScore <= 0) {
    const hash = Array.from(`${titleLower}:${artistLower}`).reduce(
      (acc, ch) => acc + ch.charCodeAt(0),
      0,
    );
    const fallbackPool: AtmosphereMood[] = ['chill', 'romantic', 'nostalgic', 'motivational', 'happy'];
    bestMood = fallbackPool[hash % fallbackPool.length];
    return {
      mood: bestMood,
      confidence: 0.35,
      source: hasLyrics ? 'lyrics+metadata' : 'metadata_only',
    };
  }

  const confidence = Math.min(1, Math.max(0.45, (bestScore - secondScore * 0.4) / 8));
  return {
    mood: bestMood,
    confidence: Number(confidence.toFixed(2)),
    source: hasLyrics ? 'lyrics+metadata' : 'metadata_only',
  };
}

/**
 * Select an AniBG background URL matching the detected mood & style
 * while avoiding repeating recently shown scenes.
 */
export function selectAtmosphereBackground(
  mood: AtmosphereMood,
  style: AtmosphereStyle,
  recentIds: string[] = [],
  forceVariantOffset = 0,
): { id: string; imageUrl: string; fallbackUrl: string; sceneLabel: string } {
  const palette = MOOD_PALETTES[mood];
  const fallbackUrl = buildStyledSvgDataUri(mood, style, forceVariantOffset);

  if (style === 'minimalist') {
    const id = `minimal-${mood}-${forceVariantOffset % 3}`;
    return {
      id,
      imageUrl: fallbackUrl,
      fallbackUrl,
      sceneLabel: `${palette.label} · Minimalist`,
    };
  }

  const moodConfig = ANIBG_MOOD_SCENES[mood] ?? ANIBG_MOOD_SCENES.chill;
  const nonRecent = moodConfig.scenes.filter((item) => !recentIds.includes(item.id));
  const candidates = nonRecent.length > 0 ? nonRecent : moodConfig.scenes;
  const chosen = candidates[forceVariantOffset % candidates.length];
  const seed = forceVariantOffset > 0 ? forceVariantOffset + 1 : 1;

  return {
    id: chosen.id,
    imageUrl: buildAniBgUrl(chosen.path, 1280, seed),
    fallbackUrl,
    sceneLabel: `${palette.label} · ${chosen.label} (AniBG)`,
  };
}
