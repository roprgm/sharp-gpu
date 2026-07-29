import { GLProgramDefinition, GLTexture } from "../gl";
import { Vec2 } from "../utils/vector";

export type ConvolveParams = {
  width: number;
  height: number;
  kernel: number[];
  scale?: number;
  offset?: number;
};

export type ConvolveUniforms = {
  source: GLTexture;
  kernel: Float32Array;
  shape: Vec2;
  scale: number;
  offset: number;
};

const MAX_SIDE = 7;

// Alpha passes through: kernels that sum to zero (edge detection) would
// otherwise erase the image.
export const CONVOLVE: GLProgramDefinition<ConvolveUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec2 size;
    uniform float kernel[${MAX_SIDE * MAX_SIDE}];
    uniform vec2 shape;
    uniform float scale;
    uniform float offset;
    varying vec2 uv;

    #define MAX_SIDE ${MAX_SIDE}

    void main() {
      vec2 texel = 1.0 / size;
      vec2 center = floor(shape * 0.5);
      vec3 sum = vec3(0.0);

      for (int y = 0; y < MAX_SIDE; y++) {
        if (float(y) >= shape.y) break;
        for (int x = 0; x < MAX_SIDE; x++) {
          if (float(x) >= shape.x) break;
          vec2 delta = (vec2(float(x), float(y)) - center) * texel;
          sum += texture2D(source, uv + delta).rgb * kernel[y * MAX_SIDE + x];
        }
      }

      vec3 rgb = sum / scale + offset;
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), texture2D(source, uv).a);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    size: (props) => [props.source.width, props.source.height],
    kernel: (props) => props.kernel,
    shape: (props) => props.shape,
    scale: (props) => props.scale,
    offset: (props) => props.offset,
  },
};

// Rows are padded to a fixed stride so the shader can index the kernel with a
// loop expression, which GLSL ES requires.
export function padKernel(params: ConvolveParams): Float32Array {
  const { width, height, kernel } = params;

  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error(`Kernel must be at most ${MAX_SIDE}x${MAX_SIDE}`);
  }
  if (kernel.length !== width * height) {
    throw new Error(`Kernel must hold ${width * height} values`);
  }

  const padded = new Float32Array(MAX_SIDE * MAX_SIDE);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      padded[y * MAX_SIDE + x] = kernel[y * width + x];
    }
  }
  return padded;
}

export function kernelScale(params: ConvolveParams): number {
  if (params.scale) {
    return params.scale;
  }
  const sum = params.kernel.reduce((total, value) => total + value, 0);
  return sum === 0 ? 1 : sum;
}
