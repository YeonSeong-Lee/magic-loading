import type { LoadingRenderer, ShaderBackend, MagicCircleParams, RGB, AnimationState } from './types.js';
import {
  createState,
  computeAnimationState,
  progressOf,
  REVEAL_DURATION,
  BURST_DURATION,
} from './animation-state.js';
import { createSnapshot, packUniforms } from '../renderer/uniforms.js';
import { createView } from '../renderer/view.js';

const MAX_DPR = 2;
/** Frames stop while hidden or offscreen, so a burst is also bounded by wall clock. */
const BURST_TIMEOUT_MS = BURST_DURATION * 1000 + 500;

/**
 * Backend-agnostic animation driver: owns the RAF/dt loop, the shared
 * `AnimationState`, reveal timing, reduced-motion, offscreen pause and the
 * burst promise. Per frame it packs a uniform snapshot and hands it to the
 * backend (WebGPU or WebGL) to upload and draw.
 */
export class ShaderAnimator implements LoadingRenderer {
  private state: AnimationState;
  private snap = createSnapshot();
  private view = createView(0);
  private rafId: number | null = null;
  private running = false;
  private lastTime = 0;
  private startTime = 0;
  private revealElapsed = 0;
  private observer: IntersectionObserver | null = null;
  private visible = true;
  private burstTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set when new work starts mid-burst: show it once the burst ends. */
  private rearm = false;
  private burstResolve: (() => void) | null = null;
  private reducedMotion = false;
  private mql: MediaQueryList | null = null;

  constructor(
    private backend: ShaderBackend,
    private params: MagicCircleParams,
    private size: number,
    private colorPrimary: RGB,
    private colorSecondary: RGB,
    private colorGlow: RGB,
  ) {
    this.state = createState(params);
  }

  private get dpr(): number {
    return Math.min(typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1, MAX_DPR);
  }

  get finished(): boolean {
    return this.state.finished;
  }

  // Coalesce mutations into one frame. Static and completed circles sleep
  // until a property, visibility, motion preference or GPU resource changes.
  private invalidate = (): void => {
    if (this.running && this.visible && this.rafId === null) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  start(): void {
    this.backend.resize(this.size, this.dpr);
    this.backend.rebuildAtlas(this.params);

    if (typeof matchMedia !== 'undefined') {
      this.mql = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.mql.matches;
      this.mql.addEventListener?.('change', this.onMotionChange);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver(
        (entries) => {
          const visible = entries[entries.length - 1]?.isIntersecting ?? true;
          if (visible === this.visible) return;
          this.visible = visible;
          if (visible) {
            this.lastTime = performance.now();
            this.invalidate();
          }
        },
        { threshold: 0 },
      );
      this.observer.observe(this.backend.canvas);
    }

    this.startTime = performance.now();
    this.lastTime = this.startTime;
    this.running = true;
    this.backend.onRestored = this.invalidate;
    this.tick(this.startTime);
  }

  setValue(value: number, max: number): void {
    this.state.value = value;
    this.state.max = max;
    this.state.indeterminate = false;
    // Reaching 100% around a burst is part of finishing, not new work.
    if (progressOf(this.state) < 1) this.requestReset();
    this.invalidate();
  }

  setIndeterminate(indeterminate: boolean): void {
    if (this.state.indeterminate === indeterminate) return;
    this.state.indeterminate = indeterminate;
    this.requestReset();
    this.invalidate();
  }

  reset(): void {
    this.rearm = false;
    this.state.finished = false;
    this.state.shown = 0;
    this.revealElapsed = 0;
    this.invalidate();
  }

  private requestReset(): void {
    if (this.burstResolve) this.rearm = true;
    else if (this.state.finished) this.reset();
  }

  setColors(primary: RGB, secondary: RGB, glow: RGB): void {
    this.colorPrimary = primary;
    this.colorSecondary = secondary;
    this.colorGlow = glow;
    this.invalidate();
  }

  setTilt(degrees: number): void {
    this.view = createView(degrees);
    this.invalidate();
  }

  triggerBurst(): Promise<void> {
    // If a burst is already in flight, resolve the prior awaiter so it never hangs.
    this.burstResolve?.();
    this.burstResolve = null;
    clearTimeout(this.burstTimer);
    this.rearm = false;
    return new Promise((resolve) => {
      this.burstResolve = resolve;
      const unseen =
        this.reducedMotion ||
        !this.visible ||
        this.state.finished ||
        (typeof document !== 'undefined' && document.hidden);
      if (unseen) {
        this.finishBurst();
        this.invalidate();
        return;
      }
      this.state.burstPhase = 0;
      this.burstTimer = setTimeout(() => {
        this.finishBurst();
        this.invalidate();
      }, BURST_TIMEOUT_MS);
    });
  }

  private finishBurst(): void {
    clearTimeout(this.burstTimer);
    this.state.burstPhase = -1;
    this.state.finished = true;
    if (this.rearm) this.reset();
    const resolve = this.burstResolve;
    this.burstResolve = null;
    resolve?.();
  }

  resize(size: number): void {
    this.size = size;
    this.backend.resize(size, this.dpr);
    this.backend.rebuildAtlas(this.params);
    this.invalidate();
  }

  destroy(): void {
    this.running = false;
    this.backend.onRestored = null;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.observer?.disconnect();
    this.observer = null;
    this.mql?.removeEventListener?.('change', this.onMotionChange);
    this.mql = null;
    clearTimeout(this.burstTimer);
    this.burstResolve?.();
    this.burstResolve = null;
    this.backend.destroy();
  }

  private onMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
    if (this.reducedMotion && this.burstResolve) this.finishBurst();
    this.lastTime = performance.now();
    this.invalidate();
  };

  private tick = (now: number): void => {
    this.rafId = null;
    if (!this.visible || !this.running) return;

    const reduced = this.reducedMotion;
    const t = reduced ? this.startTime : now;
    // A frame's timestamp can precede the mount that scheduled it: never step back.
    const dt = reduced ? 0 : Math.max(0, Math.min((now - this.lastTime) / 1000, 0.1));
    this.lastTime = now;

    // Key the draw-on reveal to *visible* elapsed time so an element mounted
    // offscreen still plays its inscription when it scrolls into view.
    this.revealElapsed += dt;
    this.state.reveal = reduced ? 1 : Math.min(1, this.revealElapsed / REVEAL_DURATION);

    computeAnimationState(this.params, this.state, t, dt, reduced);

    if (this.burstResolve && this.state.burstPhase < 0) this.finishBurst();

    const canvas = this.backend.canvas;
    packUniforms(this.snap, {
      params: this.params,
      state: this.state,
      view: this.view,
      // Seeded, so circles side by side do not shimmer in lockstep.
      timeSeconds: (now - this.startTime) / 1000 + (this.params.seed % 997),
      resolution: [canvas.width || 1, canvas.height || 1],
      dpr: this.dpr,
      colorPrimary: this.colorPrimary,
      colorSecondary: this.colorSecondary,
      colorGlow: this.colorGlow,
      reducedMotion: reduced,
    });
    this.backend.render(this.snap);
    if (!reduced && !this.state.finished) this.invalidate();
  };
}
