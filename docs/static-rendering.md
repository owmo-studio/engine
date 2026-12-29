# Rendering a still

Use `renderMethod: 'offline'` for a render with a fixed resolution, frame time, and sample count. This browser module draws one seeded mark per sample and leaves the finished render on the page.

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
        ctx.arc(random.uniform(resolution.width), random.uniform(resolution.height), 8, 0, Math.PI * 2);
        ctx.fill();
    },
});

await engine.run();
```

The example leaves the finished image on the canvas. To save the 512 × 512 still as a PNG, insert this export hook immediately before `await engine.run()`. After the last sample, the hook asks the browser to download the image.

```js
engine.export = async () => {
    const link = document.createElement('a');
    link.download = `study-${engine.config.frame}.png`;
    link.href = engine.canvas.toDataURL('image/png');
    link.click();
};
```

## Resolution, seed, and samples

For an exact output size, use `fitMode: 'exact'` and `devicePixelRatio: 1`. The drawing buffer then matches the requested width and height in pixels and stays fixed throughout the offline render.

Register entities before `run()` and keep them active through the first tick. Offline, the only `resize()` pass happens before fast-forwarding and the first sample. [Late registration or activation](interactive-rendering.md#late-registration-and-activation) won't recover a missed `resize()` or any simulation steps that have already run.

Initialize `Random` with `engine.state.seed` after initialization so it uses the resolved seed, including a URL override. Keep the seed, render settings, project source, and exact engine version together to reproduce the render. [Seeded output changed in 1.1.0](random.md). See the [configuration reference](configuration.md) for defaults and URL parameters.

Each offline draw adds one sample of the same frame. In the example, samples 1 through 64 each add one mark to the canvas. Each sample gets a new read-only `FrameData` snapshot with the same `frame` and `elapsedTime`, but a different `sample`. To render a sequence of stills, initialize a fresh engine for each frame with the same seed and framerate and a new frame index.

A render stops while its tab is hidden. To let it finish in the background, set [`runWhenHidden: true`](configuration.md#running-in-a-hidden-tab).

If your application decides when the render is complete, set `samples: Infinity` in `init()`. Call `finishAndExport()` when the result is ready or `shutdown()` to cancel.

## Fast-forwarding a simulation

Engine fast-forwards only when an active entity defines [`fixedUpdate`](interactive-rendering.md#fixed-simulation-steps). Before the first sample, Engine runs `floor(frame * fixedRate / framerate)` steps from the initial state. At 60 steps per second, frame 30 at 30 fps runs 60 steps total, whether you request 1 sample, 64 or `Infinity`. Frame 0 draws the initial state. If the frame falls between steps, Engine uses the last completed step and preserves the exact artwork timestamp in `FrameData`.

Engine yields to the browser between batches of roughly 4 ms, checking the time after each full step. It never drops offline steps. Batches do not repeat input, apply queued removals, consume samples or call the regular update and draw hooks. Call `shutdown()` directly to cancel between batches, or `finishAndExport()` to finish fast-forwarding and export after one complete draw. A negative frame or an unsafe step count rejects `run()` only when fast-forwarding is needed.

Each offline frame starts fresh. For repeatable results, keep simulation randomness separate from drawing and avoid wall-clock or live input dependencies. Rendering a 10-second sequence at 30 fps (frames 0–299) takes 89,700 steps at 60 Hz, compared with 598 in a continuous run.

For expensive simulations, consider saving intermediate states. Engine stores no simulation history. Your artwork or library is responsible for saving, loading or jumping directly to a state. If the artwork manages its own GPU batches, register the hook only for `engine.state.renderMethod === 'realtime'` and drive offline work from `update` or `execute` with `samples: Infinity`.

## Rendering in buckets

`RenderBuckets` divides a resolution into square tiles. Even at the right and bottom edges, `bucket.pixelBounds` and `bucket.uvScale()` describe the full square, not just the part inside the canvas. The upper UV bounds can exceed 1.

For a 300 × 200 drawing buffer with 128-pixel buckets, the last bucket starts at (256, 128). Keep the 128 × 128 tile viewport and UV transform for sampling, but draw or copy only the visible 44 × 72 pixels. To get the visible dimensions of any bucket:

```js
const {xmin, ymin} = bucket.pixelBounds;
const width = Math.min(bucket.size, resolution.width - xmin);
const height = Math.min(bucket.size, resolution.height - ymin);
```

## Render reporting

Engine is silent by default. To print progress and total duration, import `consoleReporter` from `@owmo/engine` and assign `engine.reporter = consoleReporter` before calling `run()`.

Offline, the preset prints the configured frame index and elapsed time for every completed sample. A finite render includes the sample target and percentage. With `samples: Infinity`, the count continues until your application ends the render.

| Run                                      | Example console line                                 |
| ---------------------------------------- | ---------------------------------------------------- |
| Offline fast-forward                     | `Offline \| Frame 7 \| Step 8/14 \| 00:00:01`        |
| Finite offline                           | `Offline \| Frame 7 \| Sample 2/3 (66%) \| 00:16:31` |
| Unbounded offline                        | `Offline \| Frame 7 \| Sample 2 \| 00:16:31`         |
| Finished with the default export hook    | `Completed \| Total time: 00:25:03`                  |
| Finished with an application export hook | `Exported \| Total time: 02:17:43`                   |

A custom reporter can supply any of these synchronous callbacks.

- `onFastForwardProgress({state, frame, step, steps, durationMs})` reports completed steps and the target after each nonempty fast-forward batch, including the last. Its argument has type `FastForwardProgress`. Fast-forwarding does not trigger `onTickEnd`.
- `onTickEnd(info)` runs after every successful tick, including the last one before export. It receives the live `engine.state` reference as `state`, plus `renderMethod`, `frame`, and `durationMs`. Realtime ticks include `fps`. Offline ticks include `sample` and `samples`.
- `onExportComplete({durationMs, exported})` runs once after the export hook resolves and before teardown. `exported` is true when your application's hook resolved and false when Engine used its default empty hook. Your hook determines what gets saved. Cancellation before export and a rejected export both skip this callback.

All durations count milliseconds since `run()` began. The final duration includes the time spent in the export hook. The preset displays elapsed time in whole hours, minutes, and seconds.

If your application reports its own tile progress, select just the export callback. A custom reporter can also call any preset function directly.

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

The engine awaits `engine.export()` after the final sample and before destroying entities in reverse registration order. Use each entity’s `destroy` method to release the textures, buffers, and other resources it owns.

- `finishAndExport()` requests an early finish. During a frame it lets the frame complete. Between frames it exports the last completed frame. If the first draw is queued, that draw happens first.
- `shutdown()` cancels queued work. A callback already executing can return, and an export in progress can settle.
- Await the promise from `run()`. Completion and cancellation resolve after cleanup. A processing, export, or cleanup failure rejects. Use a fresh engine for the next run.

An iframe host can listen for the engine’s message to `window.parent`. The message has `type: 'status'` and `data` of `'done'`, `'cancelled'`, or `'error'`. Errors include a string `message`. Match the message source to the iframe running your application and capture the canvas on `'done'`. With `keepCanvasOnDestroy: true`, the canvas retains its final dimensions and page styling. Removing it releases its stylesheet, and initializing another render on the same canvas replaces the previous stylesheet.
