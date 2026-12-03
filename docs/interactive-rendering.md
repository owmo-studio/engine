# Interactive rendering

The default render method is `'realtime'`. This browser module draws a moving dot. Press the **P** key (US layout position) to reverse its direction or **Escape** to end the session.

```js
import {Engine} from '@owmo/engine';

const engine = new Engine();
await engine.init({fitMode: 'aspect', aspectRatio: 4 / 3});

const ctx = engine.canvas.getContext('2d');
let angle = 0;
let direction = 1;

engine.inputsHandler.bind({
    input: 'KeyP',
    keyAction: 'down',
    command: {
        execute: () => {
            direction *= -1;
        },
    },
});
engine.inputsHandler.bind({
    input: 'Escape',
    keyAction: 'down',
    command: {execute: () => engine.shutdown()},
});

engine.entityManager.register({
    update({deltaTime}) {
        angle += (direction * deltaTime) / 1000;
    },
    execute({resolution: {width, height}}) {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#e6a55a';
        ctx.beginPath();
        ctx.arc(width * (0.5 + 0.35 * Math.cos(angle)), height / 2, 8, 0, Math.PI * 2);
        ctx.fill();
    },
});

await engine.run();
```

## Engine state

Keep a reference to `engine.state` to read the current state throughout a run. It is read-only.

| Property       | Meaning                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isHeadless`   | Best-effort detection at construction. A browser identifying itself as `HeadlessChrome` yields `true`. Other user agents yield `false`.                                |
| `isFullscreen` | Whether a document element is currently fullscreen.                                                                                                                    |
| `phase`        | `new` before initialization, `ready` after initialization, `running` throughout the run and export, or `destroyed` after teardown begins.                              |
| `renderMethod` | The resolved `offline` or `realtime` mode.                                                                                                                             |
| `seed`         | The seed resolved from the artwork, URL, or generated default.                                                                                                         |
| `resolution`   | A read-only snapshot with drawing-buffer width, height, aspect ratio, and device pixel ratio. Read `state.resolution` again after resizing to get the latest snapshot. |

The last three properties are `undefined` until initialization succeeds. They retain their last values after teardown. Headless detection is available before `init()`, so artwork can use it to choose a quality preset. Use `engine.toggleFullscreen()` to change fullscreen state.

## The frame loop

Register entities after initialization. The engine calls `start()` once, then `resize(resolution)` before the first draw and on subsequent window resizes. `fill` follows the viewport, `aspect` fits a chosen ratio inside it, and `exact` uses configured dimensions. Use the drawing-buffer width and height from `resolution` for render targets. The engine appends the canvas to the document body and applies page-level styling.

Each frame processes inputs, then calls the active entities’ `update`, `lateUpdate`, `execute`, and `finish` hooks in order by phase. Within each phase, active entities run in registration order. `deltaTime` and `elapsedTime` are milliseconds. Entity hooks run synchronously. Put asynchronous output work in `engine.export`.

In artwork and URL config, use boolean values (`true` or `false`) for `canToggleFullscreen` and `keepCanvasOnDestroy`. To delay resize handling, set `debounceResizeMs` to a finite, nonnegative number of milliseconds. The default is `0`.

For per-frame FPS and total render duration, import `consoleReporter` from `@owmo/engine` and assign `engine.reporter = consoleReporter` before calling `run()`. See [render reporting](static-rendering.md#render-reporting) for custom callbacks.

`engine.entityManager.queueDestroy(entity)` releases the registration and calls the entity’s `destroy()` hook. Before `run()` this happens immediately. During a run, the entity finishes its current tick and removal takes effect before resize or input on the next tick. If the run ends first, shutdown destroys it with the remaining entities, after any in-flight export settles.

Keyboard bindings use the physical key’s `KeyboardEvent.code`. Use `KeyA` for the US A position, `Space` for the space bar, and `Semicolon` for the US semicolon position. Shift, Control, Alt, and Meta each require a side, such as `ShiftLeft` or `ShiftRight`. For a remapping control, capture `event.code` on keydown and pass it as `input`.

For keyboard commands, `down` fires on the initial press, `up` fires on release, and `hold` runs on successive updates while the key is held. Use `inputsHandler.unbind(input)` to release a binding. Use `finishAndExport()` when an interaction should save the finished frame. See [export and teardown](static-rendering.md#export-and-teardown) for completion and cancellation behavior.
