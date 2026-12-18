import { expect, mock, test } from "bun:test";
import { SharpGPU } from "../src/core";
import { GLContext, GLRenderer } from "../src/gl";

function setup() {
  const calls: string[] = [];
  const canvas = { width: 4, height: 2, toBlob: mock() };
  const limits = new Map<number, number | number[]>([
    [1, 32],
    [2, 12],
    [3, [24, 16]],
  ]);
  const gl = {
    canvas,
    MAX_TEXTURE_SIZE: 1,
    MAX_RENDERBUFFER_SIZE: 2,
    MAX_VIEWPORT_DIMS: 3,
    getParameter: mock((key: number) => limits.get(key)),
    get drawingBufferWidth() {
      return canvas.width;
    },
    get drawingBufferHeight() {
      return canvas.height;
    },
    createTexture: mock(() => ({})),
    deleteTexture: mock(),
    bindTexture() {},
    texParameteri() {},
    pixelStorei() {},
    texImage2D(...args: number[]) {
      calls.push(`upload ${args[3]}x${args[4]}`);
    },
    createFramebuffer: () => ({}),
    bindFramebuffer() {},
    framebufferTexture2D() {},
    viewport(x: number, y: number, width: number, height: number) {
      calls.push(`viewport ${width}x${height}`);
    },
  };
  const renderer = new GLRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    context: gl as unknown as GLContext,
  });
  Object.assign(renderer, { program: () => ({ draw() {} }) });
  return {
    gl,
    canvas,
    renderer,
    calls,
    limits,
    image: new SharpGPU({ renderer }),
  };
}

test("guards texture creation and updates before upload without corrupting dimensions", () => {
  const { gl, renderer, calls } = setup();
  expect(() => renderer.texture({ width: 33 })).toThrow(/33x1.*32x32/);
  expect(gl.deleteTexture).toHaveBeenCalledTimes(1);

  const texture = renderer.texture({ width: 32, height: 1 });
  for (const height of [0, -1, 1.5, NaN, Infinity, 33]) {
    expect(() => texture.update({ height })).toThrow(RangeError);
    expect(() => texture.resize(1, height)).toThrow(RangeError);
  }
  expect([texture.width, texture.height]).toEqual([32, 1]);
  expect(calls).toEqual(["upload 32x1"]);
  texture.resize(2, 1);
  renderer.resize(2, 1);
  expect(calls.slice(1)).toEqual(["upload 2x1", "viewport 2x1"]);
  expect(gl.getParameter).toHaveBeenCalledTimes(3);
});

test("does not cache unavailable limits or allocate oversized scratch textures", () => {
  const { gl, canvas, renderer, limits } = setup();
  limits.delete(gl.MAX_VIEWPORT_DIMS);
  expect(() => renderer.framebuffer()).toThrow(/limits/);
  limits.set(gl.MAX_VIEWPORT_DIMS, [24, 16]);
  canvas.height = 17;
  expect(() => renderer.framebuffer()).toThrow(/4x17.*24x16/);
  expect(gl.createTexture).not.toHaveBeenCalled();

  canvas.width = canvas.height = 0;
  const framebuffer = renderer.framebuffer();
  const { texture } = framebuffer;
  expect([texture.width, texture.height]).toEqual([1, 1]);
  texture.resize(25, 1);
  expect(() => renderer.framebuffer(texture)).toThrow(RangeError);
  expect(() => framebuffer.use(() => {})).toThrow(RangeError);
});

test("respects viewport axes and applies the renderbuffer limit only to the output", async () => {
  const { image, canvas, calls } = setup();
  const target = { width: 9, height: 8 } as HTMLCanvasElement;
  for (const params of [
    { width: 25 },
    { width: 1, height: 17 },
    { height: 13 },
  ]) {
    calls.length = 0;
    await expect(image.clone().resize(params).toCanvas(target)).rejects.toThrow(
      RangeError,
    );
    expect(calls).toEqual(["upload 4x2", "upload 4x2"]);
    expect(image.size).toEqual({ width: 4, height: 2 });
    expect([target.width, target.height]).toEqual([9, 8]);
  }
  await expect(image.clone().resize({ width: 13 }).toBlob()).rejects.toThrow(
    /13x7.*12x12/,
  );
  expect(canvas.toBlob).not.toHaveBeenCalled();

  const blob = new Blob(["pixels"]);
  canvas.toBlob.mockImplementation((callback: BlobCallback) => callback(blob));
  const result = await image
    .clone()
    .resize({ width: 24, height: 16 })
    .resize({ width: 12 })
    .toBlob("image/webp", 0.8);
  expect(result).toBe(blob);
  expect(canvas.toBlob).toHaveBeenCalledWith(
    expect.any(Function),
    "image/webp",
    0.8,
  );
  expect(image.size).toEqual({ width: 12, height: 8 });
});

test("rolls back a clamped drawing buffer before restoring a valid viewport", () => {
  const { renderer, gl, canvas, calls } = setup();
  Object.defineProperty(gl, "drawingBufferWidth", {
    get: () => Math.min(canvas.width, 6),
  });
  for (const previous of [0, 8, 4]) {
    canvas.width = previous;
    expect(() => renderer.resize(8, 3)).toThrow(/8x3.*6x3/);
    expect([canvas.width, canvas.height]).toEqual([previous, 2]);
  }
  canvas.width = 8;
  expect(() => renderer.resize(8, 2)).toThrow(/8x2.*6x2/);
  expect(calls).toEqual(["viewport 4x2"]);
  renderer.resize(5, 3);
  expect(calls).toEqual(["viewport 4x2", "viewport 5x3"]);
});

test("rejects a null blob with an error", async () => {
  const { image, canvas } = setup();
  canvas.toBlob.mockImplementation((callback: BlobCallback) => callback(null));
  await expect(image.resize({ width: 1 }).toBlob()).rejects.toThrow(/blob/);
  expect(image.size).toEqual({ width: 1, height: 1 });
});

test("uses decoded image dimensions before uploading", async () => {
  const { image, calls } = setup();
  const original = globalThis.Image;
  class TestImage {
    width = 8;
    height = 4;
    naturalWidth = 0;
    naturalHeight = 1;
    set src(value: string) {
      this.naturalWidth = Number(value);
    }
    async decode() {}
  }
  try {
    globalThis.Image = TestImage as unknown as typeof Image;
    await expect(image.loadImage("0")).rejects.toThrow(RangeError);
    await expect(image.loadImage("33")).rejects.toThrow(/33x1/);
    expect(calls).toEqual([]);
    await image.loadImage("2");
    const { canvas } = image;
    canvas.toBlob = (callback) => callback(new Blob());
    await image.toBlob();
    expect(image.size).toEqual({ width: 2, height: 1 });
  } finally {
    if (original === undefined) {
      Reflect.deleteProperty(globalThis, "Image");
    } else {
      globalThis.Image = original;
    }
  }
});
