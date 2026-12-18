import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { type Browser, chromium, type JSHandle } from "playwright";

type Fixture = typeof import("./transparent-exports");

let browser: Browser;
let fixture: JSHandle<Fixture>;

beforeAll(async () => {
  const { success, outputs, logs } = await Bun.build({
    entrypoints: [join(import.meta.dir, "transparent-exports.ts")],
    target: "browser",
  });
  if (!success || !outputs[0]) {
    throw new AggregateError(logs, "Failed to bundle the WebGL tests");
  }

  browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const script = Buffer.from(await outputs[0].arrayBuffer());
  const url = `data:text/javascript;base64,${script.toString("base64")}`;
  fixture = await page.evaluateHandle(
    (url): Promise<Fixture> => import(url),
    url,
  );
}, 30_000);

afterAll(() => browser?.close());

const translucent = [64, 100, 32, 128];
for (const { scale, pixels } of [
  { scale: 1, pixels: [translucent, [64, 100, 32, 255]] },
  { scale: 0.5, pixels: [[64, 100, 32, 64], translucent] },
]) {
  test(`toCanvas preserves RGB at alpha scale ${scale}`, async () => {
    const actual = await fixture.evaluate((f, a) => f.readCanvas(a), scale);
    expect(actual).toEqual(pixels);
  });

  test(`PNG preserves RGB at alpha scale ${scale}`, async () => {
    const actual = await fixture.evaluate((f, a) => f.readPng(a), scale);
    expect(actual).toEqual({ type: "image/png", pixels });
  });
}

for (const { type, alpha } of [
  { type: "image/jpeg", alpha: 255 },
  { type: "image/webp", alpha: 128 },
]) {
  test(`${type} matches the native canvas encoder`, async () => {
    const { native, actual } = await fixture.evaluate(
      (f, type) => f.readLossy(type),
      type,
    );
    for (const result of [native, actual]) {
      expect(result.type).toBe(type);
      expect(result.pixels.map((pixel) => pixel[3])).toEqual([alpha, 255]);
    }

    // WebP can round blue from 32 to 30. Allow one more level for readback.
    // The original bug shifted each translucent channel by at least 15.
    for (const [i, pixel] of actual.pixels.entries()) {
      for (const channel of [0, 1, 2]) {
        const delta = Math.abs(pixel[channel] - native.pixels[i][channel]);
        expect(delta, `block ${i}, channel ${channel}`).toBeLessThanOrEqual(3);
      }
    }
  });
}

test("explicit premultipliedAlpha overrides the default", async () => {
  const override = await fixture.evaluate(({ GLRenderer }) => {
    const attributes = { premultipliedAlpha: true };
    const { gl } = new GLRenderer({ attributes });
    return gl.getContextAttributes()?.premultipliedAlpha;
  });
  expect(override).toBe(true);
});

test("the renderer reuses a supplied WebGL context", async () => {
  const reused = await fixture.evaluate(({ GLRenderer }) => {
    const gl = document.createElement("canvas").getContext("webgl2");
    return gl !== null && new GLRenderer({ context: gl }).gl === gl;
  });
  expect(reused).toBe(true);
});
