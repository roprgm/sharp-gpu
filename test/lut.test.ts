import { describe, expect, test } from "bun:test";
import { sampleCurve } from "../src/operations/lut";

describe("sampleCurve", () => {
  test("samples a function over 256 entries", () => {
    const data = sampleCurve((x) => x);
    expect(data.length).toBe(256);
    expect(data[0]).toBe(0);
    expect(data[128]).toBe(128);
    expect(data[255]).toBe(255);
  });

  test("interpolates control points linearly", () => {
    const data = sampleCurve([0, 1]);
    expect(data[0]).toBe(0);
    expect(data[255]).toBe(255);
    expect(data[64]).toBeGreaterThan(60);
    expect(data[64]).toBeLessThan(69);
  });

  test("inverts with a descending curve", () => {
    const data = sampleCurve([1, 0]);
    expect(data[0]).toBe(255);
    expect(data[255]).toBe(0);
  });

  test("clamps values outside [0, 1]", () => {
    const data = sampleCurve(() => 2);
    expect(data[0]).toBe(255);
  });
});
