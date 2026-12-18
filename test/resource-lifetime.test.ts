import { afterEach, expect, test } from "bun:test";
import { SharpGPU } from "../src/core";
import { GLProgram, GLRenderer } from "../src/gl";

const globals = ["document", "Image"].map((key) => ({
  key,
  descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
}));

afterEach(() => {
  for (const { key, descriptor } of globals) {
    if (descriptor) {
      Object.defineProperty(globalThis, key, descriptor);
    } else {
      Reflect.deleteProperty(globalThis, key);
    }
  }
});

function setup() {
  const live = new Set<object>();
  const created = {
    texture: 0,
    framebuffer: 0,
    buffer: 0,
    program: 0,
    shader: 0,
  };
  function create(kind: keyof typeof created) {
    const handle = { kind, id: ++created[kind] };
    live.add(handle);
    return handle;
  }

  function remove(handle: object) {
    expect(live.delete(handle)).toBe(true);
  }

  function getParameter(key: number): number | number[] | null {
    if (key === gl.MAX_VIEWPORT_DIMS) {
      return [8192, 8192];
    }
    if (key === gl.MAX_TEXTURE_SIZE || key === gl.MAX_RENDERBUFFER_SIZE) {
      return 8192;
    }
    return null;
  }

  const gl = {
    canvas: { width: 2, height: 2 },
    MAX_TEXTURE_SIZE: 4,
    MAX_RENDERBUFFER_SIZE: 5,
    MAX_VIEWPORT_DIMS: 6,
    get drawingBufferWidth() {
      return this.canvas.width;
    },
    get drawingBufferHeight() {
      return this.canvas.height;
    },
    bound: null as WebGLFramebuffer | null,
    uploads: 0,
    clears: 0,
    createTexture: () => create("texture"),
    createFramebuffer: () => create("framebuffer"),
    createBuffer: () => create("buffer"),
    createProgram: () => create("program"),
    createShader: () => create("shader"),
    deleteTexture: remove,
    deleteFramebuffer: remove,
    deleteBuffer: remove,
    deleteProgram: remove,
    deleteShader: remove,
    bindFramebuffer(_: number, handle: WebGLFramebuffer | null) {
      this.bound = handle;
    },
    bindTexture(_: number, handle: WebGLTexture) {
      expect(live.has(handle)).toBe(true);
    },
    texImage2D() {
      this.uploads++;
    },
    clearBufferfv() {
      expect(this.bound).not.toBeNull();
      this.clears++;
    },
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: () => ({}),
    getAttribLocation: () => 0,
    getParameter,
  };

  const context = new Proxy(gl, {
    get(target, key) {
      return Reflect.get(target, key) ?? (() => {});
    },
  });
  Object.assign(globalThis, {
    document: { createElement: () => ({ getContext: () => context }) },
    Image: class {
      naturalWidth = 2;
      naturalHeight = 2;
      async decode() {}
    },
  });
  const canvas = {
    getContext: () => ({ drawImage() {} }),
  } as unknown as HTMLCanvasElement;
  return { gl, canvas, live, created };
}

test("ten same-size renders reuse both targets and release every handle once", async () => {
  const { gl, canvas, created, live } = setup();
  const image = await SharpGPU.from("input");
  for (let i = 0; i < 10; i++) {
    await image.toCanvas(canvas);
  }
  expect(created).toEqual({
    texture: 3,
    framebuffer: 2,
    buffer: 1,
    program: 1,
    shader: 2,
  });
  expect(gl.uploads).toBe(3);
  expect(gl.clears).toBe(18);
  image.destroy();
  image.destroy();
  expect(live.size).toBe(0);
  expect(() => image.clone()).toThrow("destroyed");
  await expect(image.toCanvas(canvas)).rejects.toThrow("destroyed");
  await expect(image.toBlob()).rejects.toThrow("destroyed");
  expect(live.size).toBe(0);
});

test("zero blur is a no-op only on a live pipeline", () => {
  setup();
  const image = new SharpGPU();
  expect(image.blur(0)).toBe(image);
  expect(image.operations).toHaveLength(0);
  image.destroy();
  expect(() => image.blur(0)).toThrow("destroyed");
});

test("destroy during an operation stops the final copy", async () => {
  const { canvas, created, live } = setup();
  const image = new SharpGPU();
  image.addOperation({
    run() {
      image.destroy();
    },
  });
  await expect(image.toCanvas(canvas)).rejects.toThrow("destroyed");
  expect(created.program).toBe(0);
  expect(live.size).toBe(0);
});

test("WebGL1 clears both reused targets and restores the clear color", async () => {
  const { gl, canvas } = setup();
  const { getParameter } = gl;
  Reflect.deleteProperty(gl, "clearBufferfv");
  const original = [0.25, 0.5, 0.75, 1];
  let color = original;
  const clears: number[][] = [];
  Object.assign(gl, {
    COLOR_CLEAR_VALUE: 1,
    getParameter(key: number) {
      return key === this.COLOR_CLEAR_VALUE ? color : getParameter(key);
    },
    clearColor(...rgba: number[]) {
      color = rgba;
    },
    clear() {
      clears.push(color);
    },
  });
  const image = new SharpGPU();
  await image.toCanvas(canvas);
  await image.toCanvas(canvas);
  expect(clears).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  expect(color).toEqual(original);
  image.destroy();
});

test("reused targets clear fully and restore caller state even on failure", async () => {
  const { gl, canvas, created, live } = setup();
  const { getParameter } = gl;
  const enabled = new Set([1, 2]);
  const original = [false, true, false, true];
  let mask = original;
  let clears = 0;
  Object.assign(gl, {
    SCISSOR_TEST: 1,
    RASTERIZER_DISCARD: 2,
    COLOR_WRITEMASK: 3,
    isEnabled: (key: number) => enabled.has(key),
    enable: (key: number) => enabled.add(key),
    disable: (key: number) => enabled.delete(key),
    getParameter: (key: number) => (key === 3 ? mask : getParameter(key)),
    colorMask(...channels: boolean[]) {
      mask = channels;
    },
    clearBufferfv() {
      expect(enabled.size).toBe(0);
      expect(mask).toEqual([true, true, true, true]);
      if (++clears === 2) {
        throw new Error("clear failed");
      }
    },
  });

  function expectRestored() {
    expect(enabled).toEqual(new Set([1, 2]));
    expect(mask).toEqual(original);
  }

  const image = new SharpGPU().addOperation({ run: expectRestored });
  await image.toCanvas(canvas);
  await expect(image.toCanvas(canvas)).rejects.toThrow("clear failed");
  expectRestored();
  expect(gl.bound).toBeNull();
  await image.toCanvas(canvas);
  expect(clears).toBe(4);
  expect(created.framebuffer).toBe(2);
  image.destroy();
  expect(live.size).toBe(0);
});

test("clones release private LUTs while keeping inherited inputs and LUTs alive", async () => {
  const { canvas, created, live } = setup();
  const image = (await SharpGPU.from("input")).lut([0, 1]);
  const clone = image.clone();
  image.destroy();
  await clone.toCanvas(canvas);
  const sharedCount = live.size;
  const branch = clone.clone().lut([1, 0]);
  await branch.toCanvas(canvas);
  expect(live.size).toBe(sharedCount + 1);
  branch.destroy();
  expect(live.size).toBe(sharedCount);
  await clone.toCanvas(canvas);
  expect(created.texture).toBe(5);
  clone.destroy();
  expect(live.size).toBe(0);
});

test("the original can reuse a LUT first uploaded by a destroyed clone", async () => {
  const { canvas, created, live } = setup();
  const image = (await SharpGPU.from("input")).lut([0, 1]);
  const clone = image.clone();
  await clone.toCanvas(canvas);
  clone.destroy();
  await image.toCanvas(canvas);
  expect(created.texture).toBe(4);
  image.destroy();
  expect(live.size).toBe(0);
});

test("nested clone renders reuse a separate pair of targets", async () => {
  const { canvas, created, live } = setup();
  const image = new SharpGPU();
  const clone = image.clone();
  const targets = new Set<WebGLFramebuffer>();
  clone.addOperation({
    run({ target }) {
      targets.add(target.handle);
    },
  });
  let nested: Promise<SharpGPU> | undefined;
  image.addOperation({
    run({ target }) {
      targets.add(target.handle);
      nested = clone.toCanvas(canvas);
    },
  });
  for (let i = 0; i < 2; i++) {
    await image.toCanvas(canvas);
    await nested;
    expect(targets.size).toBe(2);
  }
  expect(created.framebuffer).toBe(4);
  image.destroy();
  clone.destroy();
  expect(live.size).toBe(0);
});

test("interleaved draws bind their own buffers even after a peer is disposed", () => {
  const { gl, live } = setup();
  let bound: WebGLBuffer | null = null;
  let position: WebGLBuffer | null = null;
  let drawn: WebGLBuffer | null = null;
  Object.assign(gl, {
    bindBuffer(_: number, buffer: WebGLBuffer | null) {
      bound = buffer;
    },
    vertexAttribPointer() {
      position = bound;
    },
    drawArrays() {
      drawn = position;
    },
  });

  function draw(program: GLProgram) {
    program.draw();
    if (!drawn || !live.has(drawn)) {
      throw new Error("Missing or deleted vertex buffer");
    }
    return drawn;
  }

  const renderer = new GLRenderer();
  const peer = new GLRenderer({ context: renderer.gl });
  const first = renderer.program({});
  const second = peer.program({});
  const buffer = renderer.buffer({ data: [0, -1, 1, -1, 0, 1, 1, 1] });
  const half = renderer.program({
    attributes: { position: { buffer, size: 2 } },
  });
  const quad = draw(first);
  expect(draw(half)).toBe(buffer.handle);
  expect(draw(first)).toBe(quad);
  expect(draw(half)).toBe(buffer.handle);
  const peerQuad = draw(second);
  expect(peerQuad).not.toBe(quad);
  peer.dispose();
  expect(live.has(peerQuad)).toBe(false);
  expect(draw(first)).toBe(quad);
  renderer.dispose();
  expect(live).toEqual(new Set([buffer.handle]));
  buffer.dispose();
});

test("renderer and program disposal release each owned handle once", () => {
  const { live } = setup();
  const renderer = new GLRenderer();
  const definition = {};
  const program = renderer.program(definition);
  const held = renderer.program({});
  expect(renderer.program(definition)).toBe(program);
  program.dispose();
  expect(renderer.program(definition)).not.toBe(program);
  held.draw();
  renderer.dispose();
  held.dispose();
  expect(live.size).toBe(0);
});

test("borrowed renderer, operations, textures and attributes stay caller-owned", async () => {
  const { canvas, created, live } = setup();
  const renderer = new GLRenderer();
  const texture = renderer.texture();
  const buffer = renderer.buffer();
  renderer.framebuffer(texture).dispose();
  const definition = {
    attributes: { position: { buffer, size: 2 } },
  };
  const program = renderer.program(definition);
  const operation = {
    run() {},
    dispose() {
      throw new Error("borrowed");
    },
  };
  const image = new SharpGPU({ renderer, operations: [operation] }).copy(
    texture,
  );
  await image.toCanvas(canvas);
  image.destroy();
  expect(renderer.program(definition)).toBe(program);
  expect(created.program).toBe(2);
  renderer.dispose();
  renderer.dispose();
  expect(live).toEqual(new Set([texture.handle, buffer.handle]));
  texture.dispose();
  buffer.dispose();
  expect(live.size).toBe(0);
});

test("a failed LUT unbinds the target and retries without allocating more textures", async () => {
  const { gl, canvas, created, live } = setup();
  let calls = 0;
  const image = (await SharpGPU.from("input")).lut((x) => {
    if (++calls === 1) {
      throw new Error("interrupted");
    }
    return x;
  });
  await expect(image.toCanvas(canvas)).rejects.toThrow("interrupted");
  expect(gl.bound).toBeNull();
  await image.toCanvas(canvas);
  expect(calls).toBe(257);
  expect(created.texture).toBe(4);
  image.destroy();
  expect(live.size).toBe(0);
});

test("destroy during decode prevents a late texture allocation", async () => {
  const { created } = setup();
  const image = new SharpGPU();
  const loading = image.loadImage("input");
  image.destroy();
  await expect(loading).rejects.toThrow("destroyed");
  expect(created.texture).toBe(0);
});

test("partial initialization releases handles on failure", async () => {
  const { gl, canvas, live } = setup();
  const image = new SharpGPU();
  gl.texImage2D = () => {
    throw new Error("upload");
  };
  await expect(image.loadImage("input")).rejects.toThrow("upload");
  expect(live.size).toBe(0);
  gl.texImage2D = () => {};
  const createFramebuffer = gl.createFramebuffer;
  gl.createFramebuffer = () => {
    throw new Error("allocation");
  };
  await expect(image.toCanvas(canvas)).rejects.toThrow("allocation");
  expect(live.size).toBe(0);
  gl.createFramebuffer = createFramebuffer;
  let shaders = 0;
  gl.getShaderParameter = () => ++shaders !== 2;
  await expect(image.toCanvas(canvas)).rejects.toThrow("compile failed");
  expect(live.size).toBe(4);
  gl.getAttribLocation = () => -1;
  await expect(image.toCanvas(canvas)).rejects.toThrow("Attribute not found");
  expect(live.size).toBe(4);
  gl.getAttribLocation = () => 0;
  await image.toCanvas(canvas);
  image.destroy();
  expect(live.size).toBe(0);
});
