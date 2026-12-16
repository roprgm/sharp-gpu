import { SharpGPU } from "../src";

export { GLRenderer } from "../src/gl";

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

async function createImage(alphaScale = 1) {
  const ctx = createSurface();
  ctx.fillStyle = "rgba(64, 100, 32, 0.5)";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "rgb(64, 100, 32)";
  ctx.fillRect(16, 0, 16, 16);

  const image = await SharpGPU.from(ctx.canvas.toDataURL());
  if (alphaScale !== 1) {
    image.linear([1, 1, 1, alphaScale]);
  }
  return { image, source: ctx.canvas };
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

export async function readCanvas(alphaScale: number) {
  const { image } = await createImage(alphaScale);
  const target = createSurface();
  await image.toCanvas(target.canvas);
  return sample(target);
}

export async function readPng(alphaScale: number) {
  const { image } = await createImage(alphaScale);
  return decode(await image.toBlob("image/png"));
}

export async function readLossy(type: string) {
  const { image, source } = await createImage();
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
