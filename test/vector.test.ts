import { describe, expect, test } from "bun:test";
import { clampVec3Min, toVec3, toVec4 } from "../src/utils/vector";

describe("toVec3", () => {
  test("broadcasts a number", () => {
    expect(toVec3(2, 1)).toEqual([2, 2, 2]);
  });

  test("passes an array through", () => {
    expect(toVec3([1, 2, 3], 0)).toEqual([1, 2, 3]);
  });

  test("returns the fallback when undefined", () => {
    expect(toVec3(undefined, 5)).toEqual([5, 5, 5]);
  });
});

describe("toVec4", () => {
  test("broadcasts a number with a separate alpha fallback", () => {
    expect(toVec4(2, 1, 9)).toEqual([2, 2, 2, 9]);
  });

  test("fills missing alpha from a vec3", () => {
    expect(toVec4([1, 2, 3], 0, 7)).toEqual([1, 2, 3, 7]);
  });

  test("keeps an explicit alpha", () => {
    expect(toVec4([1, 2, 3, 4], 0, 7)).toEqual([1, 2, 3, 4]);
  });
});

describe("clampVec3Min", () => {
  test("clamps each component", () => {
    expect(clampVec3Min([0, 0.5, -1], 0.1)).toEqual([0.1, 0.5, 0.1]);
  });
});
