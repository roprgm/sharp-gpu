import { GLProgramDefinition, GLRenderer, GLTexture } from "../gl";
import { anchor, Gravity, Mat3, place, Size } from "../geometry";
import { decodeImage, ImageInput } from "../input";
import { Operation, OperationContext } from "./base";

export type BlendMode =
  | "over"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "difference"
  | "exclusion";

const BLEND_MODES: BlendMode[] = [
  "over",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "difference",
  "exclusion",
];

export type CompositeParams = {
  input: ImageInput;
  blend?: BlendMode;
  gravity?: Gravity;
  top?: number;
  left?: number;
};

type CompositeUniforms = {
  source: GLTexture;
  overlay: GLTexture;
  transform: Mat3;
  mode: number;
};

// Separable blending per the PDF model: colors are straight alpha, so each
// term is weighted by its own coverage and divided back out at the end.
const COMPOSITE: GLProgramDefinition<CompositeUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform sampler2D overlay;
    uniform mat3 transform;
    uniform float mode;
    varying vec2 uv;

    vec3 blend(vec3 cb, vec3 cs) {
      if (mode == 1.0) return cb * cs;
      if (mode == 2.0) return cb + cs - cb * cs;
      if (mode == 3.0) {
        vec3 low = 2.0 * cb * cs;
        vec3 high = 1.0 - 2.0 * (1.0 - cb) * (1.0 - cs);
        return mix(low, high, step(vec3(0.5), cb));
      }
      if (mode == 4.0) return min(cb, cs);
      if (mode == 5.0) return max(cb, cs);
      if (mode == 6.0) return abs(cb - cs);
      if (mode == 7.0) return cb + cs - 2.0 * cb * cs;
      return cs;
    }

    void main() {
      vec4 base = texture2D(source, uv);

      vec2 ouv = (transform * vec3(uv, 1.0)).xy;
      vec2 inside = step(vec2(0.0), ouv) * step(ouv, vec2(1.0));
      vec4 top = texture2D(overlay, ouv) * (inside.x * inside.y);

      float alpha = top.a + base.a * (1.0 - top.a);
      if (alpha <= 0.0) {
        gl_FragColor = vec4(0.0);
        return;
      }

      vec3 rgb =
        (1.0 - top.a) * base.a * base.rgb +
        (1.0 - base.a) * top.a * top.rgb +
        top.a * base.a * blend(base.rgb, top.rgb);

      gl_FragColor = vec4(clamp(rgb / alpha, 0.0, 1.0), alpha);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    overlay: (props) => props.overlay,
    transform: (props) => props.transform,
    mode: (props) => props.mode,
  },
};

// Explicit top/left wins; otherwise the overlay is anchored by gravity.
export function placement(base: Size, overlay: Size, params: CompositeParams) {
  const [alignX, alignY] = anchor(params.gravity);
  return {
    left: params.left ?? (base.width - overlay.width) * alignX,
    top: params.top ?? (base.height - overlay.height) * alignY,
    ...overlay,
  };
}

export class CompositeOperation extends Operation {
  private texture?: GLTexture;

  constructor(private readonly params: CompositeParams) {
    super();
  }

  async prepare(renderer: GLRenderer) {
    if (this.texture) {
      return;
    }
    const image = await decodeImage(this.params.input);
    this.texture = renderer.texture({
      width: image.width,
      height: image.height,
      data: image,
    });
  }

  run(ctx: OperationContext) {
    const overlay = this.texture;
    if (!overlay) {
      throw new Error("Composite input was not prepared");
    }

    const base = { width: ctx.source.width, height: ctx.source.height };
    const size = { width: overlay.width, height: overlay.height };
    const transform = place(
      size,
      base,
      { left: 0, top: 0, ...size },
      placement(base, size, this.params),
    );

    ctx.target.use(() => {
      ctx.renderer.program(COMPOSITE).draw({
        source: ctx.source,
        overlay,
        transform,
        mode: BLEND_MODES.indexOf(this.params.blend ?? "over"),
      });
    });
  }
}
