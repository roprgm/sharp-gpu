export type ImageInput =
  | string
  | URL
  | Blob
  | ImageData
  | ImageBitmap
  | HTMLImageElement
  | HTMLCanvasElement
  | OffscreenCanvas;

// WebGL ignores UNPACK_FLIP_Y_WEBGL for ImageBitmap uploads, so orientation and
// alpha are fixed here: textures are bottom-up with straight (non-premultiplied)
// alpha, matching what the shaders expect.
const TEXTURE_ORIENTATION: ImageBitmapOptions = {
  imageOrientation: "flipY",
  premultiplyAlpha: "none",
};

// Normalizes every accepted input to a single internal shape. `createImageBitmap`
// decodes off the main thread and, unlike `img.decode()`, resolves for images
// that are never attached to the document.
export async function decodeImage(input: ImageInput): Promise<ImageBitmap> {
  if (typeof input === "string" || input instanceof URL) {
    const response = await fetch(input);
    if (!response.ok) {
      throw new Error(`Failed to load image: ${response.status} ${input}`);
    }
    return createImageBitmap(await response.blob(), TEXTURE_ORIENTATION);
  }

  return createImageBitmap(input, TEXTURE_ORIENTATION);
}
