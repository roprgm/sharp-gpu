import { GLRenderer } from "./gl";
import { clampVec3Min, toVec3, toVec4, Vec2, Vec3, Vec4 } from "./utils/vector";
import {
  extendPlan,
  ExtendParams,
  extractPlan,
  flipPlan,
  flopPlan,
  Rect,
  resizePlan,
  ResizeParams,
  rotatePlan,
  SamplePlan,
  Size,
} from "./geometry";
import { decodeImage, ImageInput } from "./input";

import {
  COPY,
  InputOperation,
  Operation,
  ShaderOperation,
} from "./operations/base";
import { BLUR } from "./operations/blur";
import { GAMMA } from "./operations/gamma";
import { LINEAR } from "./operations/linear";
import { LUTInput, LUTOperation } from "./operations/lut";
import { MODULATE, ModulateParams } from "./operations/modulate";
import { SampleOperation } from "./operations/sample";

export type LinearInput = number | Vec3 | Vec4;

type SharpGPUParams = {
  renderer?: GLRenderer;
  operations?: Operation[];
};

export class SharpGPU {
  renderer: GLRenderer;
  operations: Operation[];

  constructor(params: SharpGPUParams = {}) {
    this.renderer = params.renderer ?? new GLRenderer();
    this.operations = params.operations ?? [];
  }

  static async from(input: ImageInput) {
    return new SharpGPU().loadImage(input);
  }

  get canvas() {
    return this.renderer.canvas;
  }

  get size(): Size {
    return {
      width: this.canvas.width,
      height: this.canvas.height,
    };
  }

  clone() {
    return new SharpGPU({
      renderer: this.renderer,
      operations: [...this.operations],
    });
  }

  async loadImage(input: ImageInput) {
    const image = await decodeImage(input);

    const texture = this.renderer.texture({
      width: image.width,
      height: image.height,
      data: image,
    });

    return this.addOperation(new InputOperation(texture));
  }

  addOperation(operation: Operation) {
    this.operations.push(operation);
    return this;
  }

  // Geometry
  resize(params: ResizeParams) {
    return this.sample((src) => resizePlan(src, params));
  }

  extract(rect: Rect) {
    return this.sample((src) => extractPlan(src, rect));
  }

  extend(params: ExtendParams) {
    return this.sample((src) => extendPlan(src, params));
  }

  flip() {
    return this.sample(flipPlan);
  }

  flop() {
    return this.sample(flopPlan);
  }

  rotate(degrees: number, background?: Vec4) {
    return this.sample((src) => rotatePlan(src, degrees, background));
  }

  private sample(plan: (source: Size) => SamplePlan) {
    return this.addOperation(new SampleOperation(plan));
  }

  // Effects
  blur(radius: number) {
    if (radius <= 0) {
      return this;
    }
    const horizontal: Vec2 = [1, 0];
    const vertical: Vec2 = [0, 1];
    this.addOperation(
      new ShaderOperation(BLUR, { radius, direction: horizontal }),
    );
    return this.addOperation(
      new ShaderOperation(BLUR, { radius, direction: vertical }),
    );
  }

  // Color
  modulate(params: ModulateParams) {
    return this.addOperation(
      new ShaderOperation(MODULATE, {
        brightness: params.brightness ?? 1,
        saturation: params.saturation ?? 1,
        hue: params.hue ?? 0,
        lightness: params.lightness ?? 0,
      }),
    );
  }

  linear(multiply: LinearInput, add: LinearInput = 0) {
    return this.addOperation(
      new ShaderOperation(LINEAR, {
        multiply: toVec4(multiply, 1, 1),
        add: toVec4(add, 0, 0),
      }),
    );
  }

  gamma(gamma: LinearInput = 2.2, gammaOut: LinearInput = 1) {
    const a = clampVec3Min(toVec3(gamma, 2.2), 0.0001);
    const b = clampVec3Min(toVec3(gammaOut, 1), 0.0001);
    const exponent: Vec3 = [b[0] / a[0], b[1] / a[1], b[2] / a[2]];
    return this.addOperation(new ShaderOperation(GAMMA, { exponent }));
  }

  negate() {
    return this.linear([-1, -1, -1, 1], [1, 1, 1, 0]);
  }

  grayscale() {
    return this.modulate({ saturation: 0 });
  }

  tint(tint: number | Vec3) {
    return this.linear(toVec4(tint, 1, 1));
  }

  lut(lut: LUTInput) {
    return this.addOperation(new LUTOperation(lut));
  }

  // Output
  private async render() {
    await Promise.all(this.operations.map((op) => op.prepare?.(this.renderer)));

    let [src, dst] = this.renderer.pingpong();

    for (const operation of this.operations) {
      operation.run({
        renderer: this.renderer,
        source: src.texture,
        target: dst,
      });

      [src, dst] = [dst, src];
      dst.texture.resize(src.texture.width, src.texture.height);
    }

    this.renderer.resize(src.texture.width, src.texture.height);
    this.renderer.program(COPY).draw({ source: src.texture });
  }

  async toCanvas(target: HTMLCanvasElement) {
    await this.render();

    const ctx = target.getContext("2d");
    if (!ctx) {
      throw new Error("Failed to get 2D context");
    }

    target.width = this.size.width;
    target.height = this.size.height;
    ctx.drawImage(this.canvas, 0, 0, target.width, target.height);
    return this;
  }

  async toBlob(type?: string, quality?: number): Promise<Blob> {
    await this.render();
    return new Promise((resolve, reject) => {
      this.canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error("Canvas toBlob failed")),
        type,
        quality,
      );
    });
  }

  destroy() {
    this.renderer.dispose();
  }
}
