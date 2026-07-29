# sharp-gpu

[sharp](https://www.npmjs.com/package/sharp)-style image processing for the browser, running on the GPU through WebGL.

Same chainable pipeline you would write in Node, executed as fragment shaders: every operation is one full-screen pass, and nothing touches the CPU until you ask for the result.

> ⚠️ **Beta**: the API is still moving. Pin an exact version.

```bash
bun add sharp-gpu
```

## Usage

```typescript
import { SharpGPU } from "sharp-gpu";

const image = await SharpGPU.from("/photo.jpg");

await image
  .resize({ width: 800, height: 600, fit: "cover" })
  .modulate({ brightness: 1.1, saturation: 1.3 })
  .sharpen()
  .toCanvas(document.querySelector("canvas"));
```

Operations are queued, not executed. The pipeline runs once, on the GPU, when
you call an output method — so `clone()` is cheap and re-rendering with new
parameters costs a single pass per operation.

```typescript
const base = await SharpGPU.from(file); // a Blob from an <input type="file">

const thumbnail = await base.clone().resize({ width: 200 }).toBlob("image/webp");
const preview = await base.clone().blur(8).toImageData();
```

## Differences from sharp

|            | sharp                        | sharp-gpu                      |
| ---------- | ---------------------------- | ------------------------------ |
| Runs on    | Node, libvips                | Browser, WebGL2                |
| Colors     | 0–255 integers               | 0–1 floats, `[r, g, b, a]`     |
| Output     | files and buffers            | canvas, `Blob`, `ImageData`    |
| Encoding   | jpeg/png/webp/avif options   | whatever `canvas.toBlob` takes |

Format encoding, EXIF, ICC profiles and multi-page images are out of scope:
they are decoder concerns, and the browser already owns them.

## API

### Input

```typescript
SharpGPU.from(input); // URL string, Blob, File, ImageData, ImageBitmap,
                      // HTMLImageElement, HTMLCanvasElement, OffscreenCanvas
image.metadata();     // { width, height } of the loaded image
image.clone();        // fork the pipeline, sharing the GPU context
image.destroy();      // release GPU resources
```

### Geometry

```typescript
.resize({ width, height, fit, position, background })
.extract({ left, top, width, height })
.extend({ top, bottom, left, right, background })
.rotate(degrees, background?)   // clockwise, canvas grows to the bounding box
.flip()                         // mirror vertically
.flop()                         // mirror horizontally
```

`fit` is `cover` (default), `contain`, `fill`, `inside` or `outside`.
`position` is `center` (default), `top`, `right`, `bottom`, `left` or a corner
such as `top-left`. Passing only `width` or only `height` preserves the aspect
ratio and ignores `fit`.

### Color and tone

```typescript
.modulate({ brightness, saturation, hue, lightness })
.linear(multiply, add?)         // number | [r, g, b] | [r, g, b, a]
.gamma(gamma?, gammaOut?)       // defaults to 2.2 and 1.0
.negate()
.grayscale()                    // BT.709 luma, alias: greyscale()
.tint([r, g, b])
.threshold(value?, { grayscale })
.normalize()                    // stretch luminance, alias: normalise()
.recomb([[r], [g], [b]])        // 3x3 channel matrix
.lut(values | ((x) => number))  // tone curve over luminance
```

### Effects

```typescript
.blur(radius)                   // separable gaussian
.sharpen(amount?)
.median()                       // 3x3, removes salt-and-pepper noise
.convolve({ width, height, kernel, scale?, offset? })  // up to 7x7
```

### Channels and composition

```typescript
.extractChannel("red" | "green" | "blue" | "alpha")
.removeAlpha()
.flatten(background?)           // composite over a color, drop transparency
.composite([{ input, blend?, gravity?, top?, left? }])
```

`blend` is `over` (default), `multiply`, `screen`, `overlay`, `darken`,
`lighten`, `difference` or `exclusion`. `input` accepts anything
`SharpGPU.from` accepts.

### Output

```typescript
await image.toCanvas(canvas);
await image.toBlob(type?, quality?);
await image.toImageData();
```

## Notes

- Colors are `[r, g, b, a]` with components in `0..1`, not `0..255`.
- `normalize()` and `toImageData()` read pixels back from the GPU, which stalls
  the pipeline. Everything else stays on the GPU.
- `blur` caps its radius at 32 px per pass; chain calls for stronger blurs.
- `metadata()` describes the loaded image, like sharp — queued operations do
  not change it.

## Roadmap

- [ ] Trim uniform borders (`trim`)
- [ ] Histogram and image statistics (`stats`)
- [ ] Affine and perspective transforms
- [ ] Lanczos/mitchell resampling kernels
- [ ] WebGPU backend

## Development

```bash
bun install
bun test              # pure logic
bun run test:browser  # GPU tests, open the printed URL
bun run typecheck
bun run build
bun run dev:example   # interactive playground
```

`bun test` covers the plan math (sizes, transforms, kernels, curves).
`test/browser` renders each operation on a real GPU and asserts on pixels.

## License

MIT
