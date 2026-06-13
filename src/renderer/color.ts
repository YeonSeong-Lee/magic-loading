import type { RGB } from '../core/types.js';

/** Convert HSL (h in degrees, s/l in 0..1) to linear-ish 0..1 RGB. */
export function hslToRgb(h: number, s: number, l: number): RGB {
  const hue = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, hue + 1 / 3), hue2rgb(p, q, hue), hue2rgb(p, q, hue - 1 / 3)];
}

function hue2rgb(p: number, q: number, t: number): number {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

let parseCanvas: HTMLCanvasElement | null = null;
let parseCtx: CanvasRenderingContext2D | null = null;

/**
 * Parse any CSS color string (hex, hsl(), rgb(), named) to 0..1 RGB using a
 * 1×1 canvas round-trip. Returns null for empty/invalid input.
 */
export function parseCssColorToRgb(input: string): RGB | null {
  const str = input.trim();
  if (!str) return null;
  if (typeof document === 'undefined') return null;
  if (!parseCtx) {
    parseCanvas = document.createElement('canvas');
    parseCanvas.width = parseCanvas.height = 1;
    parseCtx = parseCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!parseCtx) return null;
  parseCtx.clearRect(0, 0, 1, 1);
  parseCtx.fillStyle = '#000';
  parseCtx.fillStyle = str;
  parseCtx.fillRect(0, 0, 1, 1);
  const d = parseCtx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}
