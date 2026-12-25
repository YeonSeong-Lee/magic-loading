/** How much of each ring is inscribed (0..1): [star, teeth, inner runes, outer runes]. */
export type Inscription = [number, number, number, number];

/** Portion of `p` between `from` and `to`, as 0..1. */
function span(p: number, from: number, to: number): number {
  return Math.max(0, Math.min(1, (p - from) / (to - from)));
}

/**
 * The rhythm of the incantation: which part of the circle is being drawn at
 * overall progress `p` (0..1). Drawn outside-in, each ring starting shortly
 * before the previous one closes so there is always a pen tip in motion.
 *
 * Every ring must be 0 at p=0, 1 at p=1, and never move backwards. The outer
 * rim is not listed here: it is the literal progress gauge.
 */
export function chantSchedule(p: number): Inscription {
  return [
    span(p, 0.7, 1), // star
    span(p, 0.5, 0.78), // teeth
    span(p, 0.25, 0.6), // inner runes
    span(p, 0, 0.4), // outer runes
  ];
}
