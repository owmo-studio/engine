# Changelog

## Unreleased

- Added read-only `engine.state` with `isHeadless`, `isFullscreen`, `phase`, `renderMethod`, `seed`, and `resolution`. Move reads of `engine.seed`, `engine.resolution`, and `engine.isFullscreen()` to the corresponding state properties. A retained state reference reflects later changes.
- The resolved `engine.config` is read-only. Offline renders can set `samples: Infinity` at initialization and call `finishAndExport()` when ready.
- Replaced `logRenderInfo` with an optional reporter. Assign `engine.reporter = consoleReporter` for console output, or assign a reporter with `onTickEnd` and/or `onExportComplete` callbacks.
- Removed `engine.config.userConfig`. Unknown properties in `init()` and in the URL’s `config` object now fail validation. Move artwork settings into artwork code or ordinary URL parameters.
- Automatic node and pipeline labels now use eight random lowercase hexadecimal characters. Use explicit node labels for pipeline output keys that need to stay stable across runs.
- Replaced `entityManager.delist(entity)` with `queueDestroy(entity)`. Before `run()`, removal calls the entity’s `destroy()` hook immediately. During a run it queues cleanup for the next tick. Shutdown handles any pending removals.
- Keyboard bindings use physical `KeyboardEvent.code` values. Migrate `a` to `KeyA`, `1` to `Digit1`, and `Shift` to `ShiftLeft` or `ShiftRight`. `Space` and `Semicolon` now fire across layouts.
- Removed the `prng` option and its `PRNG_TYPE` selector type. Supplying `prng` now throws, including an explicit `prng: 'sfc32'`. Use `new Random({seed})` for the existing seeded sequence or `new Random({})` to generate a seed.
- Renamed the exported `PipelieneParams` type to `PipelineParams` and removed the unused public `PRNG` interface.
- TypeScript bindings accept the supported key actions (`down`, `up`, `hold`). Node callbacks receive a parameters object on every invocation.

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
