# @owmo/engine

A browser-based TypeScript engine for still rendering and real-time interactive media. I develop it as part of my art practice at [OWMO Studio](https://www.owmo.studio/).

## Core features

- **Game-like update and draw loop.** Process input, update application state, then draw each frame. Your application supplies the Canvas 2D or WebGL drawing code.
- **[Fixed simulation steps](docs/interactive-rendering.md#fixed-simulation-steps).** Run a simulation independently of the display refresh rate and fast-forward it before sampling an offline frame.
- **Node-based pipelines.** Connect passes into a graph that can branch and rejoin. Each node runs after its dependencies have finished and receives their outputs.
- **Offline rendering.** Render a still at a chosen resolution and frame time, accumulate samples across ticks, and export when the render is ready.
- **[Seeded randomness](docs/random.md).** Fork independent streams for layout and style, shape numeric distributions and select values with weights or exact counts. [Version 1.1.0 changes seeded output](docs/random.md#moving-from-100-to-110).
- **[Pointer input](docs/interactive-rendering.md#pointers).** Read mouse, touch and pen positions in canvas pixels, or bind commands to individual events. Keyboard and click bindings work alongside pointers.

## Install

```sh
npm install @owmo/engine
```

## Examples

- [Render a seeded still](docs/static-rendering.md)
- [Build an interactive canvas](docs/interactive-rendering.md)
- [Connect drawing passes with nodes and pipelines](docs/pipelines.md)

## Develop

- `npm ci` — Install the locked dependencies.
- `npm run dev` — Rebuild the engine as you edit.
- `npm test` — Run the unit tests.
- `npm run build` — Run the tests and build the package.
- `npm pack` — Test and rebuild from source, then create an installable tarball. See the [release checklist](docs/releases.md#publish-a-release).
- `node examples/pointer-lab/serve.mjs` — After building, serve the [pointer lab](docs/interactive-rendering.md#testing-pointer-input) on port 4178 on the local network. Pass a different port as an argument.

## Releases and license

For an archive, keep a copy of the engine package with the project. [GitHub Releases](https://github.com/owmo-studio/engine/releases) · [Archiving a Project](docs/releases.md#archiving-a-project) · [Changelog](CHANGELOG.md)

[ISC License](LICENSE.md) © Owen Moore | OWMO Studio LTD
