export { SharpGPU, type LinearInput } from "./core";

export type {
  ExtendParams,
  Fit,
  Gravity,
  Rect,
  ResizeParams,
  Size,
} from "./geometry";
export type { ImageInput } from "./input";
export type { Channel } from "./operations/color";
export type { BlendMode, CompositeParams } from "./operations/composite";
export type { ConvolveParams } from "./operations/convolve";
export type { LUTInput } from "./operations/lut";
export type { ModulateParams } from "./operations/modulate";
export type { Vec2, Vec3, Vec4 } from "./utils/vector";

// Escape hatch for sharing a WebGL context across pipelines.
export { GLRenderer } from "./gl";
