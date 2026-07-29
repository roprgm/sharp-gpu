import { describe, expect, test } from "bun:test";
import { placement } from "../src/operations/composite";
import { flipRows } from "../src/output";

const BASE = { width: 100, height: 100 };
const OVERLAY = { width: 20, height: 10 };

describe("placement", () => {
  test("centers by default", () => {
    expect(placement(BASE, OVERLAY, { input: "" })).toEqual({
      left: 40,
      top: 45,
      ...OVERLAY,
    });
  });

  test("anchors to a gravity corner", () => {
    expect(
      placement(BASE, OVERLAY, { input: "", gravity: "bottom-right" }),
    ).toEqual({ left: 80, top: 90, ...OVERLAY });
  });

  test("explicit offsets win over gravity", () => {
    expect(
      placement(BASE, OVERLAY, {
        input: "",
        gravity: "bottom-right",
        left: 5,
        top: 7,
      }),
    ).toEqual({ left: 5, top: 7, ...OVERLAY });
  });

  test("a single explicit offset leaves the other axis to gravity", () => {
    expect(placement(BASE, OVERLAY, { input: "", top: 0 })).toEqual({
      left: 40,
      top: 0,
      ...OVERLAY,
    });
  });
});

describe("flipRows", () => {
  test("reverses row order", () => {
    // Two rows of one pixel each.
    const pixels = new Uint8ClampedArray([1, 2, 3, 4, 5, 6, 7, 8]);
    const flipped = flipRows(pixels, { width: 1, height: 2 });
    expect(Array.from(flipped)).toEqual([5, 6, 7, 8, 1, 2, 3, 4]);
  });

  test("keeps pixel order within a row", () => {
    const pixels = new Uint8ClampedArray([1, 1, 1, 1, 2, 2, 2, 2]);
    const flipped = flipRows(pixels, { width: 2, height: 1 });
    expect(Array.from(flipped)).toEqual([1, 1, 1, 1, 2, 2, 2, 2]);
  });
});
