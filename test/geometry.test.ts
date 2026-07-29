import { describe, expect, test } from "bun:test";
import {
  anchor,
  computeSize,
  extendPlan,
  extractPlan,
  Mat3,
  resizePlan,
  rotatePlan,
  Size,
} from "../src/geometry";

// Applies a plan's transform the same way the shader does.
function mapUV(transform: Mat3, u: number, v: number): [number, number] {
  return [
    transform[0] * u + transform[3] * v + transform[6],
    transform[1] * u + transform[4] * v + transform[7],
  ];
}

function expectUV(actual: [number, number], expected: [number, number]) {
  expect(actual[0]).toBeCloseTo(expected[0], 5);
  expect(actual[1]).toBeCloseTo(expected[1], 5);
}

const LANDSCAPE: Size = { width: 100, height: 50 };

describe("computeSize", () => {
  test("uses both dimensions when given", () => {
    expect(computeSize(LANDSCAPE, { width: 10, height: 20 })).toEqual({
      width: 10,
      height: 20,
    });
  });

  test("derives the missing dimension from the aspect ratio", () => {
    expect(computeSize(LANDSCAPE, { width: 50 })).toEqual({
      width: 50,
      height: 25,
    });
    expect(computeSize(LANDSCAPE, { height: 25 })).toEqual({
      width: 50,
      height: 25,
    });
  });

  test("returns the source size without params", () => {
    expect(computeSize(LANDSCAPE, {})).toEqual(LANDSCAPE);
  });

  test("rounds and never returns less than one pixel", () => {
    expect(computeSize({ width: 3, height: 100 }, { width: 1 })).toEqual({
      width: 1,
      height: 33,
    });
    expect(computeSize({ width: 1000, height: 2 }, { height: 1 })).toEqual({
      width: 500,
      height: 1,
    });
  });
});

describe("anchor", () => {
  test("defaults to the center", () => {
    expect(anchor()).toEqual([0.5, 0.5]);
  });

  test("reads both axes from the name", () => {
    expect(anchor("top-left")).toEqual([0, 0]);
    expect(anchor("bottom-right")).toEqual([1, 1]);
    expect(anchor("top")).toEqual([0.5, 0]);
    expect(anchor("right")).toEqual([1, 0.5]);
  });
});

describe("resizePlan", () => {
  test("fill stretches to the requested size", () => {
    const plan = resizePlan(LANDSCAPE, { width: 40, height: 40, fit: "fill" });
    expect(plan.size).toEqual({ width: 40, height: 40 });
    expectUV(mapUV(plan.transform, 0, 0), [0, 0]);
    expectUV(mapUV(plan.transform, 1, 1), [1, 1]);
  });

  test("cover crops the longer axis and centers it", () => {
    const plan = resizePlan(LANDSCAPE, { width: 50, height: 50 });
    expect(plan.size).toEqual({ width: 50, height: 50 });
    // A square crop of a 100x50 source keeps x in [0.25, 0.75].
    expectUV(mapUV(plan.transform, 0, 0), [0.25, 0]);
    expectUV(mapUV(plan.transform, 1, 1), [0.75, 1]);
  });

  test("cover honors position", () => {
    const plan = resizePlan(LANDSCAPE, {
      width: 50,
      height: 50,
      position: "left",
    });
    expectUV(mapUV(plan.transform, 0, 0), [0, 0]);
    expectUV(mapUV(plan.transform, 1, 1), [0.5, 1]);
  });

  test("contain letterboxes inside the requested size", () => {
    const plan = resizePlan(LANDSCAPE, {
      width: 100,
      height: 100,
      fit: "contain",
    });
    expect(plan.size).toEqual({ width: 100, height: 100 });
    // The image occupies the middle half vertically; edges fall outside [0, 1].
    expectUV(mapUV(plan.transform, 0, 0.25), [0, 0]);
    expectUV(mapUV(plan.transform, 1, 0.75), [1, 1]);
    expect(mapUV(plan.transform, 0.5, 0)[1]).toBeLessThan(0);
    expect(mapUV(plan.transform, 0.5, 1)[1]).toBeGreaterThan(1);
  });

  test("inside fits within the box without padding", () => {
    const plan = resizePlan(LANDSCAPE, {
      width: 100,
      height: 100,
      fit: "inside",
    });
    expect(plan.size).toEqual({ width: 100, height: 50 });
  });

  test("outside covers the box", () => {
    const plan = resizePlan(LANDSCAPE, {
      width: 100,
      height: 100,
      fit: "outside",
    });
    expect(plan.size).toEqual({ width: 200, height: 100 });
  });

  test("a single dimension ignores fit", () => {
    const plan = resizePlan(LANDSCAPE, { width: 50, fit: "contain" });
    expect(plan.size).toEqual({ width: 50, height: 25 });
    expectUV(mapUV(plan.transform, 1, 1), [1, 1]);
  });
});

describe("extractPlan", () => {
  test("maps the target onto the requested rect", () => {
    const plan = extractPlan(
      { width: 100, height: 100 },
      { left: 10, top: 20, width: 20, height: 40 },
    );
    expect(plan.size).toEqual({ width: 20, height: 40 });
    // uv y is bottom-up: the rect spans y in [0.4, 0.8] from the bottom.
    expectUV(mapUV(plan.transform, 0, 0), [0.1, 0.4]);
    expectUV(mapUV(plan.transform, 1, 1), [0.3, 0.8]);
  });
});

describe("extendPlan", () => {
  test("grows the canvas and keeps the image in place", () => {
    const plan = extendPlan({ width: 100, height: 100 }, { left: 10, top: 10 });
    expect(plan.size).toEqual({ width: 110, height: 110 });
    // Padding is on the left and top, so the image keeps the bottom-right of
    // bottom-up uv space; the padded edges fall outside [0, 1].
    expectUV(mapUV(plan.transform, 10 / 110, 0), [0, 0]);
    expectUV(mapUV(plan.transform, 1, 100 / 110), [1, 1]);
    expect(mapUV(plan.transform, 0, 0.5)[0]).toBeLessThan(0);
    expect(mapUV(plan.transform, 0.5, 1)[1]).toBeGreaterThan(1);
  });
});

describe("rotatePlan", () => {
  test("keeps the size for full turns", () => {
    expect(rotatePlan(LANDSCAPE, 0).size).toEqual(LANDSCAPE);
    expect(rotatePlan(LANDSCAPE, 360).size).toEqual(LANDSCAPE);
  });

  test("swaps the size on quarter turns", () => {
    expect(rotatePlan(LANDSCAPE, 90).size).toEqual({ width: 50, height: 100 });
    expect(rotatePlan(LANDSCAPE, 270).size).toEqual({ width: 50, height: 100 });
  });

  test("grows to the bounding box on arbitrary angles", () => {
    const plan = rotatePlan({ width: 100, height: 100 }, 45);
    expect(plan.size.width).toBe(141);
    expect(plan.size.height).toBe(141);
  });

  test("moves the source top-left corner to the top-right at 90 degrees", () => {
    const plan = rotatePlan({ width: 100, height: 100 }, 90);
    // Target top-right in bottom-up uv is (1, 1); it must sample the source
    // top-left, which is (0, 1).
    expectUV(mapUV(plan.transform, 1, 1), [0, 1]);
    expectUV(mapUV(plan.transform, 0, 0), [1, 0]);
  });

  test("is identity at zero degrees", () => {
    const plan = rotatePlan({ width: 100, height: 100 }, 0);
    expectUV(mapUV(plan.transform, 0, 0), [0, 0]);
    expectUV(mapUV(plan.transform, 1, 1), [1, 1]);
  });
});
