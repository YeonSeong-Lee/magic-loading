import type { MagicLoadingOptions } from '../core/types.js';
import { MagicLoadingElement, registerComponent } from '../component/magic-loading.js';

/**
 * Mount a `<magic-loading>` into `container` and return the element itself —
 * the element *is* the instance. Use standard properties/methods:
 *
 *   const el = create(box, { text: 'Loading…' });
 *   el.value = 0.5;          // update progress
 *   el.indeterminate = true; // spinner mode
 *   await el.complete();     // burst, fires `complete`
 *   el.remove();             // teardown
 */
export function create(container: HTMLElement, options: MagicLoadingOptions): MagicLoadingElement {
  registerComponent();

  const el = document.createElement('magic-loading') as MagicLoadingElement;
  el.setAttribute('text', options.text);
  if (options.variant) el.setAttribute('variant', options.variant);
  if (options.tilt) el.setAttribute('tilt', String(options.tilt));
  if (options.size) el.setAttribute('size', String(options.size));
  if (options.label) el.setAttribute('label', options.label);
  if (options.renderer) el.setAttribute('renderer', options.renderer);
  if (options.max !== undefined) el.setAttribute('max', String(options.max));

  if (options.indeterminate) {
    el.setAttribute('indeterminate', '');
  } else if (options.value !== undefined) {
    el.setAttribute('value', String(options.value));
  } else if (options.progress !== undefined && options.progress !== null) {
    // deprecated alias
    el.setAttribute('value', String(options.progress));
  }

  container.appendChild(el);
  return el;
}
