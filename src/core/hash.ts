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

  const ringCount = 2 + (h1 % 3);
  const polygonSides = 3 + ((h1 >>> 2) % 6);
  const glyphSetIndex = (h1 >>> 5) & 0x03;
  const primaryHue = h1 % 360;
  const secondaryHue = h2 % 360;
  const centralSymbolIndex = (h1 >>> 8) % 24;

  const glyphsPerRing: number[] = [];
  const rotationDirections: number[] = [];
  for (let i = 0; i < ringCount; i++) {
    glyphsPerRing.push(6 + ((h2 >>> (i * 3)) % 7));
    rotationDirections.push((h2 >>> (i + 16)) & 1 ? 1 : -1);
  }

  return {
    ringCount,
    polygonSides,
    glyphSetIndex,
    glyphsPerRing,
    primaryHue,
    secondaryHue,
    centralSymbolIndex,
    rotationDirections,
    seed: h1,
  };
}
