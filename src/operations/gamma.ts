import { GLTexture, GLProgramDefinition } from "../gl";
import { Vec3 } from "../utils/vector";

export type GammaUniforms = {
  source: GLTexture;
  exponent: Vec3;
};

export const GAMMA: GLProgramDefinition<GammaUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec3 exponent;
    varying vec2 uv;

    void main() {
      vec4 color = texture2D(source, uv);
      vec3 rgb = pow(max(color.rgb, vec3(0.0)), exponent);
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), color.a);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    exponent: (props) => props.exponent,
  },
};
