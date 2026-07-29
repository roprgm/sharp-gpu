import { GLFramebuffer } from "./framebuffer";
import { GLProgram, GLProgramDefinition } from "./program";
import { GLContext, GLTexture, GLTextureParams } from "./texture";

export type GLRendererParams = {
  context?: GLContext;
  canvas?: HTMLCanvasElement;
  attributes?: WebGLContextAttributes;
};

// Owns the WebGL context and everything allocated from it.
export class GLRenderer {
  readonly gl: GLContext;
  private programs = new Map<GLProgramDefinition, GLProgram>();
  private textures = new Set<GLTexture>();
  private scratch?: [GLFramebuffer, GLFramebuffer];
  private readback?: WebGLFramebuffer;

  constructor(params: GLRendererParams = {}) {
    const canvas = params.canvas ?? document.createElement("canvas");
    const context =
      params.context ??
      canvas.getContext("webgl2", {
        alpha: true,
        // Shaders work on straight alpha, so the canvas must not premultiply.
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
        depth: false,
        ...params.attributes,
      });

    if (!context) {
      throw new Error("Failed to create WebGL context");
    }

    this.gl = context;
  }

  get canvas() {
    return this.gl.canvas as HTMLCanvasElement;
  }

  resize(width: number, height: number) {
    if (this.canvas.width !== width) {
      this.canvas.width = width;
    }
    if (this.canvas.height !== height) {
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
  }

  // Programs are cached per definition, so operations can share one instance.
  program<Props extends {} = {}>(definition: GLProgramDefinition<Props>) {
    const cached = this.programs.get(definition as GLProgramDefinition);
    if (cached) {
      return cached as GLProgram<Props>;
    }

    const program = new GLProgram(this.gl, definition);
    this.programs.set(definition as GLProgramDefinition, program as GLProgram);
    return program;
  }

  texture(params: Partial<GLTextureParams> = {}) {
    const texture = new GLTexture(this.gl, params);
    this.textures.add(texture);
    return texture;
  }

  framebuffer(texture = this.texture()) {
    return new GLFramebuffer(this.gl, texture);
  }

  // Reusable framebuffer pair for multi-pass ping-pong rendering.
  pingpong(): [GLFramebuffer, GLFramebuffer] {
    this.scratch ??= [this.framebuffer(), this.framebuffer()];
    return this.scratch;
  }

  // Bottom-up RGBA rows, as WebGL stores them. Stalls the GPU pipeline.
  readPixels(texture: GLTexture): Uint8ClampedArray {
    const gl = this.gl;
    const { width, height } = texture;
    const pixels = new Uint8ClampedArray(width * height * 4);

    this.readback ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.readback);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture.handle,
      0,
    );
    gl.readPixels(
      0,
      0,
      width,
      height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer),
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return pixels;
  }

  dispose() {
    for (const program of this.programs.values()) {
      program.dispose();
    }
    this.programs.clear();

    for (const texture of this.textures) {
      texture.dispose();
    }
    this.textures.clear();

    this.scratch?.forEach((framebuffer) => framebuffer.dispose());
    this.scratch = undefined;

    if (this.readback) {
      this.gl.deleteFramebuffer(this.readback);
      this.readback = undefined;
    }
  }
}
