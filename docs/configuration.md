# Engine configuration

Call `await engine.init()` for the defaults, or pass an object with any of the options below. After initialization, `engine.config` holds the resolved settings and is read-only. Its canvas remains drawable. For the current drawing-buffer size, read `engine.state.resolution`.

## Initialization and URL settings

The URL query parameter `config` accepts a JSON object. Engine validates the options passed to `init()` and the URL options separately. When both specify the same option, the URL value takes precedence. An unknown option or invalid value in either source rejects initialization, even when the other source overrides it or the render mode ignores it. Both sources accept `{}`. An empty `?config=` is invalid.

This host builds a URL for a specific frame and includes an application-specific `imageKey` parameter.

```js
const url = new URL('./app/', location.href);
url.searchParams.set('config', JSON.stringify({renderMethod: 'offline', seed: '001', frame: 12}));
url.searchParams.set('imageKey', '001');
```

Your application can read `imageKey` with `new URLSearchParams(location.search).get('imageKey')`. Use JSON numbers and booleans for numeric and boolean options. All options are available in both sources except for `canvas` and the JavaScript value `Infinity`, as described below.

## Render settings

| Option         | Default                                  | Accepted values and behavior                                                                                                                                                                                                                                                                          |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderMethod` | `'realtime'`                             | `'realtime'` advances with the browser’s animation frames. `'offline'` draws samples at a fixed frame time and exports after the final sample.                                                                                                                                                        |
| `seed`         | 64 lowercase hexadecimal digits (string) | A string or finite number. Engine preserves the exact value and type, including leading zeros and any `0x` prefix. Pass `engine.state.seed` to your application’s random generator.                                                                                                                   |
| `frame`        | `0`                                      | A safe integer, including negative values. Selects the offline frame index. Frame zero has an elapsed time of exactly zero.                                                                                                                                                                           |
| `framerate`    | `30`                                     | A finite positive number in frames per second, including fractional rates. For a nonzero offline frame, elapsed time in milliseconds is `(1000 / framerate) * frame`. Initialization rejects a non-finite result.                                                                                     |
| `samples`      | `1`                                      | A positive safe integer giving the number of ticks for one offline frame. Pass `Infinity` in `init()` if your application calls `finishAndExport()` to complete the render. Omit the URL override to preserve that setting. `JSON.stringify` serializes `Infinity` as `null`, which fails validation. |

### Running in a hidden tab

By default, a run stops while its tab is hidden behind another tab or its window is minimized, and continues when the tab is shown again. Set `runWhenHidden: true` for work that should carry on, such as a long offline render or an application that processes data. The setting is a boolean, defaults to `false` and applies to both render modes. A visible tab behaves the same with or without it.

| While hidden    | `runWhenHidden: false` | `runWhenHidden: true`                                                                                                                            |
| --------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Realtime ticks  | Stopped                | Up to 60 per second, whatever the display's refresh rate                                                                                         |
| Realtime clock  | Skips the hidden time  | Keeps counting. `deltaTime` is the time since the previous tick, and [fixed steps](interactive-rendering.md#fixed-simulation-steps) keep running |
| Offline renders | Stopped                | Samples and fast-forward batches follow each other without waiting for the display, then the render exports                                      |

- **GPU work.** The browser no longer paces hidden ticks. An application that sends heavy work to the GPU must check that earlier work has finished before sending more.
- **Content Security Policy.** Hidden realtime ticks are timed by a small worker created from a `blob:` URL. If the page's policy blocks it, Engine uses the page's own timers, which browsers can slow to one tick per second or less.
- **Browser limits.** The browser can still suspend or discard a hidden tab. For example, Chrome [can freeze a CPU-intensive tab](https://developer.chrome.com/blog/freezing-on-energy-saver) after five minutes when Energy Saver is active. After a suspension, the next realtime `deltaTime` includes the suspended time. For very long renders, use a headless browser.

### Fixed simulation settings

These settings apply to entities with a [`fixedUpdate` hook](interactive-rendering.md#fixed-simulation-steps). They do not change the display refresh rate or the offline frame rate.

| Option          | Default | Accepted values and behavior                                                                                            |
| --------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| `fixedRate`     | `60`    | Finite positive steps per second, including fractional rates. The step duration `1000 / fixedRate` must be finite.      |
| `maxFixedSteps` | `5`     | Positive safe integer. Realtime only: maximum steps per draw. Excess whole steps are dropped; partial steps carry over. |

[Fast-forwarding an offline simulation](static-rendering.md#fast-forwarding-a-simulation) requires a nonnegative frame and a safe integer step count. Engine checks these at run time, when it knows whether there is an active hook. Without one, negative frame indices remain valid.

## Canvas and sizing

| Option             | Default                                                     | Accepted values and behavior                                                                                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas`           | A new canvas element                                        | An existing `HTMLCanvasElement`, passed directly to `init()`. Engine appends it to the document body during initialization.                                                                                                                   |
| `fitMode`          | `'fill'`                                                    | `'fill'` uses the viewport dimensions. `'aspect'` fits the requested aspect ratio inside the viewport. `'exact'` uses the configured width and height.                                                                                        |
| `width`            | `window.innerWidth`                                         | A finite positive number in CSS pixels. Sets the width in exact mode.                                                                                                                                                                         |
| `height`           | `window.innerHeight`                                        | A finite positive number in CSS pixels. Sets the height in exact mode.                                                                                                                                                                        |
| `aspectRatio`      | Viewport width divided by viewport height at initialization | A finite positive width-to-height ratio used in aspect mode. For a landscape 4:3 canvas, pass `4 / 3`.                                                                                                                                        |
| `devicePixelRatio` | `window.devicePixelRatio` or `1`                            | A finite positive multiplier from CSS dimensions to drawing-buffer pixels. Fractional values are supported.                                                                                                                                   |
| `canvasPadding`    | `0`                                                         | A finite fraction from `0` through `0.5`, inclusive. In fill and aspect modes, Engine multiplies the shorter scaled dimension by this fraction and subtracts that amount once from each drawing-buffer dimension. Exact mode ignores padding. |

Engine rounds each drawing-buffer dimension down after scaling and padding. Both axes must be between 1 and 2,147,483,647 pixels inclusive. The browser and GPU determine which sizes can actually be rendered. Offline renders retain the dimensions set during initialization.

## Page and interaction

| Option                | Default | Accepted values and behavior                                                                                                                                             |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `css`                 | `''`    | A CSS string appended to the engine’s page styles. A URL value of `""` clears custom CSS passed to `init()`.                                                             |
| `canToggleFullscreen` | `true`  | A boolean. Enables `engine.toggleFullscreen()` to request or exit document fullscreen.                                                                                   |
| `keepCanvasOnDestroy` | `false` | A boolean. Set to `true` to leave the canvas and its render stylesheet on the page after teardown.                                                                       |
| `debounceResizeMs`    | `0`     | A finite, nonnegative delay in milliseconds. In realtime mode, resize handling waits this long after the latest window resize, then updates the canvas on the next tick. |
