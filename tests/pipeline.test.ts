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

    test.each(['root', 'child'])('a failed %s requires reset before a complete retry', failureAt => {
        const failure = new Error('draw failed');
        const source = jest.fn(() => ({value: 12}));
        const draw = jest.fn(({value}) => ({pixel: value * 2}));
        const fail = () => {
            throw failure;
        };
        if (failureAt === 'root') source.mockImplementationOnce(fail);
        else draw.mockImplementationOnce(fail);
        const root = new Node({label: 'source', callback: source});
        const child = new Node({label: 'draw', parents: [root], callback: draw});
        const pipeline = new Pipeline({nodes: [root, child]});
        try {
            expect(() => pipeline.execute()).toThrow(failure);
            expect(child.hasExecuted).toBe(false);
            expect(() => pipeline.execute()).toThrow(/reset/i);
            expect(() => pipeline.execute()).toThrow(/reset/i);
            expect(source).toHaveBeenCalledTimes(1);
            expect(draw).toHaveBeenCalledTimes(failureAt === 'root' ? 0 : 1);
            expect(pipeline.hasExecuted).toBe(false);
            expect(pipeline.outputs).toEqual({});

            pipeline.reset();
            expect(root.hasExecuted).toBe(false);
            pipeline.execute();
            pipeline.execute();
            expect(source).toHaveBeenCalledTimes(2);
            expect(draw).toHaveBeenCalledTimes(failureAt === 'root' ? 1 : 2);
            expect(pipeline.hasExecuted).toBe(true);
            expect(pipeline.outputs).toEqual({source: {value: 12}, draw: {pixel: 24}});
        } finally {
            pipeline.destroy();
        }
    });

    test('an incomplete graph cannot publish a partial result', () => {
        const root = new Node({callback: () => ({value: 1})});
        root.execute({});
        const child = new Node({label: 'child', parents: [root], callback: params => params});
        const pipeline = new Pipeline({nodes: [root, child]});
        try {
            const outputs = pipeline.outputs;
            expect(() => pipeline.execute()).toThrow(/did not execute node child/);
            expect(outputs).toEqual({});
            expect(pipeline.hasExecuted).toBe(false);
            pipeline.reset();
            pipeline.execute();
            expect(pipeline.outputs.child).toEqual({value: 1});
        } finally {
            pipeline.destroy();
        }
    });

    test.each(['reset', 'execute'] as const)('cannot %s the same pipeline while it is running', action => {
        const callback = jest.fn().mockImplementationOnce(() => pipeline[action]());
        const pipeline = new Pipeline({nodes: [new Node({callback})]});
        try {
            expect(() => pipeline.execute()).toThrow(/running/);
            expect(pipeline.hasExecuted).toBe(false);
            pipeline.reset();
            pipeline.execute();
            expect(pipeline.hasExecuted).toBe(true);
        } finally {
            pipeline.destroy();
        }
    });

    test('destroying a failed pipeline releases its nodes and makes later execution a no-op', () => {
        const node = new Node({
            callback: () => {
                throw new Error('failed');
            },
        });
        const pipeline = new Pipeline({nodes: [node]});
        expect(() => pipeline.execute()).toThrow('failed');
        pipeline.destroy();
        pipeline.execute();
        expect(node.isDestroyed).toBe(true);
        expect(pipeline.hasExecuted).toBe(false);
        expect(pipeline.outputs).toEqual({});
    });

    test('a wide join reads each output once, only after the last parent completes', () => {
        const reads: number[] = [];
        let completed = 0;
        const parents = Array.from(
            {length: 64},
            (_, index) =>
                new Node({
                    callback: () => {
                        completed++;
                        return {
                            get value() {
                                expect(completed).toBe(64);
                                reads.push(index);
                                return index;
                            },
                            ['key' + index]: index,
                        };
                    },
                }),
        );
        const join = new Node({parents, callback: params => params});
        const pipeline = new Pipeline({nodes: [...parents, join], globals: {value: -1, scale: 2}});
        try {
            pipeline.execute();
            pipeline.execute();
            expect(reads).toEqual(parents.map((_, index) => index));
            expect(join.output).toMatchObject({value: 63, key0: 0, key63: 63, scale: 2});
            reads.length = 0;
            completed = 0;
            pipeline.reset();
            pipeline.execute();
            expect(reads).toHaveLength(64);
        } finally {
            pipeline.destroy();
        }
    });

    test('merges parents in declared order even when they finish in reverse', () => {
        const first = new Node({callback: () => ({color: 'red'})});
        const last = new Node({callback: () => ({color: 'green'})});
        const join = new Node({parents: [first, last], callback: params => params});
        const pipeline = new Pipeline({nodes: [last, first, join], globals: {color: 'blue'}});
        try {
            pipeline.execute();
            expect(join.output).toEqual({color: 'green'});
        } finally {
            pipeline.destroy();
        }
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
