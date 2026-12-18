# sharp-gpu

A GPU-accelerated image processing library for the web, powered by WebGL and REGL. Perform real-time image transformations with blur, color adjustments, LUTs, and more.

> ⚠️ **Beta software**: SharpGPU is actively under development and not yet ready for production workloads.

## Features

- 🚀 GPU-accelerated image processing using WebGL
- 🎨 Color adjustments (brightness, saturation, hue, lightness, tint)
- 🌫️ Gaussian blur with variable radius
- 🎭 LUT (Look-Up Table) support for custom color grading
- ⛓️ Chainable API for complex image pipelines
- 📦 Built with TypeScript for full type safety

## Roadmap

### Core Pipeline & I/O

- [ ] Multi-source inputs (`Buffer`, `ReadableStream`, filesystem paths)
- [x] Load from image URL/path via `SharpGPU.from`
- [ ] Metadata inspection (`metadata()`)
- [ ] File/`Buffer` outputs (`toFile`, `toBuffer`)
- [x] Canvas output (`toCanvas`)
- [x] Browser blob export (`toBlob`)

### Geometry & Resizing

- [x] Basic resize by width/height with aspect preservation
- [ ] Resize fit/cover/fill strategies (e.g. `fit: cover`, `background`)
- [ ] Crop/extract, extend/pad, trim
- [ ] Rotate, flip, flop
- [ ] Affine/projective transforms

### Color & Tone

- [x] Modulate brightness, saturation, hue, lightness
- [x] Tint
- [x] Grayscale
- [x] LUT-based grading (`lut()`)
- [x] Linear, gamma, negate
- [ ] Histogram-based normalize
- [ ] Thresholding
- [ ] Channel operations (remove/ensure alpha, join/extract channel)

### Effects & Convolution

- [x] Gaussian blur (single-pass separable)
- [ ] Median blur
- [ ] Sharpen
- [ ] Custom convolution kernels
- [ ] Composite/overlay operations

### Pipeline Composition

- [x] Chainable operation builder
- [ ] Stream-based piping (`pipeline()`, `clone()` semantics for concurrency)
- [ ] Queued/concurrent job control (`queue()`, `limitInputPixels`)

## Installation

```bash
bun add sharp-gpu
```

## Usage

```typescript
import { SharpGPU } from "sharp-gpu";

// Load an image and apply transformations
const canvas = document.getElementById("output") as HTMLCanvasElement;

const image = await SharpGPU.from("/path/to/image.png");

await image
  .blur(10)
  .modulate({
    brightness: 1.2,
    saturation: 1.5,
    hue: 30,
  })
  .toCanvas(canvas);

// Or export as a blob
const blob = await image.blur(5).grayscale().toBlob("image/png");

image.destroy();
```

By default, `toBlob("image/jpeg")` now blends translucent pixels over black, so they may look darker than before. Opaque images are unchanged. Use PNG or WebP (where supported) to keep transparency.

### Resource lifetime

Call `destroy()` on each pipeline, including temporary clones, when you finish
using it. Clones share their renderer and existing operations. Destroying one
branch leaves the others usable. The last user releases each shared resource.
Repeated calls to `destroy()` are safe.

The pipeline owns images loaded with `from()` or `loadImage()` and LUTs added
with `lut()`. If you supply a renderer, operations, or a texture for `copy()`,
you retain ownership. Dispose of a supplied renderer after all its pipelines
finish to release its cached programs and render targets.

In custom operations, reuse the same definition object to avoid recompiling
the program on every draw. The renderer uses a weak map keyed by definition.
You can keep using a program after dropping its definition. Disposing the
renderer releases all remaining programs and their default quads.

### Available Operations

```typescript
// Blur with radius
.blur(radius: number)

// Color modulation
.modulate({
  brightness?: number,  // 0-2 (default: 1)
  saturation?: number,  // 0-2 (default: 1)
  hue?: number,         // 0-360 degrees (default: 0)
  lightness?: number,   // -1 to 1 (default: 0)
  tint?: [r, g, b]     // 0-1 normalized RGB (default: [1, 1, 1])
})

// Linear adjustment (scale + offset per channel, optional alpha)
.linear(multiply: number | [r, g, b] | [r, g, b, a], add?: number | [r, g, b] | [r, g, b, a])

// Gamma correction (default gamma=2.2, gammaOut=1.0)
.gamma(gamma?: number | [r, g, b], gammaOut?: number | [r, g, b])

// Channel inversion
.negate()

// Grayscale (shorthand for saturation: 0)
.grayscale()

// Tint (helper around linear scaling)
.tint([r, g, b])

// Look-Up Table (custom color grading)
.lut((x: number) => number) // Function mapping
.lut([...values])           // Array of values

// Resize by width, height, or both
.resize({ width?: number, height?: number })
```

### Resize dimensions

Pass one dimension to preserve the aspect ratio. The other dimension rounds to the nearest pixel, with a minimum of one. For example, resizing a 2 × 1 image with `.resize({ width: 1 })` produces 1 × 1. Pass both dimensions for an exact size, or `{}` to keep the current size.

Only `undefined` counts as omitted. Explicit dimensions must be positive integers. Zero, `null`, fractions and nonfinite numbers now cause `toCanvas` and `toBlob` to reject with a `RangeError`.

Output size depends on the device's WebGL limits and available memory. If the browser allocates a smaller drawing buffer, the export rejects instead of returning cropped pixels. This can clear the internal canvas. Try a smaller size on a fresh clone of the original image.

## Development

```bash
# Install dependencies
bun install

# Build the library
bun run build

# Watch mode for development
bun run dev

# Type checking
bun run typecheck

# Run the WebGL export tests (install Chromium once)
bunx playwright install chromium --only-shell
bun test

# Run example
cd example && bun install && bun run dev
```

## Example

Check out the [`example/`](./example) folder for a working interactive demo with Tweakpane controls.

## License

MIT
