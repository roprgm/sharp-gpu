import { GLProgramDefinition, GLTexture } from "../gl";

import { Vec2 } from "../utils/vector";

export type BlurUniforms = {
  source: GLTexture;
  radius: number;
  direction: Vec2;
};

// Separable gaussian blur: apply once per axis via `direction`.
export const BLUR: GLProgramDefinition<BlurUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D source;
    uniform vec2 size;
    uniform vec2 direction;
    uniform float radius;

    #define MAX_RADIUS 32

    void main() {
      vec2 texel = direction / size;
      vec4 color = vec4(0.0);
      float total = 0.0;

      float r = min(radius, float(MAX_RADIUS));
      int radiusInt = int(r);

      for (int i = -MAX_RADIUS; i <= MAX_RADIUS; i++) {
        if (i < -radiusInt || i > radiusInt) continue;
        float fi = float(i);
        float w = exp(-0.5 * (fi * fi) / (r * r + 0.0001));
        color += texture2D(source, uv + texel * fi) * w;
        total += w;
      }

      gl_FragColor = color / total;
    }
  `,
  uniforms: {
    source: (props) => props.source,
    size: (props) => [props.source.width, props.source.height],
    direction: (props) => props.direction,
    radius: (props) => props.radius,
  },
};
