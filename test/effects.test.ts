import { describe, expect, test } from "bun:test";
import { kernelScale, padKernel } from "../src/operations/convolve";
import { luminanceRange, stretch } from "../src/operations/normalize";

describe("padKernel", () => {
  test("lays rows out on a fixed stride", () => {
    const padded = padKernel({
      width: 3,
      height: 2,
      kernel: [1, 2, 3, 4, 5, 6],
    });

    expect(padded.length).toBe(49);
    expect(Array.from(padded.slice(0, 3))).toEqual([1, 2, 3]);
    expect(Array.from(padded.slice(7, 10))).toEqual([4, 5, 6]);
    expect(padded[3]).toBe(0);
  });

  test("rejects a kernel that does not match its shape", () => {
    expect(() => padKernel({ width: 3, height: 3, kernel: [1] })).toThrow(
      "must hold 9 values",
    );
  });

  test("rejects kernels larger than the shader supports", () => {
    expect(() =>
      padKernel({ width: 9, height: 9, kernel: new Array(81).fill(0) }),
    ).toThrow("at most 7x7");
  });
});

describe("kernelScale", () => {
  test("defaults to the kernel sum", () => {
    expect(kernelScale({ width: 2, height: 1, kernel: [1, 3] })).toBe(4);
  });

  test("falls back to 1 for zero-sum kernels", () => {
    expect(kernelScale({ width: 2, height: 1, kernel: [1, -1] })).toBe(1);
  });

  test("honors an explicit scale", () => {
    expect(kernelScale({ width: 2, height: 1, kernel: [1, 3], scale: 2 })).toBe(
      2,
    );
  });
});

// Pixels are RGBA quads: [r, g, b, a].
function pixels(...values: number[][]) {
  return new Uint8ClampedArray(values.flat());
}

describe("luminanceRange", () => {
  test("spans the darkest and brightest pixels", () => {
    const range = luminanceRange(
      pixels([0, 0, 0, 255], [255, 255, 255, 255], [128, 128, 128, 255]),
    );
    expect(range.min).toBeCloseTo(0, 3);
    expect(range.max).toBeCloseTo(255, 3);
  });

  test("ignores fully transparent pixels", () => {
    const range = luminanceRange(
      pixels([0, 0, 0, 0], [128, 128, 128, 255], [200, 200, 200, 255]),
    );
    expect(range.min).toBeCloseTo(128, 3);
    expect(range.max).toBeCloseTo(200, 3);
  });

  test("falls back to the full range when everything is transparent", () => {
    expect(luminanceRange(pixels([10, 10, 10, 0]))).toEqual({
      min: 0,
      max: 255,
    });
  });
});

describe("stretch", () => {
  test("maps the range onto 0..1", () => {
    const { multiply, add } = stretch({ min: 64, max: 192 });
    const apply = (value: number) => (value / 255) * multiply[0] + add[0];
    expect(apply(64)).toBeCloseTo(0, 5);
    expect(apply(192)).toBeCloseTo(1, 5);
  });

  test("is a no-op for a flat image", () => {
    expect(stretch({ min: 100, max: 100 })).toEqual({
      multiply: [1, 1, 1, 1],
      add: [0, 0, 0, 0],
    });
  });

  test("leaves alpha untouched", () => {
    const { multiply, add } = stretch({ min: 0, max: 255 });
    expect(multiply[3]).toBe(1);
    expect(add[3]).toBe(0);
  });
});
