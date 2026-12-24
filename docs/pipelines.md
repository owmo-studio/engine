# Nodes and pipelines

A node runs a synchronous callback and can return values for its children. A pipeline connects those callbacks into a graph. In this Canvas 2D example, one layout calculation supplies the bounds of a square to two passes. One builds its path, the other positions its gradient, and the draw pass uses both.

```mermaid
flowchart LR
    layout -->|bounds| shape
    layout -->|bounds| fill
    shape -->|path| draw
    fill -->|gradient| draw
```

## Build the graph

```js
import {Engine, Node, Pipeline} from '@owmo/engine';

const engine = new Engine();
await engine.init({renderMethod: 'offline', keepCanvasOnDestroy: true});
const ctx = engine.canvas.getContext('2d');

const layout = new Node({
    label: 'layout',
    callback: ({resolution: {width, height}}) => {
        const size = Math.min(width, height) / 2;
        return {bounds: {x: (width - size) / 2, y: (height - size) / 2, size}};
    },
});

const shape = new Node({
    label: 'shape',
    parents: [layout],
    callback: ({bounds: {x, y, size}}) => {
        const path = new Path2D();
        path.rect(x, y, size, size);
        return {path};
    },
});

const fill = new Node({
    label: 'fill',
    parents: [layout],
    callback: ({bounds: {x, y, size}}) => {
        const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
        gradient.addColorStop(0, '#e6a55a');
        gradient.addColorStop(1, '#593fa4');
        return {gradient};
    },
});

const draw = new Node({
    label: 'draw',
    parents: [shape, fill],
    callback: ({path, gradient}) => {
        ctx.fillStyle = gradient;
        ctx.fill(path);
    },
});

const pipeline = new Pipeline({nodes: [layout, shape, fill, draw]});
```

## Follow the outputs

When your application calls `pipeline.execute(frameData)`, `layout` reads the current resolution. For a 400 × 300 drawing buffer it returns `{bounds: {x: 125, y: 75, size: 150}}`. Both `shape` and `fill` receive those same bounds.

The `parents: [shape, fill]` declaration makes `draw` wait until both callbacks have returned. It then runs once with `path` from `shape` and `gradient` from `fill`. Only direct parents contribute their outputs to a callback. If `draw` also needs `bounds`, include `layout` in its parents.

Each callback starts with the pipeline’s `globals`. Frame data passed to `execute()` is merged over those values, followed by each parent’s output in the order listed in `parents`. Later values win when names overlap. Returning distinct names such as `path` and `gradient` lets a child use both.

## Execute and reset

Register an entity to run the pipeline as part of the engine’s draw phase. Add this after constructing the pipeline above.

```js
engine.entityManager.register({
    execute(frameData) {
        pipeline.reset();
        pipeline.execute(frameData);
    },
    destroy() {
        pipeline.destroy();
    },
});

await engine.run();
```

A new pipeline is ready for its first execution. After a successful run, calling `execute()` again leaves the previous results in place. You can read them by node label, for example `pipeline.outputs.layout.bounds`. Call `reset()` when you want a fresh result. It clears the outputs and marks every node ready to run again. The example resets at the start of the draw hook so the same pattern works for each realtime frame or offline sample.

If a callback throws, `execute()` passes the error to the caller, `pipeline.hasExecuted` stays false and `pipeline.outputs` stays empty. Call `reset()` before retrying. Otherwise `execute()` throws without running any callbacks. Resetting reruns the whole graph on the next execution; it does not undo any drawing or other side effects from the failed attempt.

## What is fixed after construction?

Build the links first, then pass every connected node to the pipeline once. A pipeline can have several roots, branches, and joins. Construction rejects cycles and links to nodes outside the supplied list.

Once constructed, the pipeline owns its nodes. Its membership and links are fixed for its lifetime. You can inspect `pipeline.nodes`, `node.parents`, and `node.children` as read-only lists. Editing the array originally passed to the constructor leaves the pipeline intact. To build a second pipeline, give it its own nodes.

Node labels are read-only and unique among live nodes. Use explicit labels for outputs your application looks up by name. Nodes and pipelines with no explicit label receive eight hexadecimal characters generated independently of your application’s random sequence.

The entity’s `destroy()` hook above calls `pipeline.destroy()`, which destroys all member nodes, releases their labels and links, and clears the outputs. A destroyed pipeline ignores subsequent execution and reset calls. Your application owns any graphics resources its passes create and can release them in the same teardown hook. To remove the entity itself, see [Remove an entity or end the render](interactive-rendering.md#remove-an-entity-or-end-the-render).
