# Changelog

## 1.3.1 (2026-12-29)

- **[Running in a hidden tab](docs/configuration.md#running-in-a-hidden-tab) ([#58](https://github.com/owmo-studio/engine/issues/58)).** Set `runWhenHidden: true` to keep a realtime or offline run going while its tab is hidden. It is off by default, so existing artworks still stop.

## 1.3.0 (2026-12-24)

- **Upgrading from 1.2.0.** `Random` produces the same seeded sequences for the same inputs and call order. Realtime canvases now default to `touch-action: none`. To keep browser gestures, set an inline `canvas.style.touchAction` such as `'auto'` before `init()`.
- **[Automatic pointer tracking](docs/interactive-rendering.md#pointers) ([#8](https://github.com/owmo-studio/engine/issues/8)).** Realtime artworks can read `engine.inputsHandler.pointer` or `.pointers` for mouse, touch and pen input. Bind pointer commands to receive individual event positions even for contacts that begin and end between ticks. Offline renders skip tracking.
- **Repeated clicks.** Multiple `click` or `dblclick` events between ticks now run their commands once per event, in arrival order with pointer commands.
- **[Keyboard input](docs/interactive-rendering.md#input) ([#48](https://github.com/owmo-studio/engine/issues/48)).** Presses and releases run in arrival order with pointer and click events, including multiple taps between ticks. Held keys run afterward, once per tick. Unbinding cancels pending commands.
- **Breaking change for artworks that write to frame data ([#49](https://github.com/owmo-studio/engine/issues/49)).** Frame hooks share a frozen snapshot per draw. Move any artwork state previously written to `FrameData` onto your own objects. Code that only reads frame data needs no changes.
- **[Pipeline execution](docs/pipelines.md#execute-and-reset) ([#50](https://github.com/owmo-studio/engine/issues/50), [#51](https://github.com/owmo-studio/engine/issues/51)).** Call `reset()` before retrying a failed pipeline. Nodes with multiple parents now wait until all parents have finished before reading their outputs.
- **[Release packaging](docs/releases.md#publish-a-release) ([#55](https://github.com/owmo-studio/engine/pull/55)).** `npm pack` tests and rebuilds the package. Builds preserve previous release archives without including them in the new package.

## 1.2.0 (2026-12-24)

- **Upgrading custom reporters ([#37](https://github.com/owmo-studio/engine/issues/37)).** Rename `onReplayProgress` to `onFastForwardProgress` and the TypeScript type `ReplayProgress` to `FastForwardProgress`. This is a breaking rename: the old callback no longer receives offline `fixedUpdate` progress. The payload and simulation timing are unchanged.
- **[Seeded randomness](docs/random.md).** Use `fork(name)` for independent, repeatable streams ([#41](https://github.com/owmo-studio/engine/issues/41)). Add weighted selection, shuffling, sampling and refillable bags under `random.selection` ([#42](https://github.com/owmo-studio/engine/issues/42), [#44](https://github.com/owmo-studio/engine/issues/44)), and triangular, normal, power and exponential draws under `random.distribution` ([#43](https://github.com/owmo-studio/engine/issues/43)).
- **Existing artworks.** The same seed, inputs and call order produce the same results as 1.1.0 with the existing `Random` methods. Prefer `uniform()`, `integer()`, `chance()` and `jitter()` for new work. [Six older names](docs/random.md#existing-artworks) are slated for deprecation, not removal, in 2.0 ([#45](https://github.com/owmo-studio/engine/issues/45)).

## 1.1.0 (2026-12-23)

- **Seeded output changes for all seed types.** `new Random({seed})` now uses xoshiro128\*\* with four MurmurHash3-derived state words. This fixes the identical even/odd streams and the early bias for nearby seeds ([#32](https://github.com/owmo-studio/engine/issues/32)). The public API stays the same. Non-finite numeric seeds now throw, matching Engine configuration.
- **Existing artwork:** pin 1.0.0 or preserve its generator in the project before upgrading. This also applies to hash seeds. See [seeded randomness](docs/random.md).

### Fixed simulation steps

- Add an optional [`fixedUpdate` entity hook](docs/interactive-rendering.md#fixed-simulation-steps) before `update`. Set `fixedRate` to choose simulation steps per second (default 60) and `maxFixedSteps` to cap realtime catch-up per draw (default 5). Applications without the hook need no changes.
- [Offline rendering](docs/static-rendering.md#fast-forwarding-a-simulation) replays the simulation from the initial state to the requested frame before the first sample. Extra samples do not advance it. An active simulation requires a nonnegative frame. Use `onReplayProgress` to report completed steps.

## 1.0.0 (2026-12-04)

### Migrating from 0.8.0

- **Engine state.** Move reads of `engine.seed`, `engine.resolution`, and `engine.isFullscreen()` to `engine.state.seed`, `engine.state.resolution`, and `engine.state.isFullscreen`. The read-only state also exposes `phase`, `renderMethod`, and `isHeadless`. A retained state reference reflects later changes.
- **Configuration.** Set render options at initialization. The resolved `engine.config` is read-only. Engine validates the options in `init()` and the URL’s `config` object independently before applying URL overrides. Unknown keys and invalid values in either source reject initialization. Move application-specific settings out of `engine.config.userConfig` and read custom URL parameters in your application. See the [configuration reference](docs/configuration.md).
- **Randomness.** Use `new Random({seed})` for a reproducible sequence or `new Random({})` for a generated seed. Engine supports one generator, `sfc32`. Remove the `prng` option, including an explicit `prng: 'sfc32'`. The `sfc64` and `sfc128` implementations and the `PRNG_TYPE` and `PRNG` exports have been removed.
- **Saved seeds.** `Random.generateHashSeed()` now returns 64 lowercase hexadecimal digits without a prefix. Engine and `Random` use this format when generating their own seeds. Existing `sfc32` sequences replay with the exact original value and type. Keep any leading zeros and `0x` in an archived seed string.
- **Input.** Bind physical keys using `KeyboardEvent.code`, with `down`, `up`, or `hold` as the action. Migrate `a` to `KeyA`, `1` to `Digit1`, and `Shift` to `ShiftLeft` or `ShiftRight`. Use `Space` and `Semicolon` for those physical keys across keyboard layouts.
- **Entities.** Replace `entityManager.delist(entity)` with `entityManager.queueDestroy(entity)`. Before `run()`, removal calls the entity’s `destroy()` hook immediately. During a run, Engine processes removals at the start of the next tick. Teardown handles any pending removals.
- **Pipelines.** Build all node links before constructing the pipeline. The pipeline owns its nodes and fixes their membership and links until destruction. Automatic node and pipeline labels now use eight lowercase hexadecimal characters. Give a node an explicit label when reading its output by name. Rename the TypeScript type `PipelieneParams` to `PipelineParams`. Node callbacks receive a parameters object on every invocation.
- **Reporting.** Replace `logRenderInfo` with `engine.reporter = consoleReporter` for console output. Custom reporters can implement `onTickEnd`, `onExportComplete`, or both.

### Rendering

- Offline renders accept `samples: Infinity` in `init()`. Call `finishAndExport()` when the render is ready.
- The console reporter prints FPS on the first completed realtime frame and at most once per second afterward. Offline, it prints the frame and progress for every sample, including unbounded renders. The final line reads `Completed` with the default export hook or `Exported` when an application hook resolves. Custom reporters receive the same distinction in `onExportComplete({durationMs, exported})`.

### Fixes

- Canvas sizing checks both drawing-buffer dimensions before assigning either axis. Offline frame zero has a timestamp of exactly zero, and initialization rejects timestamps that overflow.
- Failed node construction leaves its label and links available for a retry. Repeated destruction preserves a replacement node’s label. Destroyed nodes cannot be linked or added to a pipeline.
- Unbinding or destroying an input handler clears held and deferred binding state. A destroyed handler rejects new bindings, and click bindings work in browsers without `PointerEvent`.
- Removing a `NaN` record from a registrar preserves neighboring records.

## 0.8.0 (2026-12-02)

### Added

- `finishAndExport()` completes a frame and exports it once.
- Offline rendering accepts fractional framerates.

### Fixed

- Shutdown cancels queued frames, preserves in-flight exports, and runs registered destructors on completion or failure.
- Retained canvases keep their page layout and custom CSS after export.
- Exact sizing preserves requested pixels. Resizing skips unchanged canvas dimensions.
- Offline renders keep their initial drawing-buffer size through export when the window resizes.
- Offline initialization rejects invalid sample counts and framerates.
- Held keys release on keyup or focus loss.
- Realtime FPS uses each engine's last 60 frame durations.

### Maintenance

- Updated build and test dependencies to address security advisories.
- Added CPU-only regression coverage for rendering, teardown, and keyboard input.
