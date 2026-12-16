import { SharpGPU } from "../src";
import { GLRenderer } from "../src/gl";

function createSurface() {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 16;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Failed to create a 2D test surface");
  }
  return context;
}

function fillBlock(ctx: CanvasRenderingContext2D, x: number, alpha: number) {
  const block = ctx.createImageData(16, 16);
  const pixel = [64, 100, 32, alpha];
  for (let i = 0; i < block.data.length; i += 4) {
    block.data.set(pixel, i);
  }
  ctx.putImageData(block, x, 0);
}

function sample(context: CanvasRenderingContext2D) {
  // Sample the block centers to avoid chroma bleed at the boundary.
  return [8, 24].map((x) => [...context.getImageData(x, 8, 1, 1).data]);
}

async function decode(blob: Blob) {
  const decoded = createSurface();
  const bitmap = await createImageBitmap(blob);
  try {
    decoded.drawImage(bitmap, 0, 0);
    return { type: blob.type, pixels: sample(decoded) };
  } finally {
    bitmap.close();
  }
}

async function readLossless(image: SharpGPU) {
  const target = createSurface();
  await image.toCanvas(target.canvas);
  return {
    canvas: sample(target),
    png: await decode(await image.toBlob("image/png")),
  };
}

async function readLossy(
  image: SharpGPU,
  source: HTMLCanvasElement,
  type: string,
) {
  const reference = await new Promise<Blob | null>((resolve) => {
    source.toBlob(resolve, type);
  });
  if (!reference) {
    throw new Error(`Failed to encode ${type} reference`);
  }
  return {
    native: await decode(reference),
    actual: await decode(await image.toBlob(type)),
  };
}

export async function checkExports() {
  const source = createSurface();
  fillBlock(source, 0, 128);
  fillBlock(source, 16, 255);
  const image = await SharpGPU.from(source.canvas.toDataURL());
  const unchanged = await readLossless(image);
  const jpeg = await readLossy(image, source.canvas, "image/jpeg");
  const webp = await readLossy(image, source.canvas, "image/webp");
  const halfAlpha = await readLossless(image.linear([1, 1, 1, 0.5]));

  const renderer = new GLRenderer({ attributes: { premultipliedAlpha: true } });
  const injected = new GLRenderer({ context: renderer.gl });
  return {
    unchanged,
    halfAlpha,
    jpeg,
    webp,
    override: renderer.gl.getContextAttributes()?.premultipliedAlpha,
    sameContext: injected.gl === renderer.gl,
  };
}
