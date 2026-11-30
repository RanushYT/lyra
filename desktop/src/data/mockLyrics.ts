/**
 * Mock lyrics data for Stage 1 development.
 * Each word has a start and end timestamp (in seconds) for animation sync.
 */

export const mockSong: SongInfo = {
  title: 'Never Gonna Give You Up',
  artist: 'Rick Astley',
  duration: 213, // 3:33
};

export const mockWords: TimedWord[] = [
  { text: 'Never',  start: 0,    end: 0.45 },
  { text: 'gonna',  start: 0.45, end: 0.85 },
  { text: 'give',   start: 0.85, end: 1.15 },
  { text: 'you',    start: 1.15, end: 1.4  },
  { text: 'up',     start: 1.4,  end: 1.9  },
];

/**
 * Total duration of the mock lyric line.
 * Used to loop the animation in the demo.
 */
export const MOCK_LINE_DURATION = 2.4; // seconds before looping
