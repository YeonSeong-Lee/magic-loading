import { hashToParams } from '../core/hash.js';
import { generateMagicCircle } from '../core/generator.js';
import { Animator } from '../core/animator.js';

const STYLES = `
:host {
  display: inline-block;
  line-height: 0;
}
svg {
  display: block;
}
`;

export class MagicLoadingElement extends HTMLElement {
  static observedAttributes = ['text', 'progress', 'size'];

  private animator: Animator | null = null;
  private shadow: ShadowRoot;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLES;
    this.shadow.appendChild(style);
  }

  connectedCallback(): void {
    this.render();
  }

  disconnectedCallback(): void {
    this.animator?.destroy();
    this.animator = null;
  }

  attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
    if (oldVal === newVal) return;

    if (name === 'text') {
      this.render();
    } else if (name === 'progress') {
      if (this.animator) {
        this.animator.setProgress(newVal === null || newVal === '' ? null : Number(newVal));
      }
    } else if (name === 'size') {
      const svg = this.shadow.querySelector('svg');
      if (svg) {
        const size = String(this.getSize());
        svg.setAttribute('width', size);
        svg.setAttribute('height', size);
      }
    }
  }

  complete(): Promise<void> {
    if (!this.animator) return Promise.resolve();
    return this.animator.triggerBurst();
  }

  private getSize(): number {
    return Number(this.getAttribute('size')) || 120;
  }

  private render(): void {
    this.animator?.destroy();
    this.animator = null;

    // Remove old SVG
    const old = this.shadow.querySelector('svg');
    if (old) old.remove();

    const text = this.getAttribute('text') || '';
    if (!text) return;

    const params = hashToParams(text);
    const svg = generateMagicCircle(params, this.getSize());
    this.shadow.appendChild(svg);

    this.animator = new Animator(svg, params);
    const progressAttr = this.getAttribute('progress');
    this.animator.setProgress(
      progressAttr === null || progressAttr === '' ? null : Number(progressAttr),
    );
    this.animator.start();
  }
}

export function registerComponent(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('magic-loading')) {
    customElements.define('magic-loading', MagicLoadingElement);
  }
}
