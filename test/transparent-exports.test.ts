import { expect, test } from "bun:test";
import { join } from "node:path";
import { chromium } from "playwright";

type Fixture = typeof import("./transparent-exports");

function expectLossyRgb(actual: number[], native: number[], label: string) {
  for (const channel of [0, 1, 2]) {
    const delta = Math.abs(actual[channel] - native[channel]);
    expect(delta, `${label}, channel ${channel}`).toBeLessThanOrEqual(3);
  }
}

test("canvas, PNG, JPEG and WebP exports handle transparency", async () => {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "transparent-exports.ts")],
    target: "browser",
  });
  if (!build.success || !build.outputs[0]) {
    throw new AggregateError(build.logs, "Failed to bundle the WebGL test");
  }

  const script = Buffer.from(await build.outputs[0].arrayBuffer());
  const scriptUrl = `data:text/javascript;base64,${script.toString("base64")}`;
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    const result = await page.evaluate(async (url) => {
      const fixture: Fixture = await import(url);
      return fixture.checkExports();
    }, scriptUrl);

    const translucent = [64, 100, 32, 128];
    const original = [translucent, [64, 100, 32, 255]];
    const half = [[64, 100, 32, 64], translucent];
    expect(result.unchanged.canvas).toEqual(original);
    expect(result.unchanged.png).toEqual({
      type: "image/png",
      pixels: original,
    });
    expect(result.halfAlpha.canvas).toEqual(half);
    expect(result.halfAlpha.png).toEqual({ type: "image/png", pixels: half });

    for (const [type, { native, actual }, alpha] of [
      ["image/jpeg", result.jpeg, 255],
      ["image/webp", result.webp, 128],
    ] as const) {
      expect(native.type).toBe(type);
      expect(actual.type).toBe(type);
      expect(native.pixels.map((pixel) => pixel[3])).toEqual([alpha, 255]);
      expect(actual.pixels.map((pixel) => pixel[3])).toEqual([alpha, 255]);
      for (const [i, pixel] of actual.pixels.entries()) {
        expectLossyRgb(pixel, native.pixels[i], `${type} block ${i}`);
      }
    }

    expect(result.override).toBe(true);
    expect(result.sameContext).toBe(true);
  } finally {
    await browser.close();
  }
}, 30_000);
