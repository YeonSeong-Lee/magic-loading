import type { MagicLoadingOptions, MagicLoadingInstance } from '../core/types.js';
import { MagicLoadingElement, registerComponent } from '../component/magic-loading.js';

export function create(
  container: HTMLElement,
  options: MagicLoadingOptions,
): MagicLoadingInstance {
  registerComponent();

  const el = document.createElement('magic-loading') as MagicLoadingElement;
  el.setAttribute('text', options.text);
  if (options.size) el.setAttribute('size', String(options.size));
  if (options.progress !== undefined && options.progress !== null) {
    el.setAttribute('progress', String(options.progress));
  }
  container.appendChild(el);

  return {
    setProgress(progress: number | null) {
      if (progress === null) {
        el.removeAttribute('progress');
      } else {
        el.setAttribute('progress', String(progress));
      }
    },
    setText(text: string) {
      el.setAttribute('text', text);
    },
    async complete() {
      await el.complete();
    },
    destroy() {
      el.remove();
    },
  };
}
