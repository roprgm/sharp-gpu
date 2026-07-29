import { SharpGPU } from "../../src";
import {
  assert,
  assertEqual,
  expectPixel,
  patternURL,
  renderToImageData,
  run,
  solidURL,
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

test("resize cover crops the longer axis", async () => {
  const image = await SharpGPU.from(patternURL(64, 32));
  const data = await renderToImageData(image.resize({ width: 32, height: 32 }));

  assertEqual(data.width, 32, "width");
  assertEqual(data.height, 32, "height");
  expectPixel(data, 8, 8, RED);
  expectPixel(data, 24, 24, WHITE);
});

test("resize contain pads with the background", async () => {
  const image = await SharpGPU.from(patternURL(64, 32));
  const data = await renderToImageData(
    image.resize({
      width: 64,
      height: 64,
      fit: "contain",
      background: [0, 0, 0, 1],
    }),
  );

  assertEqual(data.height, 64, "height");
  expectPixel(data, 32, 4, [0, 0, 0, 255]);
  expectPixel(data, 32, 60, [0, 0, 0, 255]);
  expectPixel(data, 16, 24, RED);
});

test("resize inside keeps the aspect ratio without padding", async () => {
  const image = await SharpGPU.from(patternURL(64, 32));
  const data = await renderToImageData(
    image.resize({ width: 64, height: 64, fit: "inside" }),
  );

  assertEqual(data.width, 64, "width");
  assertEqual(data.height, 32, "height");
});

test("extract crops a region", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.extract({ left: 32, top: 0, width: 32, height: 32 }),
  );

  assertEqual(data.width, 32, "width");
  assertEqual(data.height, 32, "height");
  expectPixel(data, 16, 16, GREEN);
});

test("extend pads with the background", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.extend({ left: 10, top: 20, background: [0, 0, 0, 1] }),
  );

  assertEqual(data.width, 74, "width");
  assertEqual(data.height, 84, "height");
  expectPixel(data, 2, 2, [0, 0, 0, 255]);
  // The original top-left corner now sits at (10, 20).
  expectPixel(data, 20, 30, RED);
});

test("flip mirrors vertically", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.flip());
  expectPixel(data, 16, 16, BLUE);
  expectPixel(data, 48, 48, GREEN);
});

test("flop mirrors horizontally", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.flop());
  expectPixel(data, 16, 16, GREEN);
  expectPixel(data, 48, 48, BLUE);
});

test("rotate 90 turns clockwise", async () => {
  const image = await SharpGPU.from(patternURL(64, 32));
  const data = await renderToImageData(image.rotate(90));

  assertEqual(data.width, 32, "width");
  assertEqual(data.height, 64, "height");
  // Red was top-left, so it lands top-right.
  expectPixel(data, 24, 16, RED);
  expectPixel(data, 8, 16, BLUE);
});

test("rotate 180 flips both axes", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.rotate(180));
  expectPixel(data, 16, 16, WHITE);
  expectPixel(data, 48, 48, RED);
});

test("rotate 45 grows the canvas and fills corners", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.rotate(45, [0, 0, 0, 1]));

  assertEqual(data.width, 91, "width");
  expectPixel(data, 2, 2, [0, 0, 0, 255]);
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

test("convolve with an identity kernel keeps the image", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.convolve({
      width: 3,
      height: 3,
      kernel: [0, 0, 0, 0, 1, 0, 0, 0, 0],
    }),
  );
  expectPixel(data, 16, 16, RED);
  expectPixel(data, 48, 48, WHITE);
});

test("convolve with a box kernel blurs edges", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.convolve({
      width: 3,
      height: 3,
      kernel: new Array(9).fill(1),
    }),
  );
  // Quadrant interiors are untouched; the boundary mixes red and green.
  expectPixel(data, 8, 8, RED);
  expectPixel(data, 31, 16, [170, 85, 0, 255], 20);
});

test("convolve honors offset", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.convolve({
      width: 1,
      height: 1,
      kernel: [0],
      scale: 1,
      offset: 0.5,
    }),
  );
  expectPixel(data, 16, 16, [128, 128, 128, 255]);
});

test("sharpen keeps flat areas unchanged", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.sharpen(1));
  expectPixel(data, 8, 8, RED);
  expectPixel(data, 40, 40, WHITE);
});

test("median removes single-pixel noise", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#000000";
  ctx.fillRect(8, 8, 1, 1);

  const image = await SharpGPU.from(canvas.toDataURL());
  const noisy = await renderToImageData(image.clone());
  const filtered = await renderToImageData(image.median());

  expectPixel(noisy, 8, 8, [0, 0, 0, 255]);
  expectPixel(filtered, 8, 8, WHITE);
  expectPixel(filtered, 2, 2, WHITE);
});

test("threshold splits on luminance", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.threshold(0.5));
  // Red luma is 0.21, white is 1.
  expectPixel(data, 16, 16, [0, 0, 0, 255]);
  expectPixel(data, 48, 48, WHITE);
});

test("threshold per channel keeps channels independent", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.threshold(0.5, { grayscale: false }),
  );
  expectPixel(data, 16, 16, RED);
});

test("recomb swaps channels", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.recomb([
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ]),
  );
  // Output red takes green and output blue takes red, so red rotates to blue
  // and green rotates to red.
  expectPixel(data, 16, 16, BLUE);
  expectPixel(data, 48, 16, RED);
});

test("grayscale uses luma weights", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.grayscale());
  expectPixel(data, 16, 16, [54, 54, 54, 255], 3);
  expectPixel(data, 48, 16, [182, 182, 182, 255], 3);
});

test("extractChannel isolates one channel", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.extractChannel("green"));
  expectPixel(data, 16, 16, [0, 0, 0, 255]);
  expectPixel(data, 48, 16, WHITE);
});

test("flatten composites over a background", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.extend({ left: 10, background: [0, 0, 0, 0] }).flatten([1, 0, 0, 1]),
  );
  expectPixel(data, 2, 32, RED);
});

test("removeAlpha makes the image opaque", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.extend({ left: 10, background: [0, 0, 0, 0] }).removeAlpha(),
  );
  expectPixel(data, 2, 32, [0, 0, 0, 255]);
});

test("normalize stretches a low-contrast image", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(image.linear(0.5, 0.25).normalize());
  // The compressed 0.25..0.75 range is pushed back out to 0..1: the brightest
  // pixel returns to white and the raised black floor drops back down.
  expectPixel(data, 48, 48, WHITE, 12);
  const floor = (48 * 64 + 16) * 4;
  assert(
    data.data[floor] < 40,
    `expected the black floor to drop, got ${data.data[floor]}`,
  );
});

test("composite places an overlay by gravity", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.composite([
      { input: solidURL(16, 16, "#000000"), gravity: "top-left" },
    ]),
  );

  expectPixel(data, 8, 8, [0, 0, 0, 255]);
  expectPixel(data, 48, 48, WHITE);
});

test("composite places an overlay at top/left", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.composite([{ input: solidURL(8, 8, "#000000"), left: 40, top: 40 }]),
  );

  expectPixel(data, 44, 44, [0, 0, 0, 255]);
  expectPixel(data, 8, 8, RED);
});

test("composite multiply darkens the base", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.composite([
      { input: solidURL(64, 64, "#808080"), blend: "multiply" },
    ]),
  );

  // White * 0.5 stays mid grey; red keeps only its red channel halved.
  expectPixel(data, 48, 48, [128, 128, 128, 255], 4);
  expectPixel(data, 16, 16, [128, 0, 0, 255], 4);
});

test("composite screen brightens the base", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.composite([{ input: solidURL(64, 64, "#808080"), blend: "screen" }]),
  );

  expectPixel(data, 16, 16, [255, 128, 128, 255], 4);
});

test("composite stacks multiple overlays", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await renderToImageData(
    image.composite([
      { input: solidURL(32, 32, "#000000"), gravity: "top-left" },
      { input: solidURL(16, 16, "#00ff00"), gravity: "top-left" },
    ]),
  );

  expectPixel(data, 8, 8, GREEN);
  expectPixel(data, 24, 24, [0, 0, 0, 255]);
});

test("metadata reports the loaded size", async () => {
  const image = await SharpGPU.from(patternURL(48, 24));
  const meta = image.metadata();
  assertEqual(meta.width, 48, "width");
  assertEqual(meta.height, 24, "height");

  // Pending operations do not change it, matching sharp.
  image.resize({ width: 12 });
  assertEqual(image.metadata().width, 48, "width after resize");
});

test("toImageData returns top-down rows", async () => {
  const image = await SharpGPU.from(patternURL());
  const data = await image.toImageData();

  assertEqual(data.width, 64, "width");
  assertEqual(data.height, 64, "height");
  expectPixel(data, 16, 16, RED);
  expectPixel(data, 48, 48, WHITE);
});

test("accepts a Blob as input", async () => {
  const source = await SharpGPU.from(patternURL());
  const blob = await source.toBlob("image/png");
  const data = await renderToImageData(await SharpGPU.from(blob));

  expectPixel(data, 16, 16, RED);
  expectPixel(data, 48, 48, WHITE);
});

test("accepts ImageData as input", async () => {
  const source = await SharpGPU.from(patternURL());
  const imageData = await source.toImageData();
  const data = await renderToImageData(await SharpGPU.from(imageData));

  expectPixel(data, 16, 16, RED);
  expectPixel(data, 48, 48, WHITE);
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

test("destroy releases every texture it allocated", async () => {
  const image = new SharpGPU();
  const gl = image.renderer.gl;

  // Record every handle the pipeline allocates, including input, overlay and
  // ping-pong textures.
  const textures: WebGLTexture[] = [];
  const createTexture = gl.createTexture.bind(gl);
  gl.createTexture = () => {
    const handle = createTexture();
    textures.push(handle);
    return handle;
  };

  await image.loadImage(patternURL());
  await image
    .composite([{ input: solidURL(8, 8, "#000000") }])
    .lut([0, 1])
    .toImageData();

  assert(textures.length > 0, "no textures were allocated");

  image.destroy();
  const alive = textures.filter((texture) => gl.isTexture(texture));
  assertEqual(alive.length, 0, `${alive.length} textures alive after destroy`);
});

test("toBlob exports an image", async () => {
  const image = await SharpGPU.from(patternURL());
  const blob = await image.toBlob("image/png");
  assertEqual(blob.type, "image/png", "blob type");
  assert(blob.size > 0, "blob is empty");
});

run();
