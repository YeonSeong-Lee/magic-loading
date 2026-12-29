import type { MagicCircleParams, RGB, ShaderBackend, Variant } from '../core/types.js';
import { hashToParams } from '../core/hash.js';
import { ShaderAnimator } from '../core/shader-animator.js';
import { WebGPUBackend } from '../renderer/webgpu.js';
import { WebGLBackend } from '../renderer/webgl.js';
import { resolvePalette } from '../renderer/color.js';

const STYLES = `
:host {
  display: inline-block;
  max-width: 100%;
  line-height: 0;
}
canvas { display: block; }
canvas, .ml-placeholder { max-width: 100%; aspect-ratio: 1; }
.ml-placeholder {
  border-radius: 50%;
  background: radial-gradient(circle, var(--ml-color-glow, #88aaff) 0%, transparent 70%);
  animation: ml-pulse 1.2s ease-in-out infinite;
}
@keyframes ml-pulse {
  0%, 100% { opacity: 0.25; transform: scale(0.8); }
  50% { opacity: 0.7; transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .ml-placeholder { animation: none; opacity: 0.5; }
}
`;

// Importing the package must not throw where there is no DOM (SSR).
const BaseElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class MagicLoadingElement extends BaseElement {
  static observedAttributes = ['text', 'variant', 'tilt', 'value', 'max', 'indeterminate', 'size', 'label', 'renderer', 'progress'];

  private shadow: ShadowRoot;
  private internals: any = null;
  private animator: ShaderAnimator | null = null;
  private params: MagicCircleParams | null = null;
  private placeholder: HTMLElement | null = null;
  private styleObserver: MutationObserver | null = null;
  private mountToken = 0;
  private mounting: Promise<void> | null = null;
  private rendererKind: 'webgpu' | 'webgl' | null = null;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLES;
    this.shadow.appendChild(style);
    try {
      this.internals = (this as any).attachInternals?.();
    } catch {
      this.internals = null;
    }
  }

  connectedCallback(): void {
    if (typeof MutationObserver !== 'undefined') {
      this.styleObserver = new MutationObserver(() => this.refreshColors());
      this.styleObserver.observe(this, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    void this.mount();
  }

  disconnectedCallback(): void {
    this.styleObserver?.disconnect();
    this.styleObserver = null;
    this.teardown();
  }

  attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
    if (oldVal === newVal) return;
    if (!this.isConnected) return;

    switch (name) {
      case 'text':
      case 'variant':
      case 'renderer':
        void this.mount();
        break;
      case 'size':
        this.animator?.resize(this.sizeValue);
        if (this.placeholder) this.sizePlaceholder();
        break;
      case 'tilt':
        this.animator?.setTilt(this.tilt);
        break;
      case 'label':
        this.updateAria();
        break;
      default:
        this.applyMode();
        this.updateAria();
    }
  }

  // ---- Standard properties (reflected to attributes) ----

  get text(): string {
    return this.getAttribute('text') || '';
  }
  set text(v: string) {
    this.setAttribute('text', v);
  }

  /** Style of circle; 'auto' lets the text decide. */
  get variant(): Variant | 'auto' {
    return (this.getAttribute('variant') as Variant | null) || 'auto';
  }
  set variant(v: Variant | 'auto') {
    this.setAttribute('variant', v);
  }

  /** Degrees the circle is laid down: 0 faces the viewer, up to 70. */
  get tilt(): number {
    return Number(this.getAttribute('tilt')) || 0;
  }
  set tilt(v: number) {
    this.setAttribute('tilt', String(v));
  }

  get value(): number {
    return this.valueAttr;
  }
  set value(v: number) {
    this.removeAttribute('indeterminate');
    this.setAttribute('value', String(v));
  }

  get max(): number {
    return this.maxValue;
  }
  set max(v: number) {
    this.setAttribute('max', String(v));
  }

  get indeterminate(): boolean {
    return this.isIndeterminate;
  }
  set indeterminate(v: boolean) {
    if (v) this.setAttribute('indeterminate', '');
    else this.removeAttribute('indeterminate');
  }

  get size(): number {
    return this.sizeValue;
  }
  set size(v: number) {
    this.setAttribute('size', String(v));
  }

  get label(): string {
    return this.getAttribute('label') || '';
  }
  set label(v: string) {
    this.setAttribute('label', v);
  }

  /** Which GPU backend is currently rendering, or null while pending/failed. */
  get activeRenderer(): 'webgpu' | 'webgl' | null {
    return this.rendererKind;
  }

  /**
   * Play the completion burst, then dispatch a `complete` event. The circle
   * stays gone afterwards until progress restarts, `text` changes, or `reset()`.
   */
  async complete(): Promise<void> {
    if (!this.animator) await this.mounting; // work finished before the GPU was ready
    if (this.animator) await this.animator.triggerBurst();
    else if (this.placeholder) this.placeholder.hidden = true;
    this.updateAria();
    this.dispatchEvent(new CustomEvent('complete', { bubbles: true, composed: true }));
  }

  /** Summon the circle again after `complete()`. */
  reset(): void {
    this.animator?.reset();
    if (this.placeholder) this.placeholder.hidden = false;
    this.updateAria();
  }

  // ---- Deprecated back-compat API ----

  /** @deprecated Use `el.value` / `el.indeterminate`. */
  setProgress(progress: number | null): void {
    if (progress === null || progress === undefined) {
      this.removeAttribute('value');
      this.setAttribute('indeterminate', '');
    } else {
      this.removeAttribute('indeterminate');
      this.value = progress;
    }
  }
  /** @deprecated Use `el.text`. */
  setText(text: string): void {
    this.text = text;
  }
  /** @deprecated Use `el.remove()`. */
  destroy(): void {
    this.remove();
  }

  // ---- Internals ----

  private get sizeValue(): number {
    return Number(this.getAttribute('size')) || 120;
  }
  private get maxValue(): number {
    return Number(this.getAttribute('max')) || 1;
  }
  private get valueAttr(): number {
    if (this.hasAttribute('value')) return Number(this.getAttribute('value')) || 0;
    if (this.hasAttribute('progress')) return Number(this.getAttribute('progress')) || 0;
    return 0;
  }
  private get isIndeterminate(): boolean {
    if (this.hasAttribute('indeterminate')) return true;
    if (this.hasAttribute('value') || this.hasAttribute('progress')) return false;
    return true;
  }

  private applyMode(): void {
    if (!this.animator) {
      if (this.placeholder && (this.isIndeterminate || this.valueAttr < this.maxValue)) {
        this.placeholder.hidden = false;
      }
      return;
    }
    if (this.isIndeterminate) this.animator.setIndeterminate(true);
    else this.animator.setValue(this.valueAttr, this.maxValue);
  }

  private resolveColors(params: MagicCircleParams): [RGB, RGB, RGB] {
    const cs = getComputedStyle(this);
    return resolvePalette(params, [
      cs.getPropertyValue('--ml-color-primary'),
      cs.getPropertyValue('--ml-color-secondary'),
      cs.getPropertyValue('--ml-color-glow'),
    ]);
  }

  private refreshColors(): void {
    if (this.animator && this.params) {
      const [p, s, g] = this.resolveColors(this.params);
      this.animator.setColors(p, s, g);
    }
  }

  private showPlaceholder(): void {
    if (this.placeholder) return;
    const el = document.createElement('div');
    el.className = 'ml-placeholder';
    this.placeholder = el;
    this.sizePlaceholder();
    this.shadow.appendChild(el);
  }
  private sizePlaceholder(): void {
    if (!this.placeholder) return;
    const s = `${this.sizeValue}px`;
    this.placeholder.style.width = s;
  }
  private hidePlaceholder(): void {
    this.placeholder?.remove();
    this.placeholder = null;
  }

  private teardown(): void {
    this.mountToken++;
    this.animator?.destroy();
    this.animator = null;
    this.rendererKind = null;
    this.hidePlaceholder();
    this.shadow.querySelectorAll('canvas').forEach((c) => c.remove());
  }

  private mount(): Promise<void> {
    return (this.mounting = this.mountBackend());
  }

  private async mountBackend(): Promise<void> {
    this.teardown();
    const text = this.text;
    if (!text) return;

    const params = (this.params = hashToParams(text, this.variant));
    this.updateAria();
    this.showPlaceholder();

    const pref = (this.getAttribute('renderer') || 'auto') as 'auto' | 'webgpu' | 'webgl';
    const token = ++this.mountToken;

    const selected = await selectBackend(pref);
    if (token !== this.mountToken) {
      selected?.backend.destroy();
      return; // superseded by a newer mount
    }
    if (!selected) {
      this.rendererKind = null;
      return; // keep the CSS placeholder as graceful degradation
    }

    this.rendererKind = selected.kind;
    selected.backend.onLost = () => {
      if (token === this.mountToken) void this.mount();
    };
    this.shadow.appendChild(selected.backend.canvas);
    const animator = (this.animator = new ShaderAnimator(
      selected.backend,
      params,
      this.sizeValue,
      ...this.resolveColors(params), // only now: styles may have changed while the GPU was starting
    ));
    animator.setTilt(this.tilt);
    this.applyMode();
    animator.start();
    this.hidePlaceholder();
    this.dispatchEvent(
      new CustomEvent('ready', { bubbles: true, composed: true, detail: { renderer: selected.kind } }),
    );
  }

  private updateAria(): void {
    const internals = this.internals;
    if (!internals) return;
    try {
      internals.role = 'progressbar';
      internals.ariaLabel = this.getAttribute('label') || this.text || 'Loading';
      if (this.animator?.finished || this.placeholder?.hidden) {
        internals.ariaValueMin = '0';
        internals.ariaValueMax = String(this.maxValue);
        internals.ariaValueNow = String(this.maxValue);
        internals.ariaValueText = 'Complete';
        internals.ariaBusy = 'false';
      } else if (this.isIndeterminate) {
        internals.ariaValueNow = null;
        internals.ariaValueText = 'Loading';
        internals.ariaBusy = 'true';
      } else {
        internals.ariaValueText = null;
        internals.ariaValueMin = '0';
        internals.ariaValueMax = String(this.maxValue);
        internals.ariaValueNow = String(this.valueAttr);
        internals.ariaBusy = this.valueAttr >= this.maxValue ? 'false' : 'true';
      }
    } catch {
      /* ARIA via ElementInternals unsupported — ignore */
    }
  }
}

interface SelectedBackend {
  backend: ShaderBackend;
  kind: 'webgpu' | 'webgl';
}

async function selectBackend(pref: 'auto' | 'webgpu' | 'webgl'): Promise<SelectedBackend | null> {
  const tryGPU = pref === 'auto' || pref === 'webgpu';
  const tryGL = pref === 'auto' || pref === 'webgl';

  if (tryGPU && typeof navigator !== 'undefined' && (navigator as any).gpu) {
    const b = new WebGPUBackend();
    if (await b.init()) return { backend: b, kind: 'webgpu' };
    b.destroy();
  }
  if (tryGL) {
    const b = new WebGLBackend();
    if (await b.init()) return { backend: b, kind: 'webgl' };
    b.destroy();
  }
  return null;
}

export function registerComponent(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('magic-loading')) {
    customElements.define('magic-loading', MagicLoadingElement);
  }
}

/** Explicit registration helper (for SSR / controlled timing). */
export function defineMagicLoading(): void {
  registerComponent();
}
