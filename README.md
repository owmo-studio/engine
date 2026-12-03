# @owmo/engine

A TypeScript framework for browser-based artwork. Use it to render a still at a fixed size, drive an interactive canvas, or connect a series of drawing passes into a pipeline. The artwork supplies the Canvas 2D or WebGL drawing code.

## Install

```sh
npm install @owmo/engine
```

Start with [Rendering a still](docs/static-rendering.md) or [Interactive rendering](docs/interactive-rendering.md). For multi-pass artwork, see [Nodes and pipelines](docs/pipelines.md).

## Develop

From a checkout, run `npm ci` to install the locked dependencies. Use `npm run dev` to rebuild the engine while editing, `npm test` to run Jest, and `npm run build` to test and build the JavaScript bundles and TypeScript declarations.

The engine is developed for my personal art practice. The current 0.x series may introduce breaking changes between minor versions. [OWMO Studio](https://www.owmo.studio/)

## Releases and license

[Packaging and archiving](docs/releases.md) covers testing a local build and keeping a copy with an artwork. See the [changelog](CHANGELOG.md) for version history.

[ISC License](LICENSE.md) © Owen Moore | OWMO Studio LTD
