export interface MagicCircleParams {
  ringCount: number;
  polygonSides: number;
  glyphSetIndex: number;
  glyphsPerRing: number[];
  primaryHue: number;
  secondaryHue: number;
  centralSymbolIndex: number;
  rotationDirections: number[];
  seed: number;
}

export interface MagicLoadingOptions {
  text: string;
  size?: number;
  progress?: number | null;
}

export interface AnimationState {
  progress: number | null;
  ringOpacities: number[];
  ringRotations: number[];
  ringRotationSpeeds: number[];
  glowIntensity: number;
  burstPhase: number;
}

export interface MagicLoadingInstance {
  setProgress(progress: number | null): void;
  setText(text: string): void;
  complete(): Promise<void>;
  destroy(): void;
}
