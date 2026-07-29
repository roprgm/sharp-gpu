import { GLProgramDefinition, GLTexture } from "../gl";
import { Mat3, SamplePlan, Size } from "../geometry";
import { Vec4 } from "../utils/vector";
import { Operation, OperationContext } from "./base";

type SampleUniforms = {
  source: GLTexture;
  transform: Mat3;
  background: Vec4;
};

const SAMPLE: GLProgramDefinition<SampleUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform mat3 transform;
    uniform vec4 background;
    varying vec2 uv;

    void main() {
      vec2 suv = (transform * vec3(uv, 1.0)).xy;
      vec2 inside = step(vec2(0.0), suv) * step(suv, vec2(1.0));
      gl_FragColor = mix(background, texture2D(source, suv), inside.x * inside.y);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    transform: (props) => props.transform,
    background: (props) => props.background,
  },
};

// Every geometry operation is a plan: a target size plus an affine mapping from
// target uv back to source uv. Resize, extract, extend, flip and rotate differ
// only in the plan they produce.
export class SampleOperation extends Operation {
  constructor(private readonly plan: (source: Size) => SamplePlan) {
    super();
  }

  run(ctx: OperationContext) {
    const { size, transform, background } = this.plan({
      width: ctx.source.width,
      height: ctx.source.height,
    });

    ctx.target.texture.resize(size.width, size.height);
    ctx.target.use(() => {
      ctx.renderer.program(SAMPLE).draw({
        source: ctx.source,
        transform,
        background,
      });
    });
  }
}
