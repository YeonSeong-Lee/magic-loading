import type { Variant } from './types.js';

/** What the ring around the star is made of. Values are read by the shaders. */
export const Ring = { Sawtooth: 0, Rays: 1, Petals: 2 } as const;
/** Small emblem inside the star. Values are read by the shaders. */
export const Heart = { None: 0, Moon: 1, Sun: 2, Triangle: 3 } as const;

/**
 * Star polygon {points/step}: every point is joined to the one `step` further.
 * {5/2} pentagram, {6/2} hexagram, {8/2} two squares, {9/3} three triangles.
 */
export type StarShape = readonly [points: number, step: number];

/** Ring widths as fractions of the radius. They must add up to 0.65, or the gauge moves. */
export interface Proportions {
  star: number;
  ornament: number;
  innerRunes: number;
  gap: number;
  outerRunes: number;
}

interface Style {
  stars: readonly StarShape[];
  rings: readonly number[];
  hearts: readonly number[];
  /** How many small rune medallions sit on the outer band. */
  satellites: readonly number[];
  /** Indices into the glyph sets of runes.ts. */
  glyphSets: readonly number[];
  proportions: Proportions;
}

/** Each text picks one entry from every list of its style. */
export const STYLES: Record<Variant, Style> = {
  // Summoning circle: pointed stars, dense runes
  summon: {
    stars: [[5, 2], [6, 2], [7, 3]],
    rings: [Ring.Sawtooth],
    hearts: [Heart.None],
    satellites: [0, 3, 5],
    glyphSets: [0, 3],
    proportions: { star: 0.3, ornament: 0.055, innerRunes: 0.12, gap: 0.045, outerRunes: 0.13 },
  },
  // Transmutation circle: a large figure of interlocked polygons
  alchemy: {
    stars: [[8, 2], [9, 3], [6, 2]],
    rings: [Ring.Petals, Ring.Sawtooth],
    hearts: [Heart.Sun, Heart.Triangle],
    satellites: [3, 4],
    glyphSets: [1],
    proportions: { star: 0.38, ornament: 0.045, innerRunes: 0.085, gap: 0.03, outerRunes: 0.11 },
  },
  // Seal: a small moonlit core held by a wide crown of rays
  seal: {
    stars: [[7, 2], [8, 3], [5, 2]],
    rings: [Ring.Rays],
    hearts: [Heart.Moon],
    satellites: [0, 4, 6],
    glyphSets: [2, 0],
    proportions: { star: 0.25, ornament: 0.105, innerRunes: 0.11, gap: 0.045, outerRunes: 0.14 },
  },
};

export const VARIANTS = Object.keys(STYLES) as Variant[];
