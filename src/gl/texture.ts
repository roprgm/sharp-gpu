export type GLContext = WebGLRenderingContext | WebGL2RenderingContext;

// Human-readable names for the WebGL constants this library uses.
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

    const format = map.format[this.params.format];
    const type = map.type[this.params.type];
    const data = this.params.data;

    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      map.filter[this.params.minFilter],
    );
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MAG_FILTER,
      map.filter[this.params.magFilter],
    );
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_S,
      map.wrap[this.params.wrapS],
    );
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_T,
      map.wrap[this.params.wrapT],
    );

    if (data && !ArrayBuffer.isView(data)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, format, format, type, data);
      return;
    }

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
