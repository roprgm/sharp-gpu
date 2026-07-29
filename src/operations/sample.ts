import { GLProgramDefinition, GLTexture } from "../gl";
import { Size, SamplePlan } from "../geometry";
import { Vec2, Vec4 } from "../utils/vector";
import { Operation, OperationContext } from "./base";

type SampleUniforms = {
  source: GLTexture;
  scale: Vec2;
  offset: Vec2;
  background: Vec4;
};

const SAMPLE: GLProgramDefinition<SampleUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec2 scale;
    uniform vec2 offset;
    uniform vec4 background;
    varying vec2 uv;

    void main() {
      vec2 suv = uv * scale + offset;
      vec2 inside = step(vec2(0.0), suv) * step(suv, vec2(1.0));
      gl_FragColor = mix(background, texture2D(source, suv), inside.x * inside.y);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    scale: (props) => props.scale,
    offset: (props) => props.offset,
    background: (props) => props.background,
  },
};

// Resizes the target and draws the source through an affine uv mapping.
// All geometry operations (resize, extract, extend, flip, flop) are plans.
export class SampleOperation extends Operation {
  constructor(private readonly plan: (source: Size) => SamplePlan) {
    super();
  }

  run(ctx: OperationContext) {
    const { size, scale, offset, background } = this.plan({
      width: ctx.source.width,
      height: ctx.source.height,
    });

    ctx.target.texture.resize(size.width, size.height);
    ctx.target.use(() => {
      ctx.renderer.program(SAMPLE).draw({
        source: ctx.source,
        scale,
        offset,
        background: background ?? [0, 0, 0, 0],
      });
    });
  }
}
