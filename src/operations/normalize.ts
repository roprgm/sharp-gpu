import { Vec4 } from "../utils/vector";
import { LINEAR } from "./linear";
import { Operation, OperationContext } from "./base";

export type Range = {
  min: number;
  max: number;
};

// Luminance range over opaque pixels; fully transparent padding is ignored so
// that extend() or rotate() do not flatten the result.
export function luminanceRange(pixels: Uint8ClampedArray): Range {
  let min = 255;
  let max = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) {
      continue;
    }
    const luma =
      0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    min = Math.min(min, luma);
    max = Math.max(max, luma);
  }

  return min > max ? { min: 0, max: 255 } : { min, max };
}

export function stretch({ min, max }: Range): { multiply: Vec4; add: Vec4 } {
  // A flat image has no range to stretch; leave it alone.
  if (max <= min) {
    return { multiply: [1, 1, 1, 1], add: [0, 0, 0, 0] };
  }

  const scale = 255 / (max - min);
  const shift = (-min / 255) * scale;
  return {
    multiply: [scale, scale, scale, 1],
    add: [shift, shift, shift, 0],
  };
}

// Stretches luminance to the full dynamic range. Reads the pipeline back to the
// CPU, so it forces a GPU sync.
export class NormalizeOperation extends Operation {
  run(ctx: OperationContext) {
    const range = luminanceRange(ctx.renderer.readPixels(ctx.source));
    const { multiply, add } = stretch(range);

    ctx.target.use(() => {
      ctx.renderer.program(LINEAR).draw({ source: ctx.source, multiply, add });
    });
  }
}
