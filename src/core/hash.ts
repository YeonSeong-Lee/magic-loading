import type { MagicCircleParams, Variant } from './types.js';
import { Heart, STYLES, VARIANTS } from './variants.js';

function fnv1a(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Derive a circle from `text`. With `variant` 'auto' (or anything unknown) the
 * text picks the style too.
 */
export function hashToParams(text: string, variant: Variant | 'auto' = 'auto'): MagicCircleParams {
  const h1 = fnv1a(text);
  const h2 = fnv1a(text + '\x00');
  const h3 = fnv1a(text + '\x01');

  const known = VARIANTS.find((v) => v === variant);
  const style = known ?? VARIANTS[h3 % VARIANTS.length];
  const { stars, rings, hearts, satellites, glyphSets, proportions } = STYLES[style];
  const pick = <T>(list: readonly T[], shift: number): T => list[(h3 >>> shift) % list.length];

  const [starPoints, starStep] = stars[h1 % stars.length];
  // The emblem must fit the open middle of the star; {7/3} hardly has one.
  const opening = Math.cos((Math.PI * starStep) / starPoints);

  const band0Count = 28 + (h2 % 9); // 28..36
  const band1Count = 36 + ((h2 >>> 4) % 13); // 36..48

  // Per-group rotation directions: [star, teeth, band0, band1].
  const rotationDirections: number[] = [];
  for (let i = 0; i < 4; i++) {
    rotationDirections.push((h2 >>> (i + 16)) & 1 ? 1 : -1);
  }

  return {
    variant: style,
    starPoints,
    starStep,
    heart: opening < 0.3 ? Heart.None : pick(hearts, 4),
    heartRadius: proportions.star * opening * 0.62,
    ring: pick(rings, 8),
    teethCount: 12 + ((h1 >>> 3) % 13), // 12..24
    satellites: pick(satellites, 12),
    satelliteGlyphStart: (h3 >>> 16) % 24,
    bandGlyphCounts: [band0Count, band1Count],
    bandGlyphStarts: [h1 % 24, (h1 + 1) % 24],
    glyphSetIndex: pick(glyphSets, 20),
    primaryHue: h1 % 360,
    secondaryHue: h2 % 360,
    rotationDirections,
    proportions,
    seed: h1,
  };
}
