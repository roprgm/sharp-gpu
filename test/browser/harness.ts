import { SharpGPU } from "../../src";

type TestFn = () => Promise<void>;

const tests: { name: string; fn: TestFn }[] = [];

export function test(name: string, fn: TestFn) {
  tests.push({ name, fn });
}

export function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

export function assertEqual(actual: unknown, expected: unknown, label: string) {
  assert(
    actual === expected,
    `${label}: expected ${String(expected)}, got ${String(actual)}`,
  );
}

// GPU roundtrips are lossy (uint8 → float → uint8), so compare with tolerance.
export function expectPixel(
  data: ImageData,
  x: number,
  y: number,
  rgba: number[],
  tolerance = 6,
) {
  const i = (y * data.width + x) * 4;
  const actual = [
    data.data[i],
    data.data[i + 1],
    data.data[i + 2],
    data.data[i + 3],
  ];
  for (let c = 0; c < 4; c++) {
    assert(
      Math.abs(actual[c] - rgba[c]) <= tolerance,
      `pixel (${x}, ${y}) channel ${c}: expected ${rgba[c]}±${tolerance}, got ${actual[c]}`,
    );
  }
}

export async function renderToImageData(image: SharpGPU): Promise<ImageData> {
  const canvas = document.createElement("canvas");
  await image.toCanvas(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get 2D context");
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// Quadrant pattern: red top-left, green top-right, blue bottom-left,
// white bottom-right. Makes orientation and geometry bugs obvious.
export function patternURL(width = 64, height = 64): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get 2D context");
  }

  const w = width / 2;
  const h = height / 2;
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#00ff00";
  ctx.fillRect(w, 0, w, h);
  ctx.fillStyle = "#0000ff";
  ctx.fillRect(0, h, w, h);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(w, h, w, h);

  return canvas.toDataURL();
}

export function solidURL(width: number, height: number, color: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get 2D context");
  }

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return canvas.toDataURL();
}

export async function run() {
  const results: string[] = [];
  let failed = 0;

  for (const { name, fn } of tests) {
    try {
      await fn();
      results.push(`PASS ${name}`);
    } catch (error) {
      failed += 1;
      results.push(`FAIL ${name}: ${(error as Error).message}`);
    }
  }

  const summary = `${tests.length - failed}/${tests.length} passed`;
  document.title = failed === 0 ? "PASS" : `FAIL (${failed})`;
  document.getElementById("results")!.textContent = [summary, ...results].join(
    "\n",
  );
}
