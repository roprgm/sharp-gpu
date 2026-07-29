import { GLContext, GLTexture } from "./texture";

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

// Every draw is a full-screen quad, so only the fragment shader and its
// uniforms vary between programs.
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

function compileShader(gl: GLContext, type: number, source: string) {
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

function linkProgram(gl: GLContext, fragSrc: string) {
  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);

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

// The shader is the source of truth for how a uniform must be written; a JS
// array alone cannot tell a mat3 from a float[9].
function declaredTypes(gl: GLContext, program: WebGLProgram) {
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  const types = new Map<string, number>();

  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) {
      types.set(info.name.replace("[0]", ""), info.type);
    }
  }

  return types;
}

export class GLProgram<Props extends {} = {}> {
  private readonly position: number;
  private readonly uniforms: GLProgramUniform<Props>[] = [];
  private readonly handle: WebGLProgram;

  constructor(
    readonly gl: GLContext,
    definition: GLProgramDefinition<Props>,
  ) {
    this.handle = linkProgram(gl, definition.frag);
    this.position = gl.getAttribLocation(this.handle, "position");

    const types = declaredTypes(gl, this.handle);

    for (const [name, value] of Object.entries(definition.uniforms ?? {})) {
      const location = gl.getUniformLocation(this.handle, name);
      const type = types.get(name);
      if (!location || type === undefined) {
        throw new Error(`Uniform not found: ${name}`);
      }
      this.uniforms.push({ location, type, value });
    }
  }

  private writeUniform(
    location: WebGLUniformLocation,
    type: number,
    value: Exclude<GLUniformValue, GLTexture>,
  ) {
    const gl = this.gl;

    if (typeof value === "number") {
      return gl.uniform1f(location, value);
    }

    if (typeof value === "boolean") {
      return gl.uniform1i(location, value ? 1 : 0);
    }

    const array =
      value instanceof Float32Array ? value : new Float32Array(value);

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
