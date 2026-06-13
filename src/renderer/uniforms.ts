import type { MagicCircleParams, AnimationState, RGB, UniformSnapshot } from '../core/types.js';

/**
 * Flat uniform block shared by WGSL and GLSL: 16 × vec4 (64 floats).
 * Both backends upload the identical Float32Array — WebGPU via
 * `queue.writeBuffer`, WebGL via `uniform4fv(uData, ...)`.
 *
 * Layout (float element index):
 *   0..3   resolution.xy, time, progress(-1 = indeterminate)
 *   4..7   reveal, burst(-1 = inactive), glow, corePulse
 *   8..11  ringCount, polygonSides, polyRadius, polyOpacity
 *  12..15  colorPrimary.rgb, distortAmp
 *  16..19  colorSecondary.rgb, reducedMotion
 *  20..23  colorGlow.rgb, centerOpacity
 *  24..27  ringRadius[0..3]   (normalised, |p|=1 ⇒ SVG r=100)
 *  28..31  ringRot[0..3]      (radians)
 *  32..35  ringOpacity[0..3]
 *  36..39  glyphCount[0..3]
 *  40..43  ringGlyphStart[0..3]
 *  44..47  centerCell, exposure, dpr, sparkSeed
 */
export const UNIFORM_VEC4_COUNT = 16;
export const UNIFORM_FLOAT_COUNT = UNIFORM_VEC4_COUNT * 4;
export const UNIFORM_BYTE_LENGTH = UNIFORM_FLOAT_COUNT * 4;

/** Number of glyphs in every glyph set (see runes.ts) — the atlas grid size. */
export const ATLAS_CELLS = 24;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 3;
const GLYPH_STRIDE = 7; // matches pickGlyphs()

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

export function packUniforms(out: UniformSnapshot, ctx: PackContext): void {
  const { params, state, colorPrimary, colorSecondary, colorGlow } = ctx;
  const ringCount = params.ringCount;
  const p = state.max > 0 ? Math.max(0, Math.min(1, state.value / state.max)) : 0;

  out[0] = ctx.resolution[0];
  out[1] = ctx.resolution[1];
  out[2] = ctx.timeSeconds;
  out[3] = state.indeterminate ? -1 : p;

  out[4] = ctx.reducedMotion ? 1 : state.reveal;
  out[5] = state.burstPhase;
  out[6] = state.glowIntensity;
  out[7] = state.corePulse;

  out[8] = ringCount;
  out[9] = params.polygonSides;
  out[10] = 0.25; // (90 - ringCount*spacing - 5)/100 is constant at 0.25
  out[11] = state.polyOpacity;

  out[12] = colorPrimary[0];
  out[13] = colorPrimary[1];
  out[14] = colorPrimary[2];
  out[15] = ctx.reducedMotion ? 0 : distortAmp(state, p);

  out[16] = colorSecondary[0];
  out[17] = colorSecondary[1];
  out[18] = colorSecondary[2];
  out[19] = ctx.reducedMotion ? 1 : 0;

  out[20] = colorGlow[0];
  out[21] = colorGlow[1];
  out[22] = colorGlow[2];
  out[23] = state.centerOpacity;

  const spacing = 60 / ringCount;
  for (let i = 0; i < 4; i++) {
    out[24 + i] = i < ringCount ? (90 - i * spacing) / 100 : 0;
    out[28 + i] = i < ringCount ? state.ringRotations[i] * (Math.PI / 180) : 0;
    out[32 + i] = i < ringCount ? state.ringOpacities[i] : 0;
    out[36 + i] = i < ringCount ? params.glyphsPerRing[i] : 0;
    out[40 + i] = i < ringCount ? (params.seed + i) % ATLAS_CELLS : 0;
  }

  out[44] = ((params.seed % ATLAS_CELLS) + (params.centralSymbolIndex % ATLAS_CELLS) * GLYPH_STRIDE) % ATLAS_CELLS;
  out[45] = 1.0 + state.glowIntensity * 0.6; // exposure
  out[46] = ctx.dpr;
  out[47] = (params.seed % 997) / 997;
}

function distortAmp(state: AnimationState, p: number): number {
  if (state.burstPhase >= 0) return 1.0;
  if (state.indeterminate) return 0.6;
  return 0.2 + 0.5 * p;
}
