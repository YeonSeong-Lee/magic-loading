export interface MagicCircleParams {
  /** Central star points (5..7). */
  starPoints: number;
  /** Teeth on the inner sawtooth ring. */
  teethCount: number;
  /** Glyph count for the two dense rune bands [inner, outer]. */
  bandGlyphCounts: [number, number];
  /** Atlas start cell for each band [inner, outer]. */
  bandGlyphStarts: [number, number];
  glyphSetIndex: number;
  primaryHue: number;
  secondaryHue: number;
  /** Rotation direction (±1) per group: [star, teeth, band0, band1]. */
  rotationDirections: number[];
  seed: number;
}

export type RendererKind = 'webgpu' | 'webgl';

export type RGB = [number, number, number];

export interface MagicLoadingOptions {
  text: string;
  size?: number;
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
  reveal: number;
  burstPhase: number;
}

/** Flat 16×vec4 uniform block shared by both shader backends. */
export type UniformSnapshot = Float32Array;

/** Low-level GPU backend. Timing/RAF lives in ShaderAnimator. */
export interface ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  init(): Promise<boolean>;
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
  triggerBurst(): Promise<void>;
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
