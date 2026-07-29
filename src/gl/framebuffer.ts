import { GLContext, GLTexture } from "./texture";

// Renders into a texture. Owns the texture it was given.
export class GLFramebuffer {
  readonly gl: GLContext;
  readonly texture: GLTexture;
  readonly handle: WebGLFramebuffer;

  constructor(gl: GLContext, texture: GLTexture) {
    this.gl = gl;
    this.texture = texture;
    this.handle = gl.createFramebuffer();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture.handle,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  use(fn: () => void) {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.handle);
    this.gl.viewport(0, 0, this.texture.width, this.texture.height);
    fn();
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  dispose() {
    this.gl.deleteFramebuffer(this.handle);
    this.texture.dispose();
  }
}
