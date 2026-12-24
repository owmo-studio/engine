# Interactive rendering

In the default `'realtime'` mode, Engine runs your application on the browser’s animation frames. This example draws a dot orbiting the center of the canvas. Press **P** (US layout position) to reverse the orbit or **Escape** to end the session.

```js
import {Engine} from '@owmo/engine';

const engine = new Engine();
await engine.init({fitMode: 'aspect', aspectRatio: 4 / 3});

const ctx = engine.canvas.getContext('2d');
let angle = 0;
let direction = 1;

const reverseOrbit = {
    execute() {
        direction *= -1;
    },
};
engine.inputsHandler.bind({input: 'KeyP', keyAction: 'down', command: reverseOrbit});
engine.inputsHandler.bind({
    input: 'Escape',
    keyAction: 'down',
    command: {execute: () => engine.shutdown()},
});

const dot = {
    update({deltaTime}) {
        angle += (direction * deltaTime) / 1000;
    },
    execute({resolution: {width, height}}) {
        const radius = Math.min(width, height) * 0.35;
        const x = width / 2 + radius * Math.cos(angle);
        const y = height / 2 + radius * Math.sin(angle);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#e6a55a';
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fill();
    },
};

engine.entityManager.register(dot);
await engine.run();
```

## The frame loop

Press **P** while the dot is moving clockwise. On the next tick, the reversal takes effect in three steps.

1. **Input.** Engine runs `reverseOrbit.execute()` before updating the dot. On the first press, `direction` changes from `1` to `-1`.
2. **Update.** `dot.update()` advances the angle using the time since the previous frame. If 16 ms elapsed, it subtracts 0.016 radians. Using `deltaTime` keeps the angular speed at one radian per second across different refresh rates.
3. **Draw.** In the same frame, `dot.execute()` clears the canvas and draws the dot at the new angle. It uses the current drawing-buffer dimensions to keep the orbit centered after a resize.

Register entities after `init()`. When `run()` starts, Engine calls `start()` once on each active entity. Each tick then follows this order.

`queued destruction` → `resize` (first tick or pending resize) → `input` → `fixedUpdate` (zero or more steps) → `update` → `lateUpdate` → `execute` → `finish`

Engine completes each phase for all active entities in registration order before starting the next. For example, a camera in `lateUpdate()` can read a position that another entity set in `update()` that frame. Hooks run synchronously. The [configuration reference](configuration.md) covers canvas sizing and resize timing.

## Fixed simulation steps

Use `fixedUpdate` when each step depends on the previous one, for example when integrating velocity. Keep the drawing in `execute`. For a shader that can calculate a position directly from the artwork time, ordinary `update` is enough.

```js
import {Engine} from '@owmo/engine';

const engine = new Engine();
await engine.init({fixedRate: 120, maxFixedSteps: 4});
const ctx = engine.canvas.getContext('2d');
let x = 0;
let velocity = 0;

engine.entityManager.register({
    fixedUpdate({deltaTime}) {
        const seconds = deltaTime / 1000;
        velocity += (1 - x) * seconds;
        x += velocity * seconds;
    },
    execute({resolution: {width, height}}) {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#e6a55a';
        ctx.fillRect((x * (width - 8)) / 2, height / 2, 8, 8);
    },
});
await engine.run();
```

Each pass visits active entities in registration order. For two steps that means A₁, B₁, A₂, B₂. Each receives the same read-only `FixedStep` for that pass: `step` starts at 1, `deltaTime` is `1000 / fixedRate` milliseconds, `elapsedTime` is `step * 1000 / fixedRate` milliseconds, and `resolution` is the current drawing-buffer size.

At the default 60 steps per second, a 30 Hz display normally runs two steps per draw. A 120 Hz display normally alternates between zero and one. Input and the regular frame hooks still run once per draw. The simulation ignores time spent hidden. After a stall, Engine runs at most `maxFixedSteps` steps (default 5), drops any remaining whole steps and keeps the fraction for the next draw. Simulation time can therefore fall behind the frame clock. At 240 steps per second and 30 draws per second, keeping pace requires a cap of at least 8.

The cap limits simulation steps, not GPU work. The hook is synchronous. If the same artwork runs offline, Engine [fast-forwards the simulation before drawing](static-rendering.md#fast-forwarding-a-simulation) instead of following the browser clock.

## Input

Bind keyboard commands with the physical key’s `KeyboardEvent.code`. `KeyP` fires for the same key with or without Shift. To bind a modifier itself, choose a side, such as `ShiftLeft` or `ShiftRight`. A remapping control can capture the pressed key’s `event.code` directly.

| Keyboard action | When the command runs                                                                       |
| --------------- | ------------------------------------------------------------------------------------------- |
| `down`          | On the initial press. Automatic key repeats are ignored.                                    |
| `up`            | On release.                                                                                 |
| `hold`          | Each update while the key is held. Releasing the key or losing focus clears the held state. |

Mouse bindings take a command and omit `keyAction`. To let a click reverse the dot as well, add this line before `run()`.

```js
engine.inputsHandler.bind({input: 'click', command: reverseOrbit});
```

Use `dblclick` for a double-click. Call `engine.inputsHandler.unbind(input)` to remove a binding.

## Engine state

Keep a reference to `engine.state` to read the current state throughout a run. It is read-only.

| Property       | Meaning                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isHeadless`   | Best-effort detection at construction. A browser identifying itself as `HeadlessChrome` yields `true`. Other user agents yield `false`.                                |
| `isFullscreen` | Whether a document element is currently fullscreen.                                                                                                                    |
| `phase`        | `new` before initialization, `ready` after initialization, `running` throughout the run and export, or `destroyed` after teardown begins.                              |
| `renderMethod` | The resolved `offline` or `realtime` mode.                                                                                                                             |
| `seed`         | The seed resolved from `init()`, the URL, or the generated default.                                                                                                    |
| `resolution`   | A read-only snapshot with drawing-buffer width, height, aspect ratio, and device pixel ratio. Read `state.resolution` again after resizing to get the latest snapshot. |

The last three properties are `undefined` until initialization succeeds. They retain their last values after teardown. Headless detection is available before `init()`, so your application can use it to choose a quality preset. Use `engine.toggleFullscreen()` to change fullscreen state.

Assign `engine.reporter = consoleReporter` to print FPS on the first completed frame and then on the first frame at least one second after the previous line, for example `Realtime | Frame 61 | 59.9 FPS`. A custom `onTickEnd` still receives every completed frame. For completion output and callback details, see [render reporting](static-rendering.md#render-reporting).

## Remove an entity or end the render

- **Remove one entity.** Call `engine.entityManager.queueDestroy(dot)` to retire the dot while the rest of your application keeps running. Before `run()`, removal is immediate. During a run, Engine removes the entity and calls its optional `destroy()` hook at the start of the next tick. If the run ends first, teardown handles it.
- **End the session.** The example binds Escape to `engine.shutdown()`, which cancels the loop and cleans up the entities. By default the canvas is removed. Set `keepCanvasOnDestroy: true` in `init()` to leave the last render on the page.
- **Finish and export.** Assign an async function to `engine.export` before `run()`. Call `engine.finishAndExport()` when you want to save the render. A request made during a frame lets that frame finish. Engine awaits the export hook before teardown, and the promise from `run()` resolves after cleanup. See [export and teardown](static-rendering.md#export-and-teardown) for completion and error handling.
