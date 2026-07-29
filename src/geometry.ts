import { Vec2, Vec4 } from "./utils/vector";

export type Size = {
  width: number;
  height: number;
};

export type ResizeParams = {
  width?: number;
  height?: number;
};

// How SampleOperation maps target pixels back to source uv:
// sourceUV = uv * scale + offset; outside [0, 1] renders `background`.
export type SamplePlan = {
  size: Size;
  scale: Vec2;
  offset: Vec2;
  background?: Vec4;
};

export function computeSize(src: Size, params: ResizeParams): Size {
  if (params.width && params.height) {
    return {
      width: Math.round(params.width),
      height: Math.round(params.height),
    };
  }

  const aspect = src.width / src.height;

  if (params.width) {
    return {
      width: Math.round(params.width),
      height: Math.max(1, Math.round(params.width / aspect)),
    };
  }

  if (params.height) {
    return {
      width: Math.max(1, Math.round(params.height * aspect)),
      height: Math.round(params.height),
    };
  }

  return src;
}

export function resizePlan(src: Size, params: ResizeParams): SamplePlan {
  return {
    size: computeSize(src, params),
    scale: [1, 1],
    offset: [0, 0],
  };
}
