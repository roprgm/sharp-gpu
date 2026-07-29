import { GLTexture, GLProgramDefinition } from "../gl";
import { Vec4 } from "../utils/vector";

export type LinearUniforms = {
  source: GLTexture;
  multiply: Vec4;
  add: Vec4;
};

export const LINEAR: GLProgramDefinition<LinearUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec4 multiply;
    uniform vec4 add;
    varying vec2 uv;

    void main() {
      vec4 color = texture2D(source, uv);
      gl_FragColor = clamp(color * multiply + add, 0.0, 1.0);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    multiply: (props) => props.multiply,
    add: (props) => props.add,
  },
};
