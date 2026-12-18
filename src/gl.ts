import { assertDimension } from "./utils/dimensions";

// Generic type for WebGL context
export type GLContext = WebGLRenderingContext | WebGL2RenderingContext;

type SizeTarget = "texture" | "framebuffer" | "canvas";
type GLLimits = Record<SizeTarget, { width: number; height: number }>;

const limits = new WeakMap<GLContext, GLLimits>();

function getLimits(gl: GLContext): GLLimits {
  const cached = limits.get(gl);
  if (cached) {
    return cached;
  }

  const texture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const renderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  if (!texture || !renderbuffer || !viewport?.[0] || !viewport[1]) {
    throw new Error("WebGL size limits are unavailable");
  }

  const width = Math.min(texture, viewport[0]);
  const height = Math.min(texture, viewport[1]);
  const result = {
    texture: { width: texture, height: texture },
    framebuffer: { width, height },
    // Only the final drawing buffer needs to fit the renderbuffer limit.
    canvas: {
      width: Math.min(width, renderbuffer),
      height: Math.min(height, renderbuffer),
    },
  };
  limits.set(gl, result);
  return result;
}

export function validateSize(
  gl: GLContext,
  width: number,
  height: number,
  target: SizeTarget,
) {
  assertDimension("width", width);
  assertDimension("height", height);
  const max = getLimits(gl)[target];
  if (width > max.width || height > max.height) {
    throw new RangeError(
      `WebGL ${target} size ${width}x${height} exceeds the ${max.width}x${max.height} limit`,
    );
  }
}

// Map WebGL constants to human-readable values
export const glMap = (gl: GLContext) => ({
  format: {
    rgba: gl.RGBA,
    rgb: gl.RGB,
    alpha: gl.ALPHA,
    luminance: gl.LUMINANCE,
    luminanceAlpha: gl.LUMINANCE_ALPHA,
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
  attributeType: {
    float: gl.FLOAT,
    byte: gl.BYTE,
    short: gl.SHORT,
    unsignedByte: gl.UNSIGNED_BYTE,
    unsignedShort: gl.UNSIGNED_SHORT,
  },
  indexType: {
    uint8: gl.UNSIGNED_BYTE,
    uint16: gl.UNSIGNED_SHORT,
    uint32: gl.UNSIGNED_INT,
  },
  blendFactor: {
    zero: gl.ZERO,
    one: gl.ONE,
    srcColor: gl.SRC_COLOR,
    oneMinusSrcColor: gl.ONE_MINUS_SRC_COLOR,
    dstColor: gl.DST_COLOR,
    oneMinusDstColor: gl.ONE_MINUS_DST_COLOR,
  },
  blendEquation: {
    add: gl.FUNC_ADD,
    subtract: gl.FUNC_SUBTRACT,
    reverseSubtract: gl.FUNC_REVERSE_SUBTRACT,
  },
  primitive: {
    points: gl.POINTS,
    lines: gl.LINES,
    lineStrip: gl.LINE_STRIP,
    lineLoop: gl.LINE_LOOP,
    triangleStrip: gl.TRIANGLE_STRIP,
    triangleFan: gl.TRIANGLE_FAN,
  },
  drawMode: {
    points: gl.POINTS,
    lines: gl.LINES,
    lineStrip: gl.LINE_STRIP,
    lineLoop: gl.LINE_LOOP,
    triangleStrip: gl.TRIANGLE_STRIP,
    triangleFan: gl.TRIANGLE_FAN,
  },
  bufferTarget: {
    array: gl.ARRAY_BUFFER,
    element: gl.ELEMENT_ARRAY_BUFFER,
  },
  bufferUsage: {
    static: gl.STATIC_DRAW,
    dynamic: gl.DYNAMIC_DRAW,
    stream: gl.STREAM_DRAW,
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
  flipY: boolean;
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
    flipY: false,
  };

  constructor(gl: GLContext, params: Partial<GLTextureParams> = {}) {
    const handle = gl.createTexture();
    if (!handle) {
      throw new Error("Failed to create texture");
    }

    this.gl = gl;
    this.handle = handle;
    try {
      this.update(params);
    } catch (error) {
      this.dispose();
      throw error;
    }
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

    const next = { ...this.params, ...params };
    validateSize(gl, next.width, next.height, "texture");
    const minFilter = map.filter[next.minFilter];
    const magFilter = map.filter[next.magFilter];
    const wrapS = map.wrap[next.wrapS];
    const wrapT = map.wrap[next.wrapT];
    const format = map.format[next.format];
    const type = map.type[next.type];
    const data = next.data;

    gl.bindTexture(gl.TEXTURE_2D, this.handle);

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, next.flipY ? 1 : 0);

    if (data && !ArrayBuffer.isView(data)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, format, format, type, data);
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        format,
        next.width,
        next.height,
        0,
        format,
        type,
        data,
      );
    }
    this.params = next;
  }

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) {
      return;
    }
    this.update({ width, height });
  }

  dispose() {
    this.gl.deleteTexture(this.handle);
  }
}

// Buffers
export type GLBufferData = ArrayBufferView | ArrayLike<number> | null;

export type GLBufferParams = {
  target: keyof GLMap["bufferTarget"];
  usage: keyof GLMap["bufferUsage"];
  data: GLBufferData;
};

export class GLBuffer {
  target: keyof GLMap["bufferTarget"];
  usage: keyof GLMap["bufferUsage"];

  readonly gl: GLContext;
  readonly handle: WebGLBuffer;

  constructor(gl: GLContext, params: Partial<GLBufferParams> = {}) {
    this.gl = gl;
    this.handle = gl.createBuffer();
    if (!this.handle) {
      throw new Error("Failed to create buffer");
    }

    this.target = params.target ?? "array";
    this.usage = params.usage ?? "static";

    if (params.data) {
      try {
        this.update(params.data);
      } catch (error) {
        this.dispose();
        throw error;
      }
    }
  }

  private normalizeData(data: GLBufferData): ArrayBufferView | null {
    if (ArrayBuffer.isView(data)) {
      return data;
    }
    if (Array.isArray(data)) {
      return new Float32Array(data);
    }
    return null;
  }

  use(fn: () => void) {
    const targetEnum = glMap(this.gl).bufferTarget[this.target];
    this.gl.bindBuffer(targetEnum, this.handle);
    try {
      fn();
    } finally {
      this.gl.bindBuffer(targetEnum, null);
    }
  }

  update(data: GLBufferData) {
    const targetEnum = glMap(this.gl).bufferTarget[this.target];
    const usageEnum = glMap(this.gl).bufferUsage[this.usage];
    const payload = this.normalizeData(data);
    this.use(() => {
      if (payload) {
        this.gl.bufferData(targetEnum, payload, usageEnum);
      } else {
        this.gl.bufferData(targetEnum, 0, usageEnum);
      }
    });
  }

  dispose() {
    this.gl.deleteBuffer(this.handle);
  }
}

export class GLFramebuffer {
  readonly gl: GLContext;
  readonly texture: GLTexture;
  readonly handle: WebGLFramebuffer;

  constructor(
    gl: GLContext,
    texture: GLTexture,
    private ownsTexture = false,
  ) {
    this.gl = gl;
    this.texture = texture;
    this.handle = gl.createFramebuffer();
    if (!this.handle) {
      throw new Error("Failed to create framebuffer");
    }

    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.texture.handle,
        0,
      );
    } catch (error) {
      gl.deleteFramebuffer(this.handle);
      throw error;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  use(fn: () => void) {
    const { width, height } = this.texture;
    validateSize(this.gl, width, height, "framebuffer");
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.handle);
    try {
      this.gl.viewport(0, 0, width, height);
      fn();
    } finally {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    }
  }

  dispose() {
    this.gl.deleteFramebuffer(this.handle);
    if (this.ownsTexture) {
      this.texture.dispose();
    }
  }
}

// Program
export type GLBlendConfig = {
  enabled?: boolean;
  srcFactor?: keyof GLMap["blendFactor"];
  dstFactor?: keyof GLMap["blendFactor"];
  equation?: keyof GLMap["blendEquation"];
};

export type GLAttribute = {
  buffer: GLBuffer;
  size: number;
  type?: keyof GLMap["attributeType"];
  normalized?: boolean;
  stride?: number;
  offset?: number;
};

export type GLAttributes<Props = {}> = Record<
  string,
  GLAttribute | ((props: Props) => GLAttribute)
>;

export type GLUniformValue =
  | number
  | boolean
  | readonly number[]
  | Float32Array
  | Int32Array
  | GLTexture;

export type GLUniforms<Props = {}> = Record<
  string,
  GLUniformValue | ((props: Props) => GLUniformValue)
>;

export type GLProgramDefinition<Props extends {} = {}> = {
  vert?: string;
  frag?: string;
  primitive?: keyof GLMap["primitive"];
  count?: number;
  offset?: number;
  indexType?: keyof GLMap["indexType"];
  elements?: GLBuffer;
  attributes?: GLAttributes<Props>;
  uniforms?: GLUniforms<Props>;
  blend?: GLBlendConfig;
};

type GLProgramUniform<Props> = {
  name: string;
  location: WebGLUniformLocation;
  value: GLUniformValue | ((props: Props) => GLUniformValue);
};

type GLProgramAttribute<Props> = {
  name: string;
  location: number;
  value: GLAttribute | ((props: Props) => GLAttribute);
};

// The renderer can retain these handles without retaining user callbacks.
const programResources = Symbol("programResources");

class ProgramResources {
  quad?: GLBuffer;
  disposed = false;

  constructor(
    private gl: GLContext,
    private handle: WebGLProgram,
  ) {}

  dispose() {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.quad?.dispose();
    this.gl.deleteProgram(this.handle);
  }
}

export class GLProgram<Props extends {} = {}> {
  readonly gl: GLContext;
  private readonly handle: WebGLProgram;
  readonly [programResources]: ProgramResources;

  private blend: GLBlendConfig = {
    enabled: false,
  };

  private elements?: GLBuffer;
  private primitive: keyof GLMap["primitive"];
  private count: number;
  private offset: number;
  private indexType?: keyof GLMap["indexType"];

  private uniforms: Record<string, GLProgramUniform<Props>> = {};
  private attributes: Record<string, GLProgramAttribute<Props>> = {};

  static readonly DEFAULT_VERT = /* glsl */ `
    precision mediump float;
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  static readonly DEFAULT_FRAG = /* glsl */ `
    precision mediump float;
    varying vec2 uv;
    void main() {
      gl_FragColor = vec4(uv, 0.0, 1.0);
    }
  `;

  static createFSQuadBuffer(gl: GLContext) {
    return new GLBuffer(gl, {
      target: "array",
      usage: "static",
      data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    });
  }

  constructor(gl: GLContext, definition: GLProgramDefinition<Props> = {}) {
    this.gl = gl;

    const vert = definition.vert ?? GLProgram.DEFAULT_VERT;
    const frag = definition.frag ?? GLProgram.DEFAULT_FRAG;

    if (!vert.length || !frag.length) {
      throw new Error("Program requires both vertex and fragment shaders");
    }

    if (definition.blend) {
      this.blend = definition.blend;
    }

    this.elements = definition.elements;
    this.primitive = definition.primitive ?? "triangleStrip";
    this.count = definition.count ?? 4;
    this.offset = definition.offset ?? 0;
    this.indexType = definition.indexType ?? "uint16";

    this.handle = this.buildProgram(gl, vert, frag);
    this[programResources] = new ProgramResources(gl, this.handle);

    try {
      if (definition.uniforms) {
        this.uniforms = this.buildUniforms(gl, definition.uniforms);
      }
      let attributes = definition.attributes;
      if (!attributes) {
        const quad = GLProgram.createFSQuadBuffer(gl);
        this[programResources].quad = quad;
        attributes = { position: { buffer: quad, size: 2 } };
      }
      this.attributes = this.buildAttributes(gl, attributes);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private buildUniforms(gl: GLContext, uniforms: GLUniforms<Props>) {
    const result: Record<string, GLProgramUniform<Props>> = {};
    for (const [name, value] of Object.entries(uniforms)) {
      const location = gl.getUniformLocation(this.handle, name);
      if (!location) {
        throw new Error(`Uniform not found: ${name}`);
      }
      result[name] = { name, location, value };
    }
    return result;
  }

  private buildAttributes(gl: GLContext, attributes: GLAttributes<Props>) {
    const result: Record<string, GLProgramAttribute<Props>> = {};
    for (const [name, value] of Object.entries(attributes)) {
      const location = gl.getAttribLocation(this.handle, name);
      if (location === -1) {
        throw new Error(`Attribute not found: ${name}`);
      }
      result[name] = { name, location, value };
    }
    return result;
  }

  private attachShader(program: WebGLProgram, type: number, source: string) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) {
      throw new Error("Failed to create shader");
    }

    try {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) ?? "";
        throw new Error(`Shader compile failed: ${log}`);
      }
      gl.attachShader(program, shader);
    } finally {
      // An attached shader stays alive until its program is deleted.
      gl.deleteShader(shader);
    }
  }

  private buildProgram(gl: GLContext, vertSrc: string, fragSrc: string) {
    const program = gl.createProgram();
    if (!program) {
      throw new Error("Failed to create program");
    }
    try {
      this.attachShader(program, gl.VERTEX_SHADER, vertSrc);
      this.attachShader(program, gl.FRAGMENT_SHADER, fragSrc);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(program) ?? "";
        throw new Error(`Program link failed: ${log}`);
      }
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    }
  }

  private writeUniformArray(
    gl: GLContext,
    location: WebGLUniformLocation,
    value: Float32Array | Int32Array,
  ): void {
    const length = value.length;

    if (value instanceof Int32Array) {
      const intArray = value;
      switch (length) {
        case 1:
          gl.uniform1iv(location, intArray);
          return;
        case 2:
          gl.uniform2iv(location, intArray);
          return;
        case 3:
          gl.uniform3iv(location, intArray);
          return;
        case 4:
          gl.uniform4iv(location, intArray);
          return;
        default:
          throw new Error("Unsupported integer uniform array length");
      }
    }

    const floatArray =
      value instanceof Float32Array ? value : new Float32Array(value);

    switch (length) {
      case 1:
        gl.uniform1fv(location, floatArray);
        return;
      case 2:
        gl.uniform2fv(location, floatArray);
        return;
      case 3:
        gl.uniform3fv(location, floatArray);
        return;
      case 4:
        gl.uniform4fv(location, floatArray);
        return;
      case 9:
        gl.uniformMatrix3fv(location, false, floatArray);
        return;
      case 16:
        gl.uniformMatrix4fv(location, false, floatArray);
        return;
      default:
        throw new Error("Unsupported float uniform array length");
    }
  }

  private writeUniform(
    gl: GLContext,
    location: WebGLUniformLocation,
    value: GLUniformValue,
    textureUnit?: number,
  ) {
    if (textureUnit !== undefined) {
      gl.uniform1i(location, textureUnit);
      return;
    }

    if (typeof value === "number") {
      gl.uniform1f(location, value);
      return;
    }

    if (typeof value === "boolean") {
      gl.uniform1i(location, value ? 1 : 0);
      return;
    }

    if (Array.isArray(value)) {
      this.writeUniformArray(gl, location, new Float32Array(value));
      return;
    }

    if (value instanceof Float32Array || value instanceof Int32Array) {
      this.writeUniformArray(gl, location, value);
      return;
    }

    throw new Error("Unsupported uniform value");
  }

  private applyUniforms(props: Props) {
    const gl = this.gl;

    let textureUnit = 0;
    for (const uniform of Object.values(this.uniforms)) {
      const value =
        typeof uniform.value === "function"
          ? uniform.value(props)
          : uniform.value;

      if (value instanceof GLTexture) {
        value.bind(textureUnit);
        gl.uniform1i(uniform.location, textureUnit);
        textureUnit += 1;
        continue;
      }

      // Write uniform value to shader
      this.writeUniform(gl, uniform.location, value);
    }
  }

  private writeAttribute(
    gl: GLContext,
    location: number,
    attribute: GLAttribute,
  ) {
    if (attribute.buffer.target !== "array") {
      throw new Error("Attribute buffers must use the 'array' target");
    }

    const type = glMap(gl).attributeType[attribute.type ?? "float"] ?? gl.FLOAT;
    const normalized = attribute.normalized ?? false;
    const stride = attribute.stride ?? 0;
    const offset = attribute.offset ?? 0;

    attribute.buffer.use(() => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        attribute.size,
        type,
        normalized,
        stride,
        offset,
      );
    });
  }

  private applyAttributes(props: Props) {
    const gl = this.gl;
    for (const attribute of Object.values(this.attributes)) {
      const value =
        typeof attribute.value === "function"
          ? attribute.value(props)
          : attribute.value;

      // Other draws on this context can replace the vertex array's bindings.
      this.writeAttribute(gl, attribute.location, value);
    }
  }

  private applyBlend() {
    if (this.blend?.enabled) {
      this.gl.enable(this.gl.BLEND);
      this.gl.blendFunc(
        glMap(this.gl).blendFactor[this.blend.srcFactor ?? "one"],
        glMap(this.gl).blendFactor[this.blend.dstFactor ?? "zero"],
      );
      this.gl.blendEquation(
        glMap(this.gl).blendEquation[this.blend.equation ?? "add"],
      );
    } else {
      this.gl.disable(this.gl.BLEND);
    }
  }

  private drawElements(elements: GLBuffer) {
    if (elements.target !== "element") {
      throw new Error("Indexed draws require an element buffer");
    }

    const mode = glMap(this.gl).primitive[this.primitive];
    const type = glMap(this.gl).indexType[this.indexType ?? "uint16"];

    elements.use(() => {
      this.gl.drawElements(mode, this.count ?? 4, type, this.offset ?? 0);
    });
  }

  private drawArrays() {
    const mode = glMap(this.gl).primitive[this.primitive];
    this.gl.drawArrays(mode, this.offset ?? 0, this.count ?? 4);
  }

  use(fn: () => void) {
    const gl = this.gl;
    const previous = gl.getParameter(gl.CURRENT_PROGRAM);
    if (previous === this.handle) {
      fn();
      return;
    }

    gl.useProgram(this.handle);
    try {
      fn();
    } finally {
      gl.useProgram(previous);
    }
  }

  draw(props: Props = {} as Props) {
    this.use(() => {
      this.applyBlend();
      this.applyUniforms(props);
      this.applyAttributes(props);

      if (this.elements) {
        this.drawElements(this.elements);
      } else {
        this.drawArrays();
      }
    });
  }

  dispose() {
    this[programResources].dispose();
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
  programs = new WeakMap<GLProgramDefinition, GLProgram>();
  private ownedPrograms = new Set<ProgramResources>();
  private collectedPrograms =
    typeof FinalizationRegistry === "undefined"
      ? undefined
      : new FinalizationRegistry<ProgramResources>((resources) => {
          this.ownedPrograms.delete(resources);
          resources.dispose();
        });
  private targets: GLFramebuffer[] = [];
  private activeTargets = 0;

  constructor(params: GLRendererParams = {}) {
    const canvas = params.canvas ?? document.createElement("canvas");
    const context =
      params.context ??
      canvas.getContext("webgl2", {
        antialias: true,
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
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
    const { gl, canvas } = this;
    validateSize(gl, width, height, "canvas");
    const previousWidth = canvas.width;
    const previousHeight = canvas.height;
    if (previousWidth !== width) {
      canvas.width = width;
    }
    if (previousHeight !== height) {
      canvas.height = height;
    }

    const { drawingBufferWidth, drawingBufferHeight } = gl;
    if (drawingBufferWidth !== width || drawingBufferHeight !== height) {
      canvas.width = previousWidth;
      canvas.height = previousHeight;
      if (
        previousWidth > 0 &&
        previousHeight > 0 &&
        gl.drawingBufferWidth === previousWidth &&
        gl.drawingBufferHeight === previousHeight
      ) {
        gl.viewport(0, 0, previousWidth, previousHeight);
      }
      throw new RangeError(
        `Requested ${width}x${height}, but WebGL allocated ${drawingBufferWidth}x${drawingBufferHeight}. Try a smaller output.`,
      );
    }
    gl.viewport(0, 0, width, height);
  }

  clear(color = [0, 0, 0, 1]) {
    const [r, g, b, a] = color;
    this.gl.clearColor(r, g, b, a);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  program<Props extends {} = {}>(definition: GLProgramDefinition<Props>) {
    const cached = this.programs.get(definition as GLProgramDefinition);
    if (cached && !cached[programResources].disposed) {
      return cached;
    }
    const program = new GLProgram(this.gl, definition);
    this.programs.set(definition as GLProgramDefinition, program as GLProgram);
    const resources = program[programResources];
    this.ownedPrograms.add(resources);
    this.collectedPrograms?.register(program, resources, resources);
    return program as GLProgram<Props>;
  }

  texture(params: Partial<GLTextureParams> = {}) {
    return new GLTexture(this.gl, params);
  }

  private renderTargetSize() {
    const width = Math.max(1, this.canvas.width);
    const height = Math.max(1, this.canvas.height);
    validateSize(this.gl, width, height, "framebuffer");
    return { width, height };
  }

  framebuffer(texture?: GLTexture): GLFramebuffer {
    if (texture) {
      validateSize(this.gl, texture.width, texture.height, "framebuffer");
      return new GLFramebuffer(this.gl, texture);
    }
    const attachment = this.texture(this.renderTargetSize());
    try {
      return new GLFramebuffer(this.gl, attachment, true);
    } catch (error) {
      attachment.dispose();
      throw error;
    }
  }

  private clearTarget() {
    const gl = this.gl;
    if ("clearBufferfv" in gl) {
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      return;
    }
    const [r, g, b, a] = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    try {
      this.clear([0, 0, 0, 0]);
    } finally {
      gl.clearColor(r, g, b, a);
    }
  }

  private clearTargets(src: GLFramebuffer, dst: GLFramebuffer) {
    const gl = this.gl;
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    const discard =
      "RASTERIZER_DISCARD" in gl && gl.isEnabled(gl.RASTERIZER_DISCARD);
    const mask: [boolean, boolean, boolean, boolean] | null = gl.getParameter(
      gl.COLOR_WRITEMASK,
    );
    const masked = mask && mask.includes(false);
    const clear = () => this.clearTarget();

    // Filters can sample outside the caller's clip or read masked channels.
    try {
      if (scissor) {
        gl.disable(gl.SCISSOR_TEST);
      }
      if (discard) {
        gl.disable(gl.RASTERIZER_DISCARD);
      }
      if (masked) {
        gl.colorMask(true, true, true, true);
      }
      src.use(clear);
      dst.use(clear);
    } finally {
      if (masked) {
        gl.colorMask(...mask);
      }
      if (discard) {
        gl.enable(gl.RASTERIZER_DISCARD);
      }
      if (scissor) {
        gl.enable(gl.SCISSOR_TEST);
      }
    }
  }

  private renderTarget(index: number) {
    const target = this.targets[index];
    if (!target) {
      const created = this.framebuffer();
      this.targets.push(created);
      return created;
    }

    const { width, height } = this.renderTargetSize();
    target.texture.resize(width, height);
    return target;
  }

  useRenderTargets(draw: (src: GLFramebuffer, dst: GLFramebuffer) => void) {
    // A custom operation can render a clone before the outer draw finishes.
    const reuse = this.activeTargets < this.targets.length;
    const src = this.renderTarget(this.activeTargets);
    const dst = this.renderTarget(this.activeTargets + 1);
    if (reuse) {
      this.clearTargets(src, dst);
    }
    this.activeTargets += 2;
    try {
      draw(src, dst);
    } finally {
      this.activeTargets -= 2;
    }
  }

  buffer(params: Partial<GLBufferParams> = {}) {
    return new GLBuffer(this.gl, params);
  }

  dispose() {
    for (const target of this.targets) {
      target.dispose();
    }
    this.targets = [];
    for (const resources of this.ownedPrograms) {
      this.collectedPrograms?.unregister(resources);
      resources.dispose();
    }
    this.ownedPrograms.clear();
    this.programs = new WeakMap();
  }
}
