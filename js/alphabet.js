/**
 * alphabet.js — 26 glyph definitions
 *
 * PRD §3.5.  Each entry describes ONE letter segment between two endpoint stars.
 *
 * Fields:
 *   baseline: "single" | "double" | "slashed"
 *   modifiers: array of [t, n] pairs — small modifier stars in local coordinates
 *              t = 0–1 along the segment, n = perpendicular (+ = screen-up)
 *   extraStrokes: array of [[t0,n0],[t1,n1]] pairs — additional connector lines
 *   doubleOffset: px offset for V's parallel lines (baseline "double")
 *   slashT: array of t positions for W's diagonal slashes (baseline "slashed")
 *
 * Local coordinate system:
 *   The engine converts (t, n) → world (x, y) using the segment vector and
 *   perpendicular, with offset unit = length × 0.24, clamped 16–30.
 *   See engine.js  localToWorld().
 *
 * Credits: glyph concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

export const ALPHABET = {
  A: {
    baseline: 'single',
    modifiers: [],
    extraStrokes: []
  },
  B: {
    baseline: 'single',
    modifiers: [[0.5, 1.05]],
    extraStrokes: [
      [[0, 0], [0.5, 1.05]],
      [[0.5, 1.05], [1, 0]]
    ]
  },
  C: {
    baseline: 'single',
    modifiers: [[0.5, -1.05]],
    extraStrokes: [
      [[0, 0], [0.5, -1.05]],
      [[0.5, -1.05], [1, 0]]
    ]
  },
  D: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.67, 0.56], [0.33, -0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  E: {
    baseline: 'single',
    modifiers: [[0.5, 0.56]],
    extraStrokes: []
  },
  F: {
    baseline: 'single',
    modifiers: [[0.67, 0.56], [0.33, -0.56]],
    extraStrokes: []
  },
  G: {
    baseline: 'single',
    modifiers: [[0.28, -0.56], [0.5, -0.56], [0.72, -0.56]],
    extraStrokes: []
  },
  H: {
    baseline: 'single',
    modifiers: [[0.3, 0.96], [0.7, 0.96]],
    extraStrokes: [
      [[0, 0], [0.3, 0.96]],
      [[0.3, 0.96], [0.7, 0.96]],
      [[0.7, 0.96], [1, 0]]
    ]
  },
  I: {
    baseline: 'single',
    modifiers: [[0.5, -0.56]],
    extraStrokes: []
  },
  J: {
    baseline: 'single',
    modifiers: [[0.28, -0.56]],
    extraStrokes: []
  },
  K: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.67, 0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  L: {
    baseline: 'single',
    modifiers: [[0.67, 0.56], [0.33, -0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  M: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.67, 0.56], [0.5, -0.56]],
    extraStrokes: []
  },
  N: {
    baseline: 'single',
    modifiers: [[0.5, 0.56], [0.33, -0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  O: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.67, 0.56]],
    extraStrokes: []
  },
  P: {
    baseline: 'single',
    modifiers: [[0.5, 1.12], [0.5, 0.44]],
    extraStrokes: [
      [[0, 0], [0.5, 1.12]],
      [[0.5, 1.12], [1, 0]]
    ]
  },
  Q: {
    baseline: 'single',
    modifiers: [[0.5, -1.12], [0.5, -0.44]],
    extraStrokes: [
      [[0, 0], [0.5, -1.12]],
      [[0.5, -1.12], [1, 0]]
    ]
  },
  R: {
    baseline: 'single',
    modifiers: [[0.5, 0.56], [0.5, -0.56]],
    extraStrokes: []
  },
  S: {
    baseline: 'single',
    modifiers: [[0.3, 0.56], [0.58, -0.56], [0.78, -0.56]],
    extraStrokes: []
  },
  T: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  U: {
    baseline: 'single',
    modifiers: [[0.33, -0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  V: {
    // Two parallel lines ±3.2 px perpendicular to the segment direction
    baseline: 'double',
    modifiers: [],
    extraStrokes: [],
    doubleOffset: 3.2
  },
  W: {
    // Baseline with two diagonal slashes at t = 0.465 and t = 0.535
    baseline: 'slashed',
    modifiers: [],
    extraStrokes: [],
    slashT: [0.465, 0.535]
  },
  X: {
    baseline: 'single',
    modifiers: [[0.36, 0.56], [0.64, 0.56], [0.28, -0.56], [0.5, -0.56], [0.72, -0.56]],
    extraStrokes: []
  },
  Y: {
    baseline: 'single',
    modifiers: [[0.33, 0.56], [0.33, -0.56], [0.67, -0.56]],
    extraStrokes: []
  },
  Z: {
    baseline: 'single',
    modifiers: [[0.28, 0.56], [0.5, 0.56], [0.72, 0.56]],
    extraStrokes: []
  }
};

/** All 26 valid letter keys. */
export const VALID_LETTERS = new Set(Object.keys(ALPHABET));

/**
 * Normalise a raw string to a sequence of valid uppercase letters.
 * Drops digits, punctuation, emoji, non-Latin characters (PRD §3.1).
 *
 * @param {string} text
 * @returns {{ words: string[], letters: string[] }}
 */
export function normaliseText(text) {
  const words = text
    .toUpperCase()
    .split(/\s+/)
    .map(w => w.replace(/[^A-Z]/g, ''))
    .filter(w => w.length > 0);

  const letters = words.flatMap(w => [...w].filter(c => VALID_LETTERS.has(c)));
  return { words, letters };
}
