import type { MagicCircleParams } from '../core/types.js';
import { glyphSet } from '../glyphs/runes.js';
import { ATLAS_CELLS, ATLAS_COLS, ATLAS_ROWS } from './uniforms.js';

const CELL = 64;
export const ATLAS_WIDTH = ATLAS_COLS * CELL;
export const ATLAS_HEIGHT = ATLAS_ROWS * CELL;

/**
 * Render the chosen glyph set (24 symbols) white-on-transparent into an
 * 8×3 grid canvas. Cell index == index within the glyph set, so the shader
 * can look up `(ringGlyphStart + slot*stride) % 24` analytically — no data
 * texture needed. The shader tints the sampled alpha per ring.
 */
export function buildGlyphAtlas(params: MagicCircleParams): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(CELL * 0.7)}px serif`;

  const set = glyphSet(params.glyphSetIndex);
  for (let i = 0; i < ATLAS_CELLS; i++) {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const cx = col * CELL + CELL / 2;
    const cy = row * CELL + CELL / 2;
    ctx.fillText(set[i % set.length], cx, cy);
  }
  return canvas;
}
