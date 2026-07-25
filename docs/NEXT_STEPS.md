# Next Steps

Engineering plan for `sharp-gpu`, ordered by priority. The goal is a modern,
clean, minimal open-source library: small public surface, no leaks, real tests,
automated releases.

The README roadmap tracks _features_. This document tracks _the work needed to
make those features trustworthy_.

Status snapshot (v0.1.4): ~1.7k LOC in `src/`, `typecheck` and `build` pass,
**0 tests**, **no CI**, **no LICENSE file**, published on npm.

---

## P0 — Correctness and resource lifecycle

These are live defects. Everything else can wait.

### 1. Framebuffers and textures leak on every render

`SharpGPU.render()` allocates a fresh ping-pong pair on each call and never
frees it:

- `src/core.ts:150-151` — two `renderer.framebuffer()` per render
- `src/gl.ts:793-801` — each one allocates a `GLTexture` + `WebGLFramebuffer`
- Nothing calls `GLFramebuffer.dispose()` (`src/gl.ts:285-289`)

`example/main.ts` calls `render()` on every Tweakpane change, so a few seconds
of slider dragging allocates hundreds of GPU textures. This is the single most
important fix.

**Do:** own the ping-pong pair in `GLRenderer` (allocate once, resize in place,
reuse across renders). The pair is an implementation detail of the renderer, not
of the pipeline.

### 2. `GLRenderer.dispose()` frees nothing

```ts
// src/gl.ts:807-812
for (const program of Object.values(this.programs)) { ... }
```

`this.programs` is a `WeakMap` (`src/gl.ts:756`), so `Object.values()` is always
`[]`. No program, texture, or buffer is ever deleted, and `SharpGPU.destroy()`
(`src/core.ts:203-205`) delegates to it.

**Do:** track disposables in an array/`Set` alongside the cache, or drop
`dispose()` and rely on context loss — but don't ship an API that silently does
nothing.

### 3. Source and LUT textures are never released

- `src/core.ts:59-64` — the decoded image texture has no owner and no disposal
- `src/operations/lut.ts:62-76` — one 256×1 texture per `LUTOperation`
  instance; `example/main.ts` builds a new one every frame via `.lut()`

**Do:** decide ownership explicitly. Simplest model: the renderer owns every
resource it creates and frees them in `dispose()`.

### 4. Mutable pipeline makes the README example produce wrong output

`addOperation` pushes into a shared array (`src/core.ts:70-73`) and output
methods don't reset it. So the README's own example:

```ts
await image.blur(10).modulate({ ... }).toCanvas(canvas);
const blob = await image.blur(5).grayscale().toBlob("image/png");
```

produces `blur(10) + modulate + blur(5) + grayscale` in the blob, not
`blur(5) + grayscale`.

**Do:** make the builder immutable — every operation returns a new `SharpGPU`
sharing the renderer, with a frozen operation list. This deletes the class of
bug entirely, makes `clone()` unnecessary, and removes the need for callers to
know about aliasing. Fix the README example either way.

### 5. `ResizeOperation` derives size from the wrong texture

`src/operations/resize.ts:52-59` reads `ctx.target.texture` dimensions to
compute the new size. It works today only because `render()` keeps target and
source in sync (`src/core.ts:165`). It should read `ctx.source`.

Also `computeSize` returns fractional dimensions (`resize.ts:26,28`):
`width / aspect` is rarely an integer, and WebGL truncates silently. Round, and
clamp to `>= 1`.

### 6. Latent cross-program vertex attribute corruption

Every program without explicit attributes builds its **own** fullscreen quad
buffer (`src/gl.ts:387-393`, `400-405`), while `applyAttributes` caches by
object identity per program instance (`src/gl.ts:649-657`). Without VAOs,
`vertexAttribPointer` state is global — program B binds its buffer to location
0, then program A skips rebinding because its cache says "already set" and draws
from B's buffer.

Invisible today because all the quads are identical. It becomes a real bug the
moment any program uses different geometry.

**Do:** one shared quad buffer per context, or bind a VAO per program (WebGL2 is
already the only context requested).

---

## P1 — Repo hygiene: make regressions impossible

### 7. Add tests

There are none, and `bun test` currently exits with an error. Two tiers:

- **Pure units, no GL** — `computeSize`, `toVec3`/`toVec4`/`clampVec3Min`
  (`src/utils/vector.ts`), `createLerp` (`src/operations/lut.ts:37-49`),
  gamma exponent math (`src/core.ts:117-123`). Immediate, cheap, catches the
  rounding and clamping bugs above.
- **Real WebGL, pixel assertions** — Vitest browser mode with the Playwright
  provider (Chromium is available in CI runners) rendering a known input and
  comparing against reference PNGs with a tolerance. This is the only way to
  test shaders honestly; `headless-gl` is WebGL1-only and not worth it.

Start with the unit tier so CI has something to run on day one.

### 8. Add CI

No `.github/` directory at all. One workflow, matrix-free:
`bun install` → `typecheck` → `prettier --check` → `test` → `build`.

Formatting has already drifted without it — `example/index.css` and
`src/utils/vector.ts` both fail `prettier --check` on `main` today.

### 9. Fix packaging and metadata

- **No `LICENSE` file** even though `package.json` declares MIT. Add it.
- `README.md:3` says "powered by WebGL and REGL" and `package.json:33` still
  lists `regl` as a keyword — regl was removed in `30a5795`.
- `tsup.config.ts` sets `minify: true`. Libraries should ship readable code with
  sourcemaps; let the consumer's bundler minify.
- Add `"sideEffects": false` so bundlers can tree-shake.
- Add `engines` and validate the published artifact with `publint` +
  `@arethetypeswrong/cli` in CI.

### 10. Fix `tsconfig.json`

`"types": ["bun-types"]` sits at the root of the config, not inside
`compilerOptions`, so TypeScript silently ignores it (confirmed with
`tsc --showConfig`). The installed package is `@types/bun`, not `bun-types`,
so the entry is doubly wrong. `"include"` also references a `test` directory
that doesn't exist.

While there: enable `noUncheckedIndexedAccess` (would have caught the unguarded
`src[idx]` indexing in `lut.ts`), `verbatimModuleSyntax`, and `noUnusedLocals`.

### 11. Define the public API surface

`src/index.ts` is `export * from "./core"`, which re-exports every WebGL
internal (`GLProgram`, `GLBuffer`, `GLFramebuffer`, …) as public API. That makes
every internal refactor a breaking change.

**Do:** export `SharpGPU` plus its parameter types from the root, and expose the
GL layer — if it should be public at all — under a `sharp-gpu/gl` subpath.

### 12. Automate releases

`release:patch` is `npm version patch && git push --follow-tags`, with no
publish step, no CHANGELOG, and no provenance. Move to a tag-triggered workflow
with `npm publish --provenance`, and generate the changelog (Changesets or
release-please). Repo is at 0.1.4 with no changelog for any of it.

---

## P2 — Image quality

Correctness issues that a user _sees_. Worth fixing before adding more
operations.

### 13. Blur kernel loses ~32% of its energy

`src/operations/blur.ts:27-36` uses `sigma = radius` while iterating only over
`±radius`, i.e. truncating a Gaussian at 1σ. The result reads as a hard-edged
box blur rather than a Gaussian. Use `sigma ≈ radius / 3` (or iterate to 3σ).

Also: the loop always runs 65 iterations regardless of radius (the `continue`
doesn't shorten it), `MAX_RADIUS 32` is an undocumented hard cap the README
doesn't mention, and hardware linear sampling could halve the tap count.

### 14. Downscaling aliases

`resize` renders through `COPY` with `LINEAR` filtering
(`src/operations/resize.ts:41`). Any downscale beyond 2× aliases badly. Resize
quality is `sharp`'s headline feature, so this matters for the name: implement
mip-chain or multi-pass box reduction, then a proper kernel (Lanczos/Mitchell).

### 15. Alpha is not premultiplied

Blur and resize sample RGB independently of A, so transparent pixels drag their
(usually black) RGB into neighbours — dark halos around transparent edges.
Premultiply on upload, work premultiplied, unpremultiply on output.

### 16. All math happens in sRGB, not linear light

Blur, resize, and `linear()` operate on gamma-encoded values, which is
technically wrong and visibly different for blur and downscale. Add a linearize
→ operate → encode wrapper around the pipeline, ideally opt-in at first.

### 17. `precision mediump float` everywhere

8-bit-ish precision in the HSL round-trip (`src/operations/modulate.ts`) causes
banding on mobile GPUs. Use `highp` for color math.

---

## P3 — Structure and DX

### 18. Collapse the operation class hierarchy

`BaseOperation` → `ProgramOperation` → 8 subclasses, several of which are
near-empty (`ColorOperation` is 15 lines, `CopyOperation` is 12). A single
`Pass` descriptor — `{ program: GLProgramDefinition, props(ctx) }` — expresses
all of them and removes a file per operation.

Related: `glMap(gl)` (`src/gl.ts:5-76`) rebuilds a nested object of ~50 enum
lookups and is called several times _per draw_ (`update`, `use`, `writeAttribute`,
`applyBlend`, `drawArrays`). Memoize it per context. Same for
`gl.getParameter(gl.CURRENT_PROGRAM)` on every `draw()` (`src/gl.ts:695`) —
track the current program in JS instead of querying the driver.

### 19. Broaden inputs and outputs

`ImageSource` is `string` (`src/core.ts:15`) and `loadImage` goes through
`new Image()` (`src/core.ts:54-67`), which forces a URL and a DOM. Accept
`Blob`, `ImageBitmap`, `ImageData`, `HTMLCanvasElement`, `VideoFrame`, and
`ArrayBufferView`. Prefer `createImageBitmap` — it decodes off the main thread.

Once inputs are DOM-free, support `OffscreenCanvas` so the library runs in a
Worker; `GLRenderer` currently hard-codes `document.createElement("canvas")`
(`src/gl.ts:740`), which throws in any non-DOM context.

### 20. Ship the demo

`example/` is the best possible documentation for a visual library and it's
only runnable locally. Deploy it to GitHub Pages from CI and link it at the top
of the README.

Minor cleanup: the example depends on `sharp-gpu` via `link:..` _and_ aliases
`sharp-gpu` to `../src/index.ts` in `vite.config.ts`. The alias wins; drop the
link or the alias.

### 21. OSS scaffolding

Missing, in rough order of value: `CONTRIBUTING.md` (how to run the example and
tests), issue/PR templates, `.editorconfig`, `format` / `format:check` scripts,
a linter (`oxlint` is the minimal-config choice), Renovate or Dependabot, and
generated API docs (TypeDoc) if the surface from #11 stabilizes.

---

## Suggested order

1. **Ship a 0.1.5 hygiene release** — #9 (LICENSE, regl references, minify),
   #10 (tsconfig), #8 (CI), #7 unit tier. Small, mechanical, unblocks
   everything.
2. **Fix the leaks** — #1, #2, #3. Renderer-owned resources.
3. **Fix the pipeline** — #4 (immutable builder), #5, #6. Breaking, so land it
   before 0.2.0.
4. **Quality pass** — #13, #14, #15. Then a browser pixel-test suite (#7 tier
   two) locks it in.
5. **Simplify and widen** — #18, #19, #11, then the demo (#20) and the
   remaining README roadmap features on top of a stable base.
