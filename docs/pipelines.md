# Nodes and pipelines

Use a pipeline when a drawing pass needs another pass’s output. A node can return an object containing a texture, a measurement, or settings for the next pass. A child runs once all of its parents have executed.

This example draws a centered square. It assumes an initialized engine and a Canvas 2D context named `ctx`.

```js
import {Node, Pipeline} from '@owmo/engine';

const layout = new Node({
    label: 'layout',
    callback: ({resolution}) => ({
        size: Math.min(resolution.width, resolution.height) / 2,
    }),
});
const draw = new Node({
    label: 'draw',
    parents: [layout],
    callback: ({size, resolution}) => {
        ctx.fillStyle = '#e6a55a';
        ctx.fillRect((resolution.width - size) / 2, (resolution.height - size) / 2, size, size);
    },
});

const pipeline = new Pipeline({nodes: [layout, draw]});
engine.entityManager.register({
    execute(frameData) {
        pipeline.reset();
        pipeline.execute(frameData);
    },
    destroy() {
        pipeline.destroy();
    },
});
```

Include every connected node in the constructor. A node belongs to one pipeline. A graph may have several independent roots or branches that meet again. Build the links before constructing the pipeline so it can validate them.

Omit `label` on a node or pipeline to generate eight lowercase hexadecimal characters independently of the artwork’s random sequence. Generated node labels avoid live node labels, and generated pipeline labels avoid live pipeline labels. Use `pipeline.outputs[node.label]` for lookup, or supply an explicit node label for a key that stays stable across runs.

Pipeline globals and frame data are available to each callback. Parent outputs are merged over them, in parent order. Give outputs distinct property names when joining passes. After execution, `pipeline.outputs.layout` holds the object returned by the layout pass.

A pipeline executes once per reset. Reset it before each new realtime frame or offline sample that needs fresh results. Destroying the pipeline releases its nodes and their links. Release any WebGL resources created by the artwork in its own teardown.
