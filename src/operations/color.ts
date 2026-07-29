import { GLProgramDefinition, GLTexture } from "../gl";
import { Mat3 } from "../geometry";
import { Vec4 } from "../utils/vector";

export type Channel = "red" | "green" | "blue" | "alpha";

export const CHANNEL_MASKS: Record<Channel, Vec4> = {
  red: [1, 0, 0, 0],
  green: [0, 1, 0, 0],
  blue: [0, 0, 1, 0],
  alpha: [0, 0, 0, 1],
};

// BT.709 luma, matching sharp's greyscale conversion.
export const LUMA: Mat3 = [
  0.2126, 0.2126, 0.2126, 0.7152, 0.7152, 0.7152, 0.0722, 0.0722, 0.0722,
];

export const RECOMB: GLProgramDefinition<{ source: GLTexture; matrix: Mat3 }> =
  {
    frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform mat3 matrix;
    varying vec2 uv;

    void main() {
      vec4 color = texture2D(source, uv);
      gl_FragColor = vec4(clamp(matrix * color.rgb, 0.0, 1.0), color.a);
    }
  `,
    uniforms: {
      source: (props) => props.source,
      matrix: (props) => props.matrix,
    },
  };

export const THRESHOLD: GLProgramDefinition<{
  source: GLTexture;
  threshold: number;
  perChannel: boolean;
}> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform float threshold;
    uniform bool perChannel;
    varying vec2 uv;

    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

    void main() {
      vec4 color = texture2D(source, uv);
      vec3 value = perChannel ? color.rgb : vec3(dot(color.rgb, LUMA));
      gl_FragColor = vec4(step(vec3(threshold), value), color.a);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    threshold: (props) => props.threshold,
    perChannel: (props) => props.perChannel,
  },
};

// Isolates one channel as a greyscale image, as sharp's extractChannel does.
export const EXTRACT_CHANNEL: GLProgramDefinition<{
  source: GLTexture;
  mask: Vec4;
}> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec4 mask;
    varying vec2 uv;

    void main() {
      float value = dot(texture2D(source, uv), mask);
      gl_FragColor = vec4(vec3(value), 1.0);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    mask: (props) => props.mask,
  },
};

export const FLATTEN: GLProgramDefinition<{
  source: GLTexture;
  background: Vec4;
}> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    uniform vec4 background;
    varying vec2 uv;

    void main() {
      vec4 color = texture2D(source, uv);
      gl_FragColor = vec4(mix(background.rgb, color.rgb, color.a), 1.0);
    }
  `,
  uniforms: {
    source: (props) => props.source,
    background: (props) => props.background,
  },
};
