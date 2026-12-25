/** Camera for lying the circle down on the ground. */

/** Distance from the eye to the circle, in circle radii. The shaders inline it. */
export const EYE = 3;
export const MAX_TILT = 70; // degrees; beyond this the runes are unreadable slivers

/** Outermost gauge radius: as far out as a circle reaches face-on. */
const RIM = 0.822;

export interface View {
  sin: number;
  cos: number;
  /** Screen height of the circle's center: lowered when tilted, to make room for light above. */
  centerY: number;
  /** Shrink factor that keeps the enlarged near edge on the canvas. */
  fit: number;
}

export function createView(tilt: number): View {
  const angle = (Math.max(0, Math.min(MAX_TILT, tilt || 0)) * Math.PI) / 180;
  const sin = Math.sin(angle);
  const view = { sin, cos: Math.cos(angle), centerY: 0, fit: 1 - 0.1 * sin };
  // Lower it as far as the near edge of the gauge allows.
  view.centerY = -Math.min(0.3 * sin, RIM + project(view, 0, -RIM)[1]);
  return view;
}

/** Point on the circle's plane to screen. */
export function project(view: View, x: number, y: number): [number, number] {
  const u = x * view.fit;
  const v = y * view.fit;
  const near = EYE / (EYE + v * view.sin);
  return [u * near, v * view.cos * near + view.centerY];
}

/** Half-width, half-height and center height of a tilted ring (an exact ellipse) on screen. */
export function ellipseOf(view: View, radius: number): [a: number, b: number, centerY: number] {
  const front = project(view, 0, -radius)[1];
  const back = project(view, 0, radius)[1];
  const center = (front + back) / 2;
  // Which chord of the ring lands on the ellipse's center line?
  const y = center - view.centerY;
  const chord = (y * EYE) / (view.cos * EYE - y * view.sin) / view.fit;
  return [project(view, Math.sqrt(radius * radius - chord * chord), chord)[0], (back - front) / 2, center];
}
