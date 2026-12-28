# The engine in Node

The web app renders with WebGL (`src/browser/`). `src/core/raster.ts` (`@mcpic/blur/raster`) renders the same operations on plain RGBA buffers, and `src/mcp/` (`@mcpic/blur/mcp`) reads and writes files around it with [`@napi-rs/canvas`](https://github.com/Brooooooklyn/canvas).

## The MCP tool

`blur` applies one effect to a rectangle, or to the whole image, of a local file. It covers pixelate (mosaic) too: pass `effect: "pixelate"`.

`blur` is a visual blur, not redaction. Blurred and pixelated content may be recoverable, so do not use it to hide secrets or personal data.

| Argument | Meaning |
| --- | --- |
| `path` | Absolute path: png, jpg, jpeg, webp, gif (first frame), avif, bmp |
| `effect` | `gaussian`, `pixelate` or `motion` |
| `intensity` | 1 to 100, default 50 |
| `angle` | Motion only, 0 to 180, default 0 |
| `x`, `y`, `width`, `height` | The region, in pixels after EXIF rotation. All four, or none for the whole image |
| `output_path` | Absolute path ending in png, jpg, jpeg or webp. Default: `<name>-blurred` beside the input, PNG for gif, avif and bmp |
| `overwrite` | Default `false`: an existing file is never replaced |

Limits: 100 MB per file, 100 megapixels. The output carries no EXIF or other metadata. Nothing is sent over the network. Blur and pixelation are not redaction.

Brush, spray, Pincel and eraser strokes are available through `renderOperations`, not through the tool.

## Visual differences from the web app

The effects follow the WebGL shaders, sample by sample, with the same parameters (`src/core/effect-params.ts`).

Measured on a 320x240 opaque test image against the WebGL renderer in headless Chromium (software GL, so not a real GPU), over the colour channels:

| Operation | Largest difference, in levels of 255 |
| --- | --- |
| Gaussian (intensity 60 and 100), pixelate, motion (0 and 45 degrees), whole image | 1 |
| Soft brush stroke | 1 |
| Pincel stroke | 3 |
| Hard brush stroke | 115, on edge pixels only: 0.01% of the image differs by more than 8 |

Where differences can come from:

| Where | Browser | Node |
| --- | --- | --- |
| Rounding | The GPU's own filtering precision, which varies by hardware | IEEE floats rounded to 8 bits after each pass: single levels can differ |
| Stroke edges | PixiJS draws a tessellated polygon; soft dabs are a 256 px gradient texture scaled to the brush | A pixel is inside if its centre is; dab alpha is computed per pixel. Edge pixels can differ |
| Rectangle region | Not in the editor (only whole image and strokes) | Hard edge; every pixel the rectangle touches is covered |
| Large images | Scaled down to the GPU's texture limit | Processed at full size, up to 100 megapixels |
| Decoding and colour | The browser's decoders and colour management | Skia's: a lossy or colour-profiled source can decode a few levels apart |
| JPEG and WebP bytes | The browser's encoder (WebP through jSquash on Safari), quality 92 | Skia's encoder, quality 92: files are not byte-identical |
| Speed | GPU | CPU, single thread. Motion and gaussian on a whole large photo take seconds |
