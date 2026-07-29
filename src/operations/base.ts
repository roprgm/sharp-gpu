import {
  GLRenderer,
  GLProgramDefinition,
  GLTexture,
  GLFramebuffer,
} from "../gl";

export type OperationContext = {
  renderer: GLRenderer;
  source: GLTexture;
  target: GLFramebuffer;
};

export abstract class Operation {
  // Async work (decoding, uploads) happens here so run() can stay synchronous.
  prepare?(renderer: GLRenderer): Promise<void>;
  abstract run(ctx: OperationContext): void;
}

// Draws a full-screen program into the target. The previous pipeline texture
// is bound as `source` unless the params provide their own.
export class ShaderOperation<Params extends {}> extends Operation {
  constructor(
    readonly definition: GLProgramDefinition<Params & { source: GLTexture }>,
    readonly params: Params,
  ) {
    super();
  }

  run(ctx: OperationContext) {
    const program = ctx.renderer.program(this.definition);
    ctx.target.use(() => {
      program.draw({ source: ctx.source, ...this.params });
    });
  }
}

// Seeds the pipeline: sizes the target to the input texture and copies it.
export class InputOperation extends Operation {
  constructor(private readonly texture: GLTexture) {
    super();
  }

  run(ctx: OperationContext) {
    ctx.target.texture.resize(this.texture.width, this.texture.height);
    ctx.target.use(() => {
      ctx.renderer.program(COPY).draw({ source: this.texture });
    });
  }
}

export const COPY: GLProgramDefinition<{ source: GLTexture }> = {
  frag: /* glsl */ `
    precision mediump float;
    uniform sampler2D source;
    varying vec2 uv;

    void main() {
      gl_FragColor = texture2D(source, uv);
    }
  `,
  uniforms: {
    source: (props) => props.source,
  },
};
