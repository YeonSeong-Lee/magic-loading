export type {
  MagicCircleParams,
  MagicLoadingOptions,
  MagicLoadingInstance,
  AnimationState,
  RendererKind,
  Variant,
  RGB,
} from './core/types.js';

export { hashToParams } from './core/hash.js';
export {
  MagicLoadingElement,
  registerComponent,
  defineMagicLoading,
} from './component/magic-loading.js';
export { create } from './api/programmatic.js';

// Auto-register the Web Component on import.
import { registerComponent } from './component/magic-loading.js';
registerComponent();
