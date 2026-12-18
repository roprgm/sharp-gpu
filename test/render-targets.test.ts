import { expect, test } from "bun:test";
import { join } from "node:path";
import { chromium } from "playwright";

test("a clipped blur cannot pick up pixels from a destroyed clone", async () => {
  const { success, outputs, logs } = await Bun.build({
    entrypoints: [join(import.meta.dir, "../src/index.ts")],
    target: "browser",
  });
  if (!success || !outputs[0]) {
    throw new AggregateError(logs, "Failed to bundle the WebGL tests");
  }
  const script = Buffer.from(await outputs[0].arrayBuffer());
  const url = `data:text/javascript;base64,${script.toString("base64")}`;

  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    const pixels = await page.evaluate(async (url) => {
      const { SharpGPU }: typeof import("../src") = await import(url);
      const image = new SharpGPU().resize({ width: 4, height: 4 });
      const red = image.clone().color([1, 0, 0, 1]);
      image.color([0, 0, 1, 1]).blur(1);
      const gl = image.renderer.gl;
      const canvas = document.createElement("canvas");

      async function sampleEdge() {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 2, 4);
        await image.toCanvas(canvas);
        const pixel = new Uint8Array(4);
        gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        gl.disable(gl.SCISSOR_TEST);
        return [...pixel];
      }

      const fresh = await sampleEdge();
      await red.toCanvas(canvas);
      red.destroy();
      const reused = await sampleEdge();
      image.destroy();
      return { fresh, reused };
    }, url);

    expect(pixels.fresh[0]).toBe(0);
    expect(pixels.fresh[2]).toBeGreaterThan(0);
    expect(pixels.fresh[3]).toBeLessThan(255);
    expect(pixels.reused).toEqual(pixels.fresh);
  } finally {
    await browser.close();
  }
}, 30_000);
