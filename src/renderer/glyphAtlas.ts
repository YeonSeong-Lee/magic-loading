import type { MagicCircleParams } from '../core/types.js';
import { glyphSet } from '../glyphs/runes.js';
import { ATLAS_CELLS, ATLAS_COLS, ATLAS_ROWS } from './uniforms.js';

/** A rune's quad spans about 1/19 of the circle; bake at twice that for clean sampling. */
const CELL_PER_PIXEL = 2 / 19;
const MIN_CELL = 16;
const MAX_CELL = 128;
/** Longest side of a glyph within its cell; the rest is room for its halo. */
const GLYPH_FILL = 0.66;

/**
 * Render the chosen glyph set (24 symbols) into an 8×3 grid for a circle that
 * is `px` device pixels wide. Cell index == index within the glyph set, so the
 * shader can look up `(ringGlyphStart + slot*stride) % 24` analytically.
 * Red holds the sharp glyph, green a blurred copy for its halo; the shader
 * tints both.
 */
export function buildGlyphAtlas(params: MagicCircleParams, px: number): HTMLCanvasElement {
  const cell = Math.round(Math.max(MIN_CELL, Math.min(MAX_CELL, px * CELL_PER_PIXEL)));
  const [glyphs, gctx] = createLayer(cell);
  gctx.textAlign = 'left';
  gctx.textBaseline = 'alphabetic';

  const set = glyphSet(params.glyphSetIndex);
  for (let i = 0; i < ATLAS_CELLS; i++) {
    // U+FE0E asks for the plain text form: ♈ and friends default to emoji.
    const glyph = set[i % set.length] + '\uFE0E';
    // Symbols come from assorted fallback fonts, so size and center each one by
    // its actual ink rather than by font metrics.
    let font = cell * 0.8;
    gctx.font = `${font}px serif`;
    let box = inkBox(gctx.measureText(glyph));
    font *= Math.min(1.4, (cell * GLYPH_FILL) / Math.max(box.width, box.height, 1));
    gctx.font = `${font}px serif`;
    box = inkBox(gctx.measureText(glyph));
    const cx = ((i % ATLAS_COLS) + 0.5) * cell;
    const cy = (Math.floor(i / ATLAS_COLS) + 0.5) * cell;
    gctx.fillText(glyph, cx - box.x - box.width / 2, cy - box.y - box.height / 2);
  }

  // Opaque, so neither backend has premultiplied alpha to worry about.
  const [atlas, ctx] = createLayer(cell);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  ctx.globalCompositeOperation = 'lighter';
  tint(gctx, '#f00');
  ctx.drawImage(glyphs, 0, 0);
  tint(gctx, '#0f0');
  ctx.shadowColor = '#0f0';
  ctx.shadowBlur = cell * 0.2;
  ctx.drawImage(glyphs, 0, 0);
  return atlas;
}

function createLayer(cell: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * cell;
  canvas.height = ATLAS_ROWS * cell;
  return [canvas, canvas.getContext('2d')!];
}

function inkBox(m: TextMetrics): { x: number; y: number; width: number; height: number } {
  return {
    x: -m.actualBoundingBoxLeft,
    y: -m.actualBoundingBoxAscent,
    width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
    height: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
  };
}

/** Recolor everything already drawn, keeping its shape. */
function tint(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}
