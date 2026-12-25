/**
 * Geometry that is the same for every pixel of a frame, worked out here once
 * rather than per pixel (and per shading language).
 */

import { CLIMAX, clamp, ease } from './burst.js';
import { project, type View } from './view.js';

const TAU = Math.PI * 2;

export const MAX_STAR_EDGES = 9;
/** Motes in ordinary use, and sparks when the circle burns away. */
const MOTE_COUNT = 16;
export const MAX_MOTES = 32;

/**
 * Write the edges of star polygon {points/step} in drawing order, one vec4
 * (from.xy, to.xy) each. {8/2}, {9/3}... are several separate polygons, traced
 * one after another.
 */
export function packStar(
  out: Float32Array,
  at: number,
  points: number,
  step: number,
  radius: number,
  rot: number,
): void {
  const loopLength = points % step === 0 ? points / step : points;
  for (let k = 0; k < points; k++) {
    const from = (k * step + Math.floor(k / loopLength)) % points;
    const to = (from + step) % points;
    for (const [i, vertex] of [from, to].entries()) {
      const angle = Math.PI / 2 + rot - (TAU * vertex) / points; // clockwise from the top
      out[at + k * 4 + i * 2] = radius * Math.cos(angle);
      out[at + k * 4 + i * 2 + 1] = radius * Math.sin(angle);
    }
  }
}

/**
 * Specks of light as (screen x, screen y, brightness, _); returns how many.
 * Normally motes drifting upward, each on its own loop; during a burst, sparks
 * thrown off the circle.
 */
export function packMotes(
  out: Float32Array,
  at: number,
  time: number,
  strength: number,
  burstPhase: number,
  view: View,
): number {
  if (strength <= 0) return 0;
  const put = (i: number, [x, y]: [number, number], light: number) => {
    out[at + i * 4] = x;
    out[at + i * 4 + 1] = y;
    out[at + i * 4 + 2] = light;
  };

  if (burstPhase >= CLIMAX) {
    const t = (burstPhase - CLIMAX) / (1 - CLIMAX);
    const flight = 1 - (1 - t) ** 2;
    for (let i = 0; i < MAX_MOTES; i++) {
      const angle = i * 2.39996; // golden angle: evenly scattered, never in rows
      const from = 0.25 + 0.55 * fract(i * 0.618);
      const speed = 0.25 + 0.75 * fract(i * 0.755);
      const r = from + (0.95 - from) * flight * speed;
      const [x, y] = project(view, r * Math.cos(angle), r * Math.sin(angle));
      put(i, [x, y + 1.1 * view.sin * flight * speed], 1.6 * (1 - t) * Math.min(1, t * 8));
    }
    return MAX_MOTES;
  }

  for (let i = 0; i < MOTE_COUNT; i++) {
    const cycle = time * (0.1 + 0.13 * fract(i * 0.755)) + fract(i * 0.618);
    const phase = fract(cycle);
    const x = fract(i * 0.618 + Math.floor(cycle) * 0.382) * 1.5 - 0.75 + 0.03 * Math.sin(phase * 9 + i);
    // Face-on they cross the circle; tilted, they rise from a spot on the ground.
    const ground = (fract(i * 0.382) * 1.5 - 0.75) * Math.sqrt(1 - x * x);
    const [sx, sy] = view.sin > 0 ? project(view, x, ground) : [x, -0.75];
    const rise = view.sin > 0 ? 0.9 * view.sin : 1.6;
    const life = ease(clamp(phase / 0.2)) * (1 - ease(clamp((phase - 0.55) / 0.45)));
    put(i, [sx, sy + rise * phase], strength * life);
  }
  return MOTE_COUNT;
}

const fract = (x: number): number => x - Math.floor(x);
