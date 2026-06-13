import type { LoadingRenderer, ShaderBackend, MagicCircleParams, RGB, AnimationState } from './types.js';
import { createState, computeAnimationState, REVEAL_DURATION } from './animation-state.js';
import { createSnapshot, packUniforms } from '../renderer/uniforms.js';

const MAX_DPR = 2;

/**
 * Backend-agnostic animation driver: owns the RAF/dt loop, the shared
 * `AnimationState`, reveal timing, reduced-motion, offscreen pause and the
 * burst promise. Per frame it packs a uniform snapshot and hands it to the
 * backend (WebGPU or WebGL) to upload and draw.
 */
export class ShaderAnimator implements LoadingRenderer {
  private state: AnimationState;
  private snap = createSnapshot();
  private rafId: number | null = null;
  private lastTime = 0;
  private startTime = 0;
  private revealElapsed = 0;
  private observer: IntersectionObserver | null = null;
  private visible = true;
  private bursting = false;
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
          this.visible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0 },
      );
      this.observer.observe(this.backend.canvas);
    }

    this.startTime = performance.now();
    this.lastTime = this.startTime;
    this.tick(this.startTime);
  }

  setValue(value: number, max: number): void {
    this.state.value = value;
    this.state.max = max;
    this.state.indeterminate = false;
  }

  setIndeterminate(indeterminate: boolean): void {
    this.state.indeterminate = indeterminate;
  }

  setColors(primary: RGB, secondary: RGB, glow: RGB): void {
    this.colorPrimary = primary;
    this.colorSecondary = secondary;
    this.colorGlow = glow;
  }

  triggerBurst(): Promise<void> {
    // If a burst is already in flight, resolve the prior awaiter so it never hangs.
    this.burstResolve?.();
    this.burstResolve = null;
    return new Promise((resolve) => {
      this.burstResolve = resolve;
      this.bursting = true;
      this.state.burstPhase = 0;
    });
  }

  resize(size: number): void {
    this.size = size;
    this.backend.resize(size, this.dpr);
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.observer?.disconnect();
    this.observer = null;
    this.mql?.removeEventListener?.('change', this.onMotionChange);
    this.mql = null;
    this.burstResolve?.();
    this.burstResolve = null;
    this.backend.destroy();
  }

  private onMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
  };

  private tick = (now: number): void => {
    this.rafId = requestAnimationFrame(this.tick);
    if (!this.visible) {
      this.lastTime = now;
      return;
    }

    const reduced = this.reducedMotion;
    const t = reduced ? this.startTime : now;
    const dt = reduced ? 0 : Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    // Key the draw-on reveal to *visible* elapsed time so an element mounted
    // offscreen still plays its inscription when it scrolls into view.
    this.revealElapsed += dt;
    this.state.reveal = reduced ? 1 : Math.min(1, this.revealElapsed / REVEAL_DURATION);

    computeAnimationState(this.params, this.state, t, dt);

    if (this.bursting && this.state.burstPhase < 0) {
      this.bursting = false;
      this.burstResolve?.();
      this.burstResolve = null;
    }

    const canvas = this.backend.canvas;
    packUniforms(this.snap, {
      params: this.params,
      state: this.state,
      timeSeconds: now / 1000,
      resolution: [canvas.width || 1, canvas.height || 1],
      dpr: this.dpr,
      colorPrimary: this.colorPrimary,
      colorSecondary: this.colorSecondary,
      colorGlow: this.colorGlow,
      reducedMotion: reduced,
    });
    this.backend.render(this.snap);
  };
}
