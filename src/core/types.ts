import type { Proportions } from './variants.js';

/** Style of circle: summoning, transmutation or seal. */
export type Variant = 'summon' | 'alchemy' | 'seal';

export interface MagicCircleParams {
  variant: Variant;
  /** Star polygon {starPoints/starStep}. */
  starPoints: number;
  starStep: number;
  /** Emblem inside the star; see `Heart` in variants.ts. */
  heart: number;
  heartRadius: number;
  /** Ornament around the star; see `Ring` in variants.ts. */
  ring: number;
  /** Repeats on the ornament ring. */
  teethCount: number;
  /** Rune medallions on the outer band; 0 for none. */
  satellites: number;
  satelliteGlyphStart: number;
  /** Glyph count for the two dense rune bands [inner, outer]. */
  bandGlyphCounts: [number, number];
  /** Atlas start cell for each band [inner, outer]. */
  bandGlyphStarts: [number, number];
  glyphSetIndex: number;
  primaryHue: number;
  secondaryHue: number;
  /** Rotation direction (±1) per group: [star, teeth, band0, band1]. */
  rotationDirections: number[];
  proportions: Proportions;
  seed: number;
}

export type RendererKind = 'webgpu' | 'webgl';

export type RGB = [number, number, number];

export interface MagicLoadingOptions {
  text: string;
  /** Style of circle. Default 'auto': the text decides. */
  variant?: Variant | 'auto';
  size?: number;
  /** Lay the circle on the ground: 0 (facing you, default) to 70 degrees. */
  tilt?: number;
  /** Progress 0..max. Standard, aligns with native <progress>. */
  value?: number;
  /** Progress upper bound. Default 1. */
  max?: number;
  /** Spinner mode — progress unknown. */
  indeterminate?: boolean;
  /** Accessible label. Falls back to `text`. */
  label?: string;
  /** Force a rendering backend. Default 'auto' (WebGPU → WebGL). */
  renderer?: RendererKind | 'auto';
  /** @deprecated Use `value` / `indeterminate`. */
  progress?: number | null;
}

/**
 * Per-frame animation snapshot. Rotations are stored in degrees and
 * converted to radians at pack time.
 */
export interface AnimationState {
  value: number;
  max: number;
  indeterminate: boolean;
  ringOpacities: number[];
  ringRotations: number[];
  ringRotationSpeeds: number[];
  glowIntensity: number;
  corePulse: number;
  polyOpacity: number;
  centerOpacity: number;
  /** Fade-in of the faint undrawn sketch, 0..1. */
  reveal: number;
  burstPhase: number;
  /** Progress as currently drawn; glides toward the real value. */
  shown: number;
  /** Drawn fraction per group: [star, teeth, band0, band1]. */
  inscription: number[];
  /** Opacity of the outer rim (the progress gauge). */
  gaugeOpacity: number;
  /** Strength of the rising light motes, 0..1. */
  motes: number;
  /** True once a completion burst has played: the circle stays gone until re-armed. */
  finished: boolean;
}

/** Flat 16×vec4 uniform block shared by both shader backends. */
export type UniformSnapshot = Float32Array;

/** Low-level GPU backend. Timing/RAF lives in ShaderAnimator. */
export interface ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  /** Called when the GPU device is gone for good and a new backend is needed. */
  onLost: (() => void) | null;
  /** Redraw a still frame after the shared context restores itself. */
  onRestored?: (() => void) | null;
  init(): Promise<boolean>;
  /** Bake the runes for the current canvas size; call after `resize`. */
  rebuildAtlas(params: MagicCircleParams): void;
  resize(cssSize: number, dpr: number): void;
  render(uniforms: UniformSnapshot): void;
  destroy(): void;
}

/** Backend-agnostic renderer driven by the component. */
export interface LoadingRenderer {
  start(): void;
  setValue(value: number, max: number): void;
  setIndeterminate(indeterminate: boolean): void;
  setColors(primary: RGB, secondary: RGB, glow: RGB): void;
  /** Lay the circle down by this many degrees. */
  setTilt(degrees: number): void;
  triggerBurst(): Promise<void>;
  /** Bring the circle back after a completed burst, inscribing it afresh. */
  reset(): void;
  resize(size: number): void;
  destroy(): void;
}

/**
 * @deprecated The element itself is now the instance — `create()` returns a
 * `MagicLoadingElement`. Kept as a structural alias for back-compat typing.
 */
export interface MagicLoadingInstance {
  complete(): Promise<void>;
  setProgress?(progress: number | null): void;
  setText?(text: string): void;
  destroy?(): void;
}
