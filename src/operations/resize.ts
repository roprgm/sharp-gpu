import { GLTexture, validateSize } from "../gl";
import { COPY } from "../programs";
import { assertDimension } from "../utils/dimensions";
import { OperationContext, ProgramOperation } from "./base";

export type Size = {
  width: number;
  height: number;
};

export type ResizeParams = {
  width?: number;
  height?: number;
};

export function computeSize(srcSize: Size, params: ResizeParams) {
  if (!params || typeof params !== "object") {
    throw new TypeError("Resize options must be an object");
  }

  const { width, height } = params;
  assertDimension("width", srcSize.width);
  assertDimension("height", srcSize.height);
  if (width !== undefined) {
    assertDimension("width", width);
  }
  if (height !== undefined) {
    assertDimension("height", height);
  }

  if (width !== undefined && height === undefined) {
    const scaled = Math.max(
      1,
      Math.round((width * srcSize.height) / srcSize.width),
    );
    assertDimension("height", scaled);
    return { width, height: scaled };
  }

  if (height !== undefined && width === undefined) {
    const scaled = Math.max(
      1,
      Math.round((height * srcSize.width) / srcSize.height),
    );
    assertDimension("width", scaled);
    return { width: scaled, height };
  }

  return { width: width ?? srcSize.width, height: height ?? srcSize.height };
}

export class ResizeOperation extends ProgramOperation<{
  source: GLTexture;
}> {
  params: ResizeParams;

  constructor(params: ResizeParams) {
    super(COPY);
    this.params = params;
  }

  getProps(ctx: OperationContext) {
    if (!ctx.source) {
      throw new Error("Source texture is required");
    }

    return { source: ctx.source };
  }

  run(ctx: OperationContext) {
    const { source } = this.getProps(ctx);
    const { width, height } = computeSize(source, this.params);
    validateSize(ctx.renderer.gl, width, height, "framebuffer");
    ctx.target.texture.resize(width, height);
    super.run(ctx);
  }
}
