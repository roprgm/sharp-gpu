import { expect, test } from "bun:test";
import { computeSize, ResizeParams } from "../src/operations/resize";

test("rounds only the missing dimension to the nearest positive pixel", () => {
  for (const [width, height, requested, expected] of [
    [2, 1, 1, 1],
    [7, 3, 1, 1],
    [7, 3, 3, 1],
    [7, 3, 4, 2],
    [10, 3, 5, 2],
    [10, 5, 5, 3],
    [4, 3, 800, 600],
  ]) {
    expect(computeSize({ width, height }, { width: requested })).toEqual({
      width: requested,
      height: expected,
    });
    expect(
      computeSize({ width: height, height: width }, { height: requested }),
    ).toEqual({
      width: expected,
      height: requested,
    });
  }
});

test("keeps explicit sizes and uses the latest aspect ratio", () => {
  const size = computeSize({ width: 2, height: 1 }, { width: 3, height: 7 });
  expect(size).toEqual({ width: 3, height: 7 });
  expect(computeSize(size, {})).toEqual(size);
  expect(computeSize(size, { width: undefined, height: 4 })).toEqual({
    width: 2,
    height: 4,
  });
});

test("rejects invalid dimensions even alongside a valid dimension", () => {
  const src = { width: 2, height: 1 };
  for (const bad of [
    0,
    -0,
    -1,
    0.5,
    2.5,
    NaN,
    Infinity,
    -Infinity,
    1e308,
    null,
    false,
    "2",
    Symbol(),
    Object.create(null),
  ]) {
    for (const other of [undefined, 1]) {
      expect(() => computeSize(src, { width: bad, height: other })).toThrow(
        /width must be a positive integer/,
      );
      expect(() => computeSize(src, { width: other, height: bad })).toThrow(
        /height must be a positive integer/,
      );
    }
  }
  expect(() => computeSize({ width: 0, height: 1 }, { height: 2 })).toThrow(
    RangeError,
  );
  expect(() => computeSize(src, { height: Number.MAX_SAFE_INTEGER })).toThrow(
    RangeError,
  );
});

test("requires a resize options object", () => {
  for (const params of [null, undefined, 42]) {
    expect(() =>
      computeSize({ width: 2, height: 1 }, params as unknown as ResizeParams),
    ).toThrow(TypeError);
  }
});
