import type { MagicCircleParams, AnimationState, RGB, UniformSnapshot } from '../core/types.js';

/**
 * Flat 16×vec4 uniform block (64 floats) shared by WGSL and WebGL. Both backends
 * upload the identical Float32Array. Layout (float element index):
 *   0..3   resolution.xy, time, progress
 *   4..7   reveal, burst(-1=inactive), glow, corePulse
 *   8..11  colorPrimary.rgb, exposure
 *  12..15  colorSecondary.rgb, dpr
 *  16..19  colorGlow.rgb, reducedMotion
 *  20..23  starPoints, starRadius, starRot(rad), knotRadius
 *  24..27  teethCount, teethInner, teethOuter, teethRot(rad)
 *  28..31  band0Count, band0Inner, band0Outer, band0Rot(rad)
 *  32..35  band1Count, band1Inner, band1Outer, band1Rot(rad)
 *  36..39  band0Mid, band1Mid, band0GlyphStart, band1GlyphStart
 *  40..43  starCircle, rim, gaugeTip(0..1 turn), gaugeTipStrength
 *  44..47  band0Opacity, band1Opacity, teethOpacity, starOpacity
 *  48..51  starDrawn, teethDrawn, band0Drawn, band1Drawn (0..1)
 *  52..55  gaugeDrawn, gaugeOpacity, motes, shimmer
 *  56..63  reserved
 */
export const UNIFORM_VEC4_COUNT = 16;
export const UNIFORM_FLOAT_COUNT = UNIFORM_VEC4_COUNT * 4;
export const UNIFORM_BYTE_LENGTH = UNIFORM_FLOAT_COUNT * 4;

/** Glyph set size (see runes.ts) — the atlas grid. */
export const ATLAS_CELLS = 24;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 3;

const DEG2RAD = Math.PI / 180;

export function createSnapshot(): UniformSnapshot {
  return new Float32Array(UNIFORM_FLOAT_COUNT);
}

export interface PackContext {
  params: MagicCircleParams;
  state: AnimationState;
  timeSeconds: number;
  resolution: [number, number];
  dpr: number;
  colorPrimary: RGB;
  colorSecondary: RGB;
  colorGlow: RGB;
  reducedMotion: boolean;
}

/** Reference-style ring layout in normalized space (|p|=1 == screen edge). */
function radii(seed: number) {
  const v = (seed % 5) * 0.008; // tiny per-text variance
  const starRadius = 0.3 + v;
  const knotRadius = starRadius + 0.025;
  const starCircle = starRadius + 0.05;
  const teethInner = starCircle + 0.025;
  const teethOuter = teethInner + 0.055;
  const band0Inner = teethOuter + 0.02;
  const band0Outer = band0Inner + 0.12;
  const band1Inner = band0Outer + 0.045;
  const band1Outer = band1Inner + 0.13;
  const rim = band1Outer + 0.045;
  return {
    starRadius,
    knotRadius,
    starCircle,
    teethInner,
    teethOuter,
    band0Inner,
    band0Outer,
    band0Mid: (band0Inner + band0Outer) / 2,
    band1Inner,
    band1Outer,
    band1Mid: (band1Inner + band1Outer) / 2,
    rim,
  };
}

export function packUniforms(out: UniformSnapshot, ctx: PackContext): void {
  const { params, state, colorPrimary, colorSecondary, colorGlow } = ctx;
  const p = state.max > 0 ? Math.max(0, Math.min(1, state.value / state.max)) : 0;
  const R = radii(params.seed);
  const rot = state.ringRotations; // [star, teeth, band0, band1] in degrees
  const op = state.ringOpacities;

  out[0] = ctx.resolution[0];
  out[1] = ctx.resolution[1];
  out[2] = ctx.timeSeconds;
  out[3] = state.indeterminate ? -1 : p;

  out[4] = ctx.reducedMotion ? 1 : state.reveal;
  out[5] = state.burstPhase;
  out[6] = state.glowIntensity;
  out[7] = state.corePulse;

  out[8] = colorPrimary[0];
  out[9] = colorPrimary[1];
  out[10] = colorPrimary[2];
  out[11] = 1.0 + state.glowIntensity * 0.4; // exposure (clean glow)

  out[12] = colorSecondary[0];
  out[13] = colorSecondary[1];
  out[14] = colorSecondary[2];
  out[15] = ctx.dpr;

  out[16] = colorGlow[0];
  out[17] = colorGlow[1];
  out[18] = colorGlow[2];
  out[19] = ctx.reducedMotion ? 1 : 0;

  out[20] = params.starPoints;
  out[21] = R.starRadius;
  out[22] = rot[0] * DEG2RAD;
  out[23] = R.knotRadius;

  out[24] = params.teethCount;
  out[25] = R.teethInner;
  out[26] = R.teethOuter;
  out[27] = rot[1] * DEG2RAD;

  out[28] = params.bandGlyphCounts[0];
  out[29] = R.band0Inner;
  out[30] = R.band0Outer;
  out[31] = rot[2] * DEG2RAD;

  out[32] = params.bandGlyphCounts[1];
  out[33] = R.band1Inner;
  out[34] = R.band1Outer;
  out[35] = rot[3] * DEG2RAD;

  out[36] = R.band0Mid;
  out[37] = R.band1Mid;
  out[38] = params.bandGlyphStarts[0];
  out[39] = params.bandGlyphStarts[1];

  out[40] = R.starCircle;
  out[41] = R.rim;
  // The rim's bright tip marks the progress head; with no known progress it
  // orbits instead, like a spinner.
  const orbiting = state.indeterminate && state.burstPhase < 0;
  const drawing = state.shown > 0 && state.shown < 1;
  out[42] = orbiting ? (ctx.timeSeconds * 0.4) % 1 : state.shown;
  out[43] = orbiting ? (ctx.reducedMotion ? 0 : 1) : drawing ? 1 : 0;

  out[44] = op[2]; // band0
  out[45] = op[3]; // band1
  out[46] = op[1]; // teeth
  out[47] = op[0]; // star

  out[48] = state.inscription[0];
  out[49] = state.inscription[1];
  out[50] = state.inscription[2];
  out[51] = state.inscription[3];

  out[52] = state.shown;
  out[53] = state.gaugeOpacity;
  out[54] = ctx.reducedMotion ? 0 : state.motes;
  out[55] = ctx.reducedMotion ? 0 : 1;
}
