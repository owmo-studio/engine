import {Node} from '../src/workflow/node';
import {Pipeline} from '../src/workflow/pipeline';

const callback = () => ({});

describe('Pipeline', () => {
    test('automatic pipeline labels skip names already used by live pipelines', () => {
        const named = new Pipeline({label: 'deadbeef', nodes: [new Node({label: 'first', callback})]});
        const second = new Node({label: 'second', callback});
        const third = new Node({label: 'third', callback});
        const draw = jest.spyOn(crypto, 'getRandomValues')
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
        const links = side === 'parents' ? child.parents : parent.children;
        links.push(side === 'parents' ? parent : child);
        expect(() => new Pipeline({nodes: [parent, child]})).toThrow(/broken .* connection/);
        links.pop();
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
        const expected = shape === 'rootless' ? /No exec/ : /Loop detected/;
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
