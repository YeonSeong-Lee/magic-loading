import type { MagicCircleParams } from './types.js';

function fnv1a(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hashToParams(text: string): MagicCircleParams {
  const h1 = fnv1a(text);
  const h2 = fnv1a(text + '\x00');

  const starPoints = 5 + (h1 % 3); // 5..7
  const teethCount = 12 + ((h1 >>> 3) % 13); // 12..24
  const glyphSetIndex = (h1 >>> 5) & 0x03;
  const primaryHue = h1 % 360;
  const secondaryHue = h2 % 360;

  const band0Count = 28 + (h2 % 9); // 28..36
  const band1Count = 36 + ((h2 >>> 4) % 13); // 36..48

  // Per-group rotation directions: [star, teeth, band0, band1].
  const rotationDirections: number[] = [];
  for (let i = 0; i < 4; i++) {
    rotationDirections.push((h2 >>> (i + 16)) & 1 ? 1 : -1);
  }

  return {
    starPoints,
    teethCount,
    bandGlyphCounts: [band0Count, band1Count],
    bandGlyphStarts: [h1 % 24, (h1 + 1) % 24],
    glyphSetIndex,
    primaryHue,
    secondaryHue,
    rotationDirections,
    seed: h1,
  };
}
