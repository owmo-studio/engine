# Changelog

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
