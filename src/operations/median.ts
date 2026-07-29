import { GLProgramDefinition, GLTexture } from "../gl";

export type MedianUniforms = {
  source: GLTexture;
};

// The median of a 3x3 window equals the median of (max of column minimums,
// median of column medians, min of column maximums).
export const MEDIAN: GLProgramDefinition<MedianUniforms> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec2 size;
    varying vec2 uv;

    vec3 lo(vec3 a, vec3 b, vec3 c) { return min(a, min(b, c)); }
    vec3 hi(vec3 a, vec3 b, vec3 c) { return max(a, max(b, c)); }
    vec3 mid(vec3 a, vec3 b, vec3 c) {
      return max(min(a, b), min(max(a, b), c));
    }

    vec3 at(float x, float y) {
      return texture2D(source, uv + vec2(x, y) / size).rgb;
    }

    void main() {
      vec3 a = at(-1.0, -1.0), b = at(-1.0, 0.0), c = at(-1.0, 1.0);
      vec3 d = at(0.0, -1.0), e = at(0.0, 0.0), f = at(0.0, 1.0);
      vec3 g = at(1.0, -1.0), h = at(1.0, 0.0), i = at(1.0, 1.0);

      vec3 result = mid(
        hi(lo(a, b, c), lo(d, e, f), lo(g, h, i)),
        mid(mid(a, b, c), mid(d, e, f), mid(g, h, i)),
        lo(hi(a, b, c), hi(d, e, f), hi(g, h, i))
      );

      gl_FragColor = vec4(result, texture2D(source, uv).a);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    size: (props) => [props.source.width, props.source.height],
  },
};
