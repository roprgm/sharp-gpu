import { SharpGPU } from "../../src";
import {
  assert,
  assertEqual,
  expectPixel,
  patternURL,
  renderToImageData,
  run,
  test,
} from "./harness";

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];

test("load preserves size, colors and orientation", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image);

  assertEqual(data.width, 64, "width");
  assertEqual(data.height, 64, "height");
  expectPixel(data, 16, 16, RED);
  expectPixel(data, 48, 16, GREEN);
  expectPixel(data, 16, 48, BLUE);
  expectPixel(data, 48, 48, WHITE);
});

test("resize by width keeps aspect ratio", async () => {
  const image = await SharpGPU.from(patternURL(64, 32));
  const data = await renderToImageData(image.resize({ width: 32 }));

  assertEqual(data.width, 32, "width");
  assertEqual(data.height, 16, "height");
  expectPixel(data, 8, 4, RED);
  expectPixel(data, 24, 12, WHITE);
});

test("resize to explicit dimensions", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.resize({ width: 20, height: 40 }));

  assertEqual(data.width, 20, "width");
  assertEqual(data.height, 40, "height");
});

test("blur mixes colors across edges", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.blur(4));

  // Center of the red/green boundary blends both.
  expectPixel(data, 32, 16, [128, 128, 0, 255], 40);
  // Quadrant centers stay close to their color.
  expectPixel(data, 8, 8, RED, 30);
});

test("modulate brightness 0 gives black", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.modulate({ brightness: 0 }));
  expectPixel(data, 48, 48, [0, 0, 0, 255]);
});

test("modulate hue 120 rotates red to green", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.modulate({ hue: 120 }));
  expectPixel(data, 16, 16, GREEN);
});

test("linear multiplies and adds", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.linear(0.5, 0.25));
  // White: 1 * 0.5 + 0.25 = 0.75.
  expectPixel(data, 48, 48, [191, 191, 191, 255]);
});

test("gamma brightens midtones", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.linear(0.5).gamma(2.2));
  // 0.5 ^ (1 / 2.2) ≈ 0.73.
  expectPixel(data, 48, 48, [186, 186, 186, 255]);
});

test("negate inverts colors", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.negate());
  expectPixel(data, 16, 16, [0, 255, 255, 255]);
  expectPixel(data, 48, 48, [0, 0, 0, 255]);
});

test("grayscale removes saturation", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.grayscale());
  const i = (16 * 64 + 16) * 4;
  const [r, g, b] = [data.data[i], data.data[i + 1], data.data[i + 2]];
  assert(
    Math.abs(r - g) <= 4 && Math.abs(g - b) <= 4,
    `not gray: ${r},${g},${b}`,
  );
});

test("tint scales channels", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.tint([1, 0.5, 0.5]));
  expectPixel(data, 48, 48, [255, 128, 128, 255]);
});

test("lut inverts luminance", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.lut([1, 0]));
  expectPixel(data, 48, 48, [0, 0, 0, 255]);
});

test("lut identity keeps colors", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.lut([0, 1]));
  expectPixel(data, 48, 48, WHITE);
  expectPixel(data, 16, 16, RED, 10);
});

test("clone isolates operations", async () => {
  const base = await SharpGPU.from(patternURL());
  const negated = await renderToImageData(base.clone().negate());
  const original = await renderToImageData(base);

  expectPixel(negated, 16, 16, [0, 255, 255, 255]);
  expectPixel(original, 16, 16, RED);
});

test("repeated renders are stable", async () => {
  const image = await SharpGPU.from(patternURL());
  image.negate();
  const first = await renderToImageData(image);
  const second = await renderToImageData(image);

  expectPixel(first, 16, 16, [0, 255, 255, 255]);
  expectPixel(second, 16, 16, [0, 255, 255, 255]);
});

test("toBlob exports an image", async () => {
  const image = await SharpGPU.from(patternURL());
  const blob = await image.toBlob("image/png");
  assertEqual(blob.type, "image/png", "blob type");
  assert(blob.size > 0, "blob is empty");
});

run();
