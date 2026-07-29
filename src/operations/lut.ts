import { GLTexture, GLProgramDefinition } from "../gl";
import { Operation, OperationContext } from "./base";

export type LUTInput = number[] | ((x: number) => number);

type LUTUniforms = {
  source: GLTexture;
  lut: GLTexture;
};

// Remaps luminance through a 256-entry curve, preserving chroma ratios.
const LUT: GLProgramDefinition<LUTUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform sampler2D lut;
    varying vec2 uv;

    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

    void main() {
      vec4 color = texture2D(source, uv);
      float lum = dot(color.rgb, LUMA);
      float newLum = texture2D(lut, vec2(lum, 0.0)).r;
      float scale = lum > 1e-5 ? newLum / lum : 0.0;
      vec3 result = color.rgb * scale;
      gl_FragColor = vec4(clamp(result, 0.0, 1.0), color.a);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    lut: (props) => props.lut,
  },
};

function createLerp(src: number[]) {
  const n = src.length;
  return (t: number) => {
    if (t <= 0) return src[0];
    if (t >= 1) return src[n - 1];
    const pos = t * (n - 1);
    const idx = Math.floor(pos);
    const a = src[idx];
    const b = src[Math.min(idx + 1, n - 1)];
    return a + (b - a) * (pos - idx);
  };
}

export function sampleCurve(lut: LUTInput): Uint8ClampedArray {
  const curve = typeof lut === "function" ? lut : createLerp(lut);
  const data = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    data[i] = curve(i / 255) * 255;
  }
  return data;
}

export class LUTOperation extends Operation {
  private readonly data: Uint8ClampedArray;
  private texture?: GLTexture;

  constructor(lut: LUTInput) {
    super();
    this.data = sampleCurve(lut);
  }

  run(ctx: OperationContext) {
    this.texture ??= ctx.renderer.texture({
      width: 256,
      height: 1,
      format: "luminance",
      data: this.data,
    });

    const lut = this.texture;
    ctx.target.use(() => {
      ctx.renderer.program(LUT).draw({ source: ctx.source, lut });
    });
  }
}
