export type {
  MagicCircleParams,
  MagicLoadingOptions,
  AnimationState,
  MagicLoadingInstance,
} from './core/types.js';

export { hashToParams } from './core/hash.js';
export { generateMagicCircle } from './core/generator.js';
export { MagicLoadingElement, registerComponent } from './component/magic-loading.js';
export { create } from './api/programmatic.js';

// Auto-register Web Component
import { registerComponent } from './component/magic-loading.js';
registerComponent();
