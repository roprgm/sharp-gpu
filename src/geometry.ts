import { Vec4 } from "./utils/vector";

export type Size = {
  width: number;
  height: number;
};

export type Rect = Size & {
  left: number;
  top: number;
};

export type Fit = "cover" | "contain" | "fill" | "inside" | "outside";

export type Gravity =
  | "center"
  | "top"
  | "right"
  | "bottom"
  | "left"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export type ResizeParams = {
  width?: number;
  height?: number;
  fit?: Fit;
  position?: Gravity;
  background?: Vec4;
};

export type ExtendParams = {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  background?: Vec4;
};

// Column-major 3x3 mapping a target uv to a source uv. Coordinates outside
// [0, 1] render as background.
export type Mat3 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type SamplePlan = {
  size: Size;
  transform: Mat3;
  background: Vec4;
};

export const TRANSPARENT: Vec4 = [0, 0, 0, 0];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function affine(
  a: number,
  b: number,
  c: number,
  d: number,
  tx: number,
  ty: number,
): Mat3 {
  return [a, b, 0, c, d, 0, tx, ty, 1];
}

// Anchor as a 0..1 fraction, y measured from the top.
export function anchor(gravity: Gravity = "center"): [number, number] {
  const x = gravity.includes("left") ? 0 : gravity.includes("right") ? 1 : 0.5;
  const y = gravity.includes("top") ? 0 : gravity.includes("bottom") ? 1 : 0.5;
  return [x, y];
}

function round(size: Size): Size {
  return {
    width: Math.max(1, Math.round(size.width)),
    height: Math.max(1, Math.round(size.height)),
  };
}

// Maps the source rect onto the destination rect of a target of `size`.
// Rects use a top-left origin; uv space is bottom-up, so y is mirrored here.
export function place(source: Size, size: Size, src: Rect, dst: Rect): Mat3 {
  const scaleX = (size.width * src.width) / (dst.width * source.width);
  const scaleY = (size.height * src.height) / (dst.height * source.height);

  const srcBottom = source.height - (src.top + src.height);
  const dstBottom = size.height - (dst.top + dst.height);

  return affine(
    scaleX,
    0,
    0,
    scaleY,
    (src.left - (dst.left * src.width) / dst.width) / source.width,
    (srcBottom - (dstBottom * src.height) / dst.height) / source.height,
  );
}

function fullRect(size: Size): Rect {
  return { left: 0, top: 0, ...size };
}

// Size requested by width/height, preserving aspect when only one is given.
export function computeSize(src: Size, params: ResizeParams): Size {
  const aspect = src.width / src.height;

  if (params.width && params.height) {
    return round({ width: params.width, height: params.height });
  }
  if (params.width) {
    return round({ width: params.width, height: params.width / aspect });
  }
  if (params.height) {
    return round({ width: params.height * aspect, height: params.height });
  }
  return src;
}

export function resizePlan(source: Size, params: ResizeParams): SamplePlan {
  const background = params.background ?? TRANSPARENT;
  const fit = params.fit ?? "cover";
  const [alignX, alignY] = anchor(params.position);

  // A single dimension always scales uniformly; so does an unconstrained resize.
  if (!params.width || !params.height) {
    return {
      size: computeSize(source, params),
      transform: IDENTITY,
      background,
    };
  }

  const size = computeSize(source, params);

  if (fit === "fill") {
    return { size, transform: IDENTITY, background };
  }

  if (fit === "inside" || fit === "outside") {
    const ratios = [size.width / source.width, size.height / source.height];
    const scale = fit === "inside" ? Math.min(...ratios) : Math.max(...ratios);
    return {
      size: round({
        width: source.width * scale,
        height: source.height * scale,
      }),
      transform: IDENTITY,
      background,
    };
  }

  if (fit === "cover") {
    const scale = Math.max(
      size.width / source.width,
      size.height / source.height,
    );
    const crop = { width: size.width / scale, height: size.height / scale };
    const src: Rect = {
      ...crop,
      left: (source.width - crop.width) * alignX,
      top: (source.height - crop.height) * alignY,
    };
    return {
      size,
      transform: place(source, size, src, fullRect(size)),
      background,
    };
  }

  const scale = Math.min(
    size.width / source.width,
    size.height / source.height,
  );
  const inner = { width: source.width * scale, height: source.height * scale };
  const dst: Rect = {
    ...inner,
    left: (size.width - inner.width) * alignX,
    top: (size.height - inner.height) * alignY,
  };
  return {
    size,
    transform: place(source, size, fullRect(source), dst),
    background,
  };
}

export function extractPlan(source: Size, rect: Rect): SamplePlan {
  const size = round(rect);
  return {
    size,
    transform: place(source, size, rect, fullRect(size)),
    background: TRANSPARENT,
  };
}

export function extendPlan(source: Size, params: ExtendParams): SamplePlan {
  const top = params.top ?? 0;
  const left = params.left ?? 0;
  const size = round({
    width: source.width + left + (params.right ?? 0),
    height: source.height + top + (params.bottom ?? 0),
  });

  return {
    size,
    transform: place(source, size, fullRect(source), { ...source, left, top }),
    background: params.background ?? TRANSPARENT,
  };
}

export function flipPlan(source: Size): SamplePlan {
  return {
    size: source,
    transform: affine(1, 0, 0, -1, 0, 1),
    background: TRANSPARENT,
  };
}

export function flopPlan(source: Size): SamplePlan {
  return {
    size: source,
    transform: affine(-1, 0, 0, 1, 1, 0),
    background: TRANSPARENT,
  };
}

// Rotates clockwise about the center, growing the canvas to the bounding box.
export function rotatePlan(
  source: Size,
  degrees: number,
  background: Vec4 = TRANSPARENT,
): SamplePlan {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  const size = round({
    width: Math.abs(source.width * cos) + Math.abs(source.height * sin),
    height: Math.abs(source.width * sin) + Math.abs(source.height * cos),
  });

  // Target pixel -> centered -> inverse rotation -> source uv.
  const a = (cos * size.width) / source.width;
  const c = (-sin * size.height) / source.width;
  const b = (sin * size.width) / source.height;
  const d = (cos * size.height) / source.height;

  return {
    size,
    transform: affine(a, b, c, d, 0.5 - (a + c) / 2, 0.5 - (b + d) / 2),
    background,
  };
}
