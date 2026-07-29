export type GLContext = WebGLRenderingContext | WebGL2RenderingContext;

// Map WebGL constants to human-readable values
export const glMap = (gl: GLContext) => ({
  format: {
    rgba: gl.RGBA,
    rgb: gl.RGB,
    alpha: gl.ALPHA,
    luminance: gl.LUMINANCE,
  },
  type: {
    uint8: gl.UNSIGNED_BYTE,
    float: gl.FLOAT,
  },
  wrap: {
    clamp: gl.CLAMP_TO_EDGE,
    repeat: gl.REPEAT,
    mirror: gl.MIRRORED_REPEAT,
  },
  filter: {
    nearest: gl.NEAREST,
    linear: gl.LINEAR,
  },
});

export type GLMap = ReturnType<typeof glMap>;

// Texture
export type GLTextureSource = TexImageSource | ArrayBufferView | null;

export type GLTextureParams = {
  width: number;
  height: number;
  data: GLTextureSource;
  format: keyof GLMap["format"];
  type: keyof GLMap["type"];
  wrapS: keyof GLMap["wrap"];
  wrapT: keyof GLMap["wrap"];
  minFilter: keyof GLMap["filter"];
  magFilter: keyof GLMap["filter"];
};

export class GLTexture {
  readonly gl: GLContext;
  readonly handle: WebGLTexture;

  params: GLTextureParams = {
    width: 1,
    height: 1,
    data: null,
    format: "rgba",
    type: "uint8",
    wrapS: "clamp",
    wrapT: "clamp",
    minFilter: "linear",
    magFilter: "linear",
  };

  constructor(gl: GLContext, params: Partial<GLTextureParams> = {}) {
    const handle = gl.createTexture();
    if (!handle) {
      throw new Error("Failed to create texture");
    }

    this.gl = gl;
    this.handle = handle;
    this.update(params);
  }

  get width() {
    return this.params.width;
  }

  get height() {
    return this.params.height;
  }

  bind(unit = 0) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.handle);
  }

  update(params: Partial<GLTextureParams> = {}) {
    const gl = this.gl;
    const map = glMap(gl);

    this.params = { ...this.params, ...params };

    const minFilter = map.filter[this.params.minFilter];
    const magFilter = map.filter[this.params.magFilter];
    const wrapS = map.wrap[this.params.wrapS];
    const wrapT = map.wrap[this.params.wrapT];
    const format = map.format[this.params.format];
    const type = map.type[this.params.type];
    const data = this.params.data;

    gl.bindTexture(gl.TEXTURE_2D, this.handle);

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);

    if (data && !ArrayBuffer.isView(data)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, format, format, type, data);
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        format,
        this.width,
        this.height,
        0,
        format,
        type,
        data,
      );
    }
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) {
      throw new Error("Texture width and height must be positive");
    }
    if (width === this.width && height === this.height) {
      return;
    }
    this.update({ width, height, data: null });
  }

  dispose() {
    this.gl.deleteTexture(this.handle);
  }
}

// Framebuffer
export class GLFramebuffer {
  readonly gl: GLContext;
  readonly texture: GLTexture;
  readonly handle: WebGLFramebuffer;

  constructor(gl: GLContext, texture: GLTexture) {
    this.gl = gl;
    this.texture = texture;
    this.handle = gl.createFramebuffer();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.texture.handle,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  use(fn: () => void) {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.handle);
    this.gl.viewport(0, 0, this.texture.width, this.texture.height);
    fn();
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  dispose() {
    this.gl.deleteFramebuffer(this.handle);
    this.texture.dispose();
  }
}

// Program: every draw is a full-screen quad; only the fragment shader
// and its uniforms vary per program.
export type GLUniformValue =
  | number
  | boolean
  | readonly number[]
  | Float32Array
  | GLTexture;

export type GLUniforms<Props = {}> = Record<
  string,
  GLUniformValue | ((props: Props) => GLUniformValue)
>;

export type GLProgramDefinition<Props extends {} = {}> = {
  frag: string;
  uniforms?: GLUniforms<Props>;
};

type GLProgramUniform<Props> = {
  location: WebGLUniformLocation;
  type: number;
  value: GLUniformValue | ((props: Props) => GLUniformValue);
};

const VERT = /* glsl */ `
  precision mediump float;
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const quadBuffers = new WeakMap<GLContext, WebGLBuffer>();

function quadBuffer(gl: GLContext) {
  let buffer = quadBuffers.get(gl);
  if (!buffer) {
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    quadBuffers.set(gl, buffer);
  }
  return buffer;
}

export class GLProgram<Props extends {} = {}> {
  readonly gl: GLContext;
  private readonly handle: WebGLProgram;
  private readonly position: number;
  private readonly uniforms: GLProgramUniform<Props>[] = [];

  constructor(gl: GLContext, definition: GLProgramDefinition<Props>) {
    this.gl = gl;
    this.handle = this.buildProgram(gl, VERT, definition.frag);
    this.position = gl.getAttribLocation(this.handle, "position");

    const declared = this.declaredTypes();

    for (const [name, value] of Object.entries(definition.uniforms ?? {})) {
      const location = gl.getUniformLocation(this.handle, name);
      const type = declared.get(name);
      if (!location || type === undefined) {
        throw new Error(`Uniform not found: ${name}`);
      }
      this.uniforms.push({ location, type, value });
    }
  }

  // The shader is the source of truth for how each uniform must be written;
  // a JS array alone cannot tell a mat3 from a float[9].
  private declaredTypes() {
    const gl = this.gl;
    const count = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS);
    const types = new Map<string, number>();

    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(this.handle, i);
      if (info) {
        types.set(info.name.replace("[0]", ""), info.type);
      }
    }

    return types;
  }

  private compileShader(gl: GLContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) {
      throw new Error("Failed to create shader");
    }

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? "";
      gl.deleteShader(shader);
      throw new Error(`Shader compile failed: ${log}`);
    }

    return shader;
  }

  private buildProgram(gl: GLContext, vertSrc: string, fragSrc: string) {
    const vert = this.compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const frag = this.compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);

    const program = gl.createProgram();
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? "";
      gl.deleteProgram(program);
      throw new Error(`Program link failed: ${log}`);
    }

    return program;
  }

  private writeUniform(
    location: WebGLUniformLocation,
    type: number,
    value: GLUniformValue,
  ) {
    const gl = this.gl;

    if (typeof value === "number") {
      gl.uniform1f(location, value);
      return;
    }

    if (typeof value === "boolean") {
      gl.uniform1i(location, value ? 1 : 0);
      return;
    }

    const array =
      value instanceof Float32Array
        ? value
        : new Float32Array(value as readonly number[]);

    switch (type) {
      case gl.FLOAT:
        return gl.uniform1fv(location, array);
      case gl.FLOAT_VEC2:
        return gl.uniform2fv(location, array);
      case gl.FLOAT_VEC3:
        return gl.uniform3fv(location, array);
      case gl.FLOAT_VEC4:
        return gl.uniform4fv(location, array);
      case gl.FLOAT_MAT3:
        return gl.uniformMatrix3fv(location, false, array);
      case gl.FLOAT_MAT4:
        return gl.uniformMatrix4fv(location, false, array);
      default:
        throw new Error(`Unsupported uniform type: ${type}`);
    }
  }

  private applyUniforms(props: Props) {
    let textureUnit = 0;
    for (const uniform of this.uniforms) {
      const value =
        typeof uniform.value === "function"
          ? uniform.value(props)
          : uniform.value;

      if (value instanceof GLTexture) {
        value.bind(textureUnit);
        this.gl.uniform1i(uniform.location, textureUnit);
        textureUnit += 1;
        continue;
      }

      this.writeUniform(uniform.location, uniform.type, value);
    }
  }

  draw(props: Props = {} as Props) {
    const gl = this.gl;
    gl.useProgram(this.handle);
    this.applyUniforms(props);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer(gl));
    gl.enableVertexAttribArray(this.position);
    gl.vertexAttribPointer(this.position, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() {
    this.gl.deleteProgram(this.handle);
  }
}

// Renderer
export type GLRendererParams = {
  context?: GLContext;
  canvas?: HTMLCanvasElement;
  attributes?: WebGLContextAttributes;
};

export class GLRenderer {
  gl: GLContext;
  private programs = new Map<GLProgramDefinition, GLProgram>();
  private scratch?: [GLFramebuffer, GLFramebuffer];
  private readback?: WebGLFramebuffer;

  constructor(params: GLRendererParams = {}) {
    const canvas = params.canvas ?? document.createElement("canvas");
    const context =
      params.context ??
      canvas.getContext("webgl2", {
        alpha: true,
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
    return new GLTexture(this.gl, params);
  }

  framebuffer(texture?: GLTexture): GLFramebuffer {
    return new GLFramebuffer(
      this.gl,
      texture ??
        this.texture({
          width: this.canvas.width,
          height: this.canvas.height,
        }),
    );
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
    this.scratch?.forEach((framebuffer) => framebuffer.dispose());
    this.scratch = undefined;

    if (this.readback) {
      this.gl.deleteFramebuffer(this.readback);
      this.readback = undefined;
    }
  }
}
