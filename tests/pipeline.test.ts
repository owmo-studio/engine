import {Node} from '../src/workflow/node';
import {Pipeline} from '../src/workflow/pipeline';

const callback = () => ({});

describe('Pipeline', () => {
    test('automatic pipeline labels skip names already used by live pipelines', () => {
        const named = new Pipeline({label: 'deadbeef', nodes: [new Node({label: 'first', callback})]});
        const second = new Node({label: 'second', callback});
        const third = new Node({label: 'third', callback});
        const draw = jest
            .spyOn(crypto, 'getRandomValues')
            .mockReturnValueOnce(Uint32Array.of(0xdeadbeef))
            .mockReturnValueOnce(Uint32Array.of(0xabc))
            .mockReturnValueOnce(Uint32Array.of(0xabc))
            .mockReturnValueOnce(Uint32Array.of(0xdef));
        try {
            const a = new Pipeline({nodes: [second]});
            const b = new Pipeline({nodes: [third]});
            expect(a.label).toBe('00000abc');
            expect(b.label).toBe('00000def');
            a.destroy();
            b.destroy();
        } finally {
            draw.mockRestore();
            named.destroy();
        }
    });

    test('requires at least one node and rejects repeated nodes', () => {
        const node = new Node({callback});
        expect(() => new Pipeline({nodes: []})).toThrow(/At least one Node/);
        expect(() => new Pipeline({nodes: [node, node]})).toThrow(/duplicate Nodes/);
        node.destroy();
    });

    test('keeps the validated node list read-only and independent of the constructor array', () => {
        const node = new Node({callback});
        const nodes = [node];
        const pipeline = new Pipeline({nodes});
        try {
            nodes.pop();
            expect(Object.isFrozen(pipeline.nodes)).toBe(true);
            expect(Reflect.set(pipeline.nodes, 'length', 0)).toBe(false);
            expect(pipeline.nodes).toEqual([node]);
            pipeline.execute();
            expect(node.hasExecuted).toBe(true);
        } finally {
            pipeline.destroy();
        }
        expect(pipeline.nodes).toHaveLength(0);
    });

    test('rejects missing parents and children', () => {
        const parent = new Node({callback});
        const child = new Node({callback, parents: [parent]});
        expect(() => new Pipeline({nodes: [parent]})).toThrow(`Node ${child.label} was not provided`);
        expect(() => new Pipeline({nodes: [child]})).toThrow(`Node ${parent.label} was not provided`);
        parent.destroy();
        child.destroy();
    });

    test.each(['parents', 'children'] as const)('rejects a one-sided link in the %s list', side => {
        const parent = new Node({callback});
        const child = new Node({callback});
        const links = side === 'parents' ? jest.spyOn(child, 'parents', 'get') : jest.spyOn(parent, 'children', 'get');
        links.mockReturnValue([side === 'parents' ? parent : child]);
        expect(() => new Pipeline({nodes: [parent, child]})).toThrow(/broken .* connection/);
        links.mockRestore();
        parent.destroy();
        child.destroy();
    });

    test.each(['rootless', 'reachable', 'disconnected'])('rejects a %s cycle at construction', shape => {
        const a = new Node({callback});
        const b = new Node({callback, parents: [a]});
        b.linkChild(a);
        const nodes = [a, b];
        if (shape !== 'rootless') {
            const root = new Node({callback});
            if (shape === 'reachable') root.linkChild(a);
            nodes.unshift(root);
        }
        const expected = shape === 'rootless' ? /at least one root node/ : /Loop detected/;
        expect(() => new Pipeline({nodes})).toThrow(expected);
        for (const node of nodes) node.destroy();
    });

    test('independent pipelines can coexist but cannot share a node', () => {
        const first = new Node({callback});
        const pipeline = new Pipeline({nodes: [first]});
        expect(() => new Pipeline({nodes: [first]})).toThrow(/single Pipeline/);
        const other = new Pipeline({nodes: [new Node({callback})]});
        pipeline.destroy();
        other.destroy();
    });

    test('a constructed pipeline protects both ends of its links until teardown', () => {
        const root = new Node({callback});
        const leaf = new Node({callback, parents: [root]});
        const outside = new Node({callback: jest.fn()});
        const pipeline = new Pipeline({nodes: [root, leaf]});
        try {
            for (const change of ['linkChild', 'linkParent', 'unlinkChild', 'unlinkParent'] as const) {
                expect(() => root[change](outside)).toThrow(/owned by a pipeline/);
                expect(() => outside[change](leaf)).toThrow(/owned by a pipeline/);
            }
            expect(() => root.unlinkChild(leaf)).toThrow(/owned by a pipeline/);
            expect(() => leaf.unlinkParent(root)).toThrow(/owned by a pipeline/);
            expect(() => root.destroy()).toThrow(/destroy the pipeline/);
            expect(Reflect.set(root.children, 0, outside)).toBe(false);
            expect(Reflect.set(leaf.parents, 'length', 0)).toBe(false);
            pipeline.execute();
            expect(leaf.hasExecuted).toBe(true);
            expect(outside.hasExecuted).toBe(false);
            pipeline.reset();
            pipeline.execute();
            expect(leaf.hasExecuted).toBe(true);
        } finally {
            pipeline.destroy();
            outside.destroy();
        }
        expect(root.children).toHaveLength(0);
        expect(leaf.parents).toHaveLength(0);
    });

    test('rejects a destroyed node without claiming the live replacement with the same label', () => {
        const original = new Node({label: 'stage', callback});
        original.destroy();
        const replacement = new Node({label: 'stage', callback: () => ({drawn: true})});
        expect(() => new Pipeline({nodes: [replacement, original]})).toThrow(/destroyed node/i);

        const pipeline = new Pipeline({nodes: [replacement]});
        pipeline.execute();
        expect(pipeline.outputs.stage).toEqual({drawn: true});
        pipeline.destroy();
    });

    test('failed construction leaves standalone nodes editable and labels available', () => {
        const member = new Node({callback});
        const pipeline = new Pipeline({nodes: [member]});
        const outside = new Node({callback});
        try {
            expect(() => new Pipeline({nodes: [outside, member]})).toThrow(/single Pipeline/);
            expect(() => new Node({label: 'retry-link', parents: [outside], children: [member], callback})).toThrow(/owned by a pipeline/);
            expect(outside.children).toHaveLength(0);
            const retry = new Node({label: 'retry-link', parents: [outside], callback});
            expect(retry.parents).toEqual([outside]);
            retry.destroy();
        } finally {
            pipeline.destroy();
            outside.destroy();
        }
    });

    test('stays empty if the render loop calls it after destruction', () => {
        const draw = jest.fn(() => ({pixel: 1}));
        const pipeline = new Pipeline({nodes: [new Node({callback: draw})]});
        pipeline.execute();
        pipeline.destroy();
        const outputs = pipeline.outputs;

        pipeline.reset();
        pipeline.execute();
        expect(draw).toHaveBeenCalledTimes(1);
        expect(pipeline.hasExecuted).toBe(false);
        expect(pipeline.nodes).toHaveLength(0);
        expect(pipeline.outputs).toEqual({});
        pipeline.destroy();
        expect(pipeline.outputs).toBe(outputs);
    });

    test('executes every component once per reset and collects outputs by label', () => {
        const globals = {exposure: 2};
        const source = new Node({label: 'source', callback: params => ({gain: params.exposure})});
        const draw = new Node({label: 'draw', parents: [source], callback: params => ({pixel: params.gain * 4})});
        const separate = new Node({label: 'separate', callback: () => null});
        const pipeline = new Pipeline({nodes: [draw, separate, source], globals});
        const executeSource = jest.spyOn(source, 'execute');
        const outputs = {source: {gain: 2}, draw: {pixel: 8}, separate: {}};

        expect(pipeline.globals).toEqual(globals);
        expect(pipeline.outputs).toEqual({});
        pipeline.execute();
        expect(pipeline.hasExecuted).toBe(true);
        expect(pipeline.outputs).toEqual(outputs);
        expect(separate.hasExecuted).toBe(true);
        pipeline.execute();
        expect(executeSource).toHaveBeenCalledTimes(1);
        pipeline.reset();
        expect(pipeline.hasExecuted).toBe(false);
        expect(pipeline.outputs).toEqual({});
        for (const node of pipeline.nodes) expect(node.hasExecuted).toBe(false);
        pipeline.execute();
        expect(executeSource).toHaveBeenCalledTimes(2);
        expect(pipeline.outputs).toEqual(outputs);

        pipeline.destroy();
        expect(pipeline.nodes).toHaveLength(0);
        expect(pipeline.outputs).toEqual({});
        expect(source.children).toHaveLength(0);
        expect(draw.parents).toHaveLength(0);
        for (const node of [source, draw, separate]) {
            expect(node.hasExecuted).toBe(false);
            expect(node.output).toEqual({});
        }
    });
});
