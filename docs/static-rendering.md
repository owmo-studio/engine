# Rendering a still

Use `renderMethod: 'offline'` for a render with a fixed resolution, frame time, and sample count. This browser module draws one seeded mark per sample and leaves the finished canvas on the page.

```js
import {Engine, Random} from '@owmo/engine';

const engine = new Engine();
await engine.init({
    renderMethod: 'offline',
    fitMode: 'exact',
    width: 512,
    height: 512,
    devicePixelRatio: 1,
    seed: 'study-01',
    samples: 64,
    keepCanvasOnDestroy: true,
});

const ctx = engine.canvas.getContext('2d');
const random = new Random({seed: engine.state.seed});

engine.entityManager.register({
    execute({sample, resolution}) {
        if (sample === 1) {
            ctx.fillStyle = '#171717';
            ctx.fillRect(0, 0, resolution.width, resolution.height);
        }
        ctx.fillStyle = '#e6a55a';
        ctx.beginPath();
        ctx.arc(random.num(0, resolution.width), random.num(0, resolution.height), 8, 0, Math.PI * 2);
        ctx.fill();
    },
});

await engine.run();
```

## Resolution and time

With `fitMode: 'exact'`, width and height are CSS dimensions. Set `devicePixelRatio: 1` when the requested dimensions are the desired output pixels. The engine fixes the drawing-buffer size during initialization. Registered entities receive the resolution on the first tick, before drawing.

Supplied `width`, `height`, `aspectRatio`, and `devicePixelRatio` must be finite positive numbers. Fractional values are supported. `canvasPadding` accepts finite numbers from 0 through 0.5, inclusive. After fitting, scaling, padding, and rounding down, each drawing-buffer dimension must be between 1 and 2,147,483,647 pixels, inclusive. This is the range the engine accepts for canvas dimensions. The browser and rendering device determine which sizes an artwork can render.

Samples count from 1. All samples of a frame receive the same `elapsedTime` in milliseconds. Frame zero receives exactly `0`. For other frames, the engine calculates `(1000 / framerate) * frame` and rejects the render during `init()` if the result is non-finite. To render a sequence, create an engine for each frame and supply its frame index, framerate, and seed. To reproduce an artwork, keep its package version, seed, render settings, and artwork source together.

For batch rendering, the page can accept a URL-encoded JSON object in the `config` query parameter. Its properties override the values passed to `init()`, so a host can supply a frame, seed, or dimensions without editing the artwork.

Call `init()` or pass an options object. An empty object (`{}`) is valid in either source. A present but empty `?config=` fails validation.

Both sources accept a string or finite number for `seed` and a string for `css`. Seeds retain their exact value and type, including `0`, `''`, and `'001'`. An empty URL `css` string clears the artwork’s custom CSS. To use an existing canvas, pass the `HTMLCanvasElement` directly to `init()`. Omit `canvas` from the URL config.

Both sources are validated before overrides are applied. Once initialized, `engine.config` is a read-only snapshot of the resolved settings. The canvas it references remains drawable. Use `'offline'` or `'realtime'` for `renderMethod`, and `'fill'`, `'aspect'`, or `'exact'` for `fitMode`. If supplied, `frame` must be a safe integer (negative frames are valid), `samples` a positive safe integer or positive `Infinity`, and `framerate` a finite positive number. These rules also apply in realtime mode.

For an offline render with artwork-controlled completion, pass `samples: Infinity` to `init()` in JavaScript. Each tick renders another sample at the same frame time until the artwork calls `finishAndExport()` or cancels with `shutdown()`. If using URL config, omit `samples` to preserve the artwork's choice. JSON serializes `Infinity` as `null`, which fails sample validation.

Unknown engine options fail validation in both sources. Put artwork-specific URL settings in ordinary query parameters. For example, the artwork can read `?imageKey=001` with `new URLSearchParams(location.search).get('imageKey')` to retain the leading zeros.

## Rendering in buckets

`RenderBuckets` divides a resolution into square tiles. Even at the right and bottom edges, `bucket.pixelBounds` and `bucket.uvScale()` describe the full square, not just the part inside the canvas. The upper UV bounds can exceed 1.

For a 300 × 200 drawing buffer with 128-pixel buckets, the last bucket starts at (256, 128). Keep the 128 × 128 tile viewport and UV transform for sampling, but draw or copy only the visible 44 × 72 pixels. To get the visible dimensions of any bucket:

```js
const {xmin, ymin} = bucket.pixelBounds;
const width = Math.min(bucket.size, resolution.width - xmin);
const height = Math.min(bucket.size, resolution.height - ymin);
```

## Render reporting

Engine is silent by default. To print progress and total duration, import `consoleReporter` from `@owmo/engine` and assign `engine.reporter = consoleReporter` before calling `run()`. The preset prints realtime FPS or finite offline sample progress, and skips per-tick output for unbounded offline renders.

A reporter may supply either synchronous callback or both. `onTickEnd(info)` runs after all entities finish a successful tick, including the last tick before export. It receives `renderMethod`, `frame`, and `durationMs`, plus `fps` in realtime or `sample` and `samples` offline. `onExportComplete({durationMs})` runs once after the artwork's export promise resolves. Durations measure milliseconds since `run()` began and include work through the callback's reporting point.

For an artwork that reports its own tile progress, select just the export callback. A custom reporter can also call either preset function directly.

```js
import {Engine, consoleReporter} from '@owmo/engine';

const engine = new Engine();
engine.reporter = {
    onExportComplete(info) {
        consoleReporter.onExportComplete(info);
        showRenderFinished(info.durationMs);
    },
};
```

## Export and teardown

Assign an async function to `engine.export` before calling `run()` to save the image or other output. The engine awaits that function after the final sample and before destroying entities in reverse registration order. Put texture, buffer, and other artwork cleanup in each entity’s `destroy` method.

- `finishAndExport()` requests an early finish. During a frame it lets the frame complete. Between frames it exports the last completed frame. If the first draw is queued, that draw happens first.
- `shutdown()` cancels queued work. A callback already executing can return, and an export in progress can settle.
- Await the promise from `run()`. Completion and cancellation resolve after cleanup. A processing, export, or cleanup failure rejects. Use a fresh engine for the next run.

An iframe host can listen for the engine’s message to `window.parent`. The message has `type: 'status'` and `data` of `'done'`, `'cancelled'`, or `'error'`. Errors include a string `message`. Match the message source to the artwork iframe and capture the canvas on `'done'`. With `keepCanvasOnDestroy: true`, the canvas retains its final dimensions and page styling. Removing it releases its stylesheet, and initializing another render on the same canvas replaces the previous stylesheet.
