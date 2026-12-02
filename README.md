# @owmo/engine

TypeScript framework for constructing canvas-based rendering pipelines; realtime, frames and/or data. The project aims to be suitable for web-based algorithmic art, procedural design, and media rich experiences.

## v0.x.x (Alpha)

Please **DO NOT** use this in a production environment prior to a 1.0 release; there will be breaking changes between minor versions. The package is being developed in service to my personal algorithmic / interactive art practice, and so I make no promises of support. I invite you to visit my studio website and browse the artwork made using this framework:

https://www.owmo.studio/

## Finishing or cancelling a render

After `await engine.init(config)`, call `engine.run()` and keep its promise. An offline run draws every configured sample, awaits `engine.export()`, then destroys its registered entities in reverse registration order.

Offline renders size the canvas during `init()` and keep that drawing-buffer size through export, even if the window resizes. Active entities receive the initialized resolution in their first-frame `resize(resolution)` callback before drawing. Realtime renders also respond to window resize events using the configured fit mode.

- Call `engine.finishAndExport()` during a run to finish the current frame and export once. Between frames it exports the most recently completed frame. If the first frame is still queued, it lets that frame draw. Outside a run the call has no effect.
- Call `engine.shutdown()` to cancel queued rendering or to dispose of an initialized engine before starting a run. A callback already executing gets to return. An export already in progress gets to settle.
- Await the `run()` promise for completion. Successful export and explicit cancellation resolve after cleanup. A processing, export, or cleanup failure rejects. Create a fresh engine for the next render.

After teardown the engine posts a message to `window.parent` with `type: 'status'` and `data` equal to `'done'`, `'cancelled'`, or `'error'`. Errors include a string `message`. Capture the output only on `'done'`. Set `keepCanvasOnDestroy: true` to keep the canvas attached at its final dimensions with the page layout and configured CSS intact. Removing the canvas releases its stylesheet. Initializing another render on the same canvas replaces its previous stylesheet.

## License

ISC @ Owen Moore | OWMO Studio LTD
