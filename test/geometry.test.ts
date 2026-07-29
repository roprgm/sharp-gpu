import { describe, expect, test } from "bun:test";
import { computeSize } from "../src/geometry";

describe("computeSize", () => {
  test("uses both dimensions when given", () => {
    expect(
      computeSize({ width: 64, height: 32 }, { width: 10, height: 20 }),
    ).toEqual({
      width: 10,
      height: 20,
    });
  });

  test("derives height from aspect ratio", () => {
    expect(computeSize({ width: 64, height: 32 }, { width: 32 })).toEqual({
      width: 32,
      height: 16,
    });
  });

  test("derives width from aspect ratio", () => {
    expect(computeSize({ width: 64, height: 32 }, { height: 16 })).toEqual({
      width: 32,
      height: 16,
    });
  });

  test("returns source size without params", () => {
    expect(computeSize({ width: 64, height: 32 }, {})).toEqual({
      width: 64,
      height: 32,
    });
  });

  test("rounds derived dimensions to integers", () => {
    expect(computeSize({ width: 100, height: 30 }, { width: 50 })).toEqual({
      width: 50,
      height: 15,
    });
    expect(computeSize({ width: 3, height: 100 }, { width: 1 })).toEqual({
      width: 1,
      height: 33,
    });
  });

  test("never returns dimensions below 1", () => {
    expect(computeSize({ width: 1000, height: 2 }, { height: 1 })).toEqual({
      width: 500,
      height: 1,
    });
    expect(computeSize({ width: 2, height: 1000 }, { width: 1 })).toEqual({
      width: 1,
      height: 500,
    });
  });
});
