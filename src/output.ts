import { Size } from "./geometry";

// WebGL reads rows bottom-up; ImageData expects them top-down.
export function flipRows(pixels: Uint8ClampedArray, size: Size) {
  const stride = size.width * 4;
  const flipped = new Uint8ClampedArray(pixels.length);

  for (let row = 0; row < size.height; row++) {
    const from = row * stride;
    flipped.set(
      pixels.subarray(from, from + stride),
      (size.height - 1 - row) * stride,
    );
  }

  return flipped;
}

export function toImageData(pixels: Uint8ClampedArray, size: Size) {
  return new ImageData(flipRows(pixels, size), size.width, size.height);
}
