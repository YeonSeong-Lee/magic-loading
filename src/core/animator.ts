import type { MagicCircleParams, AnimationState } from './types.js';

const CX = 100;
const CY = 100;

export class Animator {
  private svg: SVGSVGElement;
  private params: MagicCircleParams;
  private state: AnimationState;
  private rafId: number | null = null;
  private lastTime = 0;
  private observer: IntersectionObserver | null = null;
  private visible = true;
  private burstResolve: (() => void) | null = null;

  constructor(svg: SVGSVGElement, params: MagicCircleParams) {
    this.svg = svg;
    this.params = params;
    this.state = {
      progress: null,
      ringOpacities: new Array(params.ringCount).fill(0.15),
      ringRotations: new Array(params.ringCount).fill(0),
      ringRotationSpeeds: new Array(params.ringCount).fill(10),
      glowIntensity: 0,
      burstPhase: -1,
    };
  }

  setProgress(progress: number | null): void {
    this.state.progress = progress;
  }

  start(): void {
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver(
        (entries) => {
          this.visible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0 },
      );
      this.observer.observe(this.svg);
    }
    this.lastTime = performance.now();
    this.tick(this.lastTime);
  }

  triggerBurst(): Promise<void> {
    return new Promise((resolve) => {
      this.burstResolve = resolve;
      this.state.burstPhase = 0;
    });
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.observer?.disconnect();
    this.observer = null;
  }

  private tick = (now: number): void => {
    this.rafId = requestAnimationFrame(this.tick);

    if (!this.visible) return;

    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    if (this.state.burstPhase >= 0) {
      this.updateBurst(dt);
    } else if (this.state.progress === null) {
      this.updateIndeterminate(now, dt);
    } else {
      this.updateDeterminate(dt);
    }

    this.applyState();
  };

  private updateDeterminate(dt: number): void {
    const p = Math.max(0, Math.min(1, this.state.progress!));
    const { ringCount } = this.params;

    for (let i = 0; i < ringCount; i++) {
      const threshold = (i + 1) / (ringCount + 2);
      const ringP = Math.max(0, Math.min(1, (p - threshold * 0.5) / (1 - threshold * 0.5)));
      this.state.ringOpacities[i] = 0.15 + 0.85 * ringP;
    }

    const baseSpeed = 10 + 40 * p;
    for (let i = 0; i < ringCount; i++) {
      this.state.ringRotationSpeeds[i] = baseSpeed * (1 - i * 0.15);
      this.state.ringRotations[i] += this.state.ringRotationSpeeds[i] * dt * this.params.rotationDirections[i];
    }

    this.state.glowIntensity = p * p;
  }

  private updateIndeterminate(now: number, dt: number): void {
    const { ringCount } = this.params;
    const time = now / 1000;

    for (let i = 0; i < ringCount; i++) {
      const phase = (i * Math.PI * 2) / ringCount;
      this.state.ringOpacities[i] = 0.3 + 0.4 * Math.sin(time * Math.PI + phase);
    }

    for (let i = 0; i < ringCount; i++) {
      this.state.ringRotations[i] += 20 * dt * this.params.rotationDirections[i];
    }

    this.state.glowIntensity = 0.3 + 0.3 * Math.sin(time * Math.PI * 0.5);
  }

  private updateBurst(dt: number): void {
    this.state.burstPhase += dt / 0.5; // 0.5 second burst
    const bp = this.state.burstPhase;

    if (bp >= 1) {
      // Burst complete — fade out
      const fadeP = Math.min(1, (bp - 1) / 0.3);
      const alpha = 1 - fadeP;
      for (let i = 0; i < this.params.ringCount; i++) {
        this.state.ringOpacities[i] = alpha;
        this.state.ringRotations[i] += 80 * dt * this.params.rotationDirections[i];
      }
      this.state.glowIntensity = 3 * alpha;

      if (bp >= 1.3) {
        this.state.burstPhase = -1;
        this.burstResolve?.();
        this.burstResolve = null;
      }
      return;
    }

    // During burst: max everything
    for (let i = 0; i < this.params.ringCount; i++) {
      this.state.ringOpacities[i] = 1;
      this.state.ringRotations[i] += (50 + 80 * bp) * dt * this.params.rotationDirections[i];
    }
    this.state.glowIntensity = 1 + 2 * bp;
  }

  private applyState(): void {
    const rings = this.svg.querySelectorAll<SVGGElement>('.ml-ring');
    rings.forEach((ring, i) => {
      ring.style.opacity = String(this.state.ringOpacities[i] ?? 0.15);
      ring.setAttribute(
        'transform',
        `rotate(${this.state.ringRotations[i] ?? 0}, ${CX}, ${CY})`,
      );
    });

    const polygon = this.svg.querySelector<SVGGElement>('.ml-polygon');
    if (polygon) {
      const polyOpacity = this.state.progress === null
        ? 0.3 + 0.3 * Math.sin(performance.now() / 1000 * Math.PI * 0.7)
        : this.state.burstPhase >= 0
          ? 1
          : 0.15 + 0.85 * Math.max(0, Math.min(1, (this.state.progress ?? 0) - 0.5) * 2);
      polygon.style.opacity = String(polyOpacity);
    }

    const center = this.svg.querySelector<SVGGElement>('.ml-center');
    if (center) {
      const centerOpacity = this.state.progress === null
        ? 0.4 + 0.3 * Math.sin(performance.now() / 1000 * Math.PI * 0.3)
        : this.state.burstPhase >= 0
          ? 1
          : 0.15 + 0.85 * Math.max(0, (this.state.progress ?? 0));
      center.style.opacity = String(centerOpacity);
    }

    // Update glow filter stdDeviation
    const blur = this.svg.querySelector('feGaussianBlur');
    if (blur) {
      blur.setAttribute('stdDeviation', String(2 + this.state.glowIntensity * 4));
    }
  }
}
