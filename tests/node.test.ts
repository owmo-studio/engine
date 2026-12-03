import {Node} from '../src/workflow/node';
import {Random} from '../src/stochastic/random';

const callback = () => ({});

describe('Node', () => {
    test('assigns distinct default labels and rejects a duplicate explicit label', () => {
        const first = new Node({callback});
        const second = new Node({callback});
        expect(first.label).toMatch(/^[0-9a-f]{8}$/);
        expect(second.label).not.toBe(first.label);
        expect(() => new Node({label: first.label, callback})).toThrow(/unique label/);
        first.destroy();
        second.destroy();
    });

    test('retries a generated label already held by an explicitly named node', () => {
        const named = new Node({label: 'deadbeef', callback});
        const draw = jest.spyOn(crypto, 'getRandomValues').mockReturnValueOnce(Uint32Array.of(0xdeadbeef)).mockReturnValueOnce(Uint32Array.of(0xabc));
        try {
            const generated = new Node({callback});
            expect(generated.label).toBe('00000abc');
            expect(() => new Node({label: named.label, callback})).toThrow(/unique label/);
            generated.destroy();
        } finally {
            draw.mockRestore();
            named.destroy();
        }
    });

    test('generating node labels consumes no artwork random draws', () => {
        const baseline = new Random({seed: 'artwork'});
        const expected = Array.from({length: 8}, () => baseline.dec());
        const artwork = new Random({seed: 'artwork'});
        const mathRandom = jest.spyOn(Math, 'random');
        try {
            const actual = expected.map(() => {
                const node = new Node({callback});
                node.destroy();
                return artwork.dec();
            });
            expect(actual).toEqual(expected);
            expect(mathRandom).not.toHaveBeenCalled();
        } finally {
            mathRandom.mockRestore();
        }
    });

    test.each(['parent', 'child'] as const)('a duplicate %s leaves the graph and label available for retry', duplicate => {
        const parent = new Node({callback});
        const child = new Node({parents: [parent], callback});
        const label = `retry-${duplicate}`;
        const parents = duplicate === 'parent' ? [parent, parent] : [parent];
        const children = duplicate === 'child' ? [child, child] : [child];

        expect(() => new Node({label, parents, children, callback})).toThrow(`same ${duplicate} twice`);
        expect(parent.children).toEqual([child]);
        expect(child.parents).toEqual([parent]);

        const retry = new Node({label, parents: [parent], children: [child], callback});
        expect(parent.children).toEqual([child, retry]);
        expect(child.parents).toEqual([parent, retry]);
        for (const node of [retry, child, parent]) node.destroy();
    });

    test.each(['Parent', 'Child'] as const)('link%s and its inverse keep both sides in sync', direction => {
        const node = new Node({callback});
        const other = new Node({callback});
        const link = direction === 'Parent' ? node.linkParent.bind(node) : node.linkChild.bind(node);
        const unlink = direction === 'Parent' ? node.unlinkParent.bind(node) : node.unlinkChild.bind(node);
        const [parent, child] = direction === 'Parent' ? [other, node] : [node, other];

        expect(() => link(node)).toThrow(/linked to themselves/);
        link(other);
        expect(parent.children).toEqual([child]);
        expect(child.parents).toEqual([parent]);
        expect(() => link(other)).toThrow(/Linking/);
        unlink(other);
        expect(parent.children).toHaveLength(0);
        expect(child.parents).toHaveLength(0);
        expect(() => unlink(other)).toThrow(/Unlinking/);
        link(other);
        expect(parent.isParentOf(child)).toBe(true);
        expect(child.isChildOf(parent)).toBe(true);
        node.destroy();
        other.destroy();
    });

    test('children wait for all parents and receive their outputs and the supplied globals', () => {
        const left = new Node({callback: () => ({left: 1})});
        const right = new Node({callback: () => ({right: 2})});
        const leaf = new Node({callback});
        const collect = jest.fn(params => ({...params}));
        const join = new Node({parents: [left, right], children: [leaf], callback: collect});
        const globals = {frame: 3};

        join.execute(globals);
        left.execute(globals);
        expect(collect).not.toHaveBeenCalled();
        expect(leaf.hasExecuted).toBe(false);
        right.execute(globals);
        expect(collect).toHaveBeenCalledTimes(1);
        expect(join.output).toEqual({left: 1, right: 2, frame: 3});
        expect(leaf.hasExecuted).toBe(true);
        for (const node of [left, right, join, leaf]) node.destroy();
    });

    test('executes once per reset and clears the previous output', () => {
        const run = jest.fn().mockReturnValueOnce({pass: 1}).mockReturnValueOnce({pass: 2});
        const node = new Node({callback: run});
        expect(node.hasExecuted).toBe(false);
        node.execute({});
        node.execute({});
        expect(run).toHaveBeenCalledTimes(1);
        expect(node.output).toEqual({pass: 1});
        node.reset();
        expect(node.hasExecuted).toBe(false);
        expect(node.output).toEqual({});
        node.execute({});
        expect(node.output).toEqual({pass: 2});
        node.destroy();
    });

    test('a shared root executes both branches before their joined child', () => {
        const root = new Node({callback});
        const left = new Node({parents: [root], callback: () => ({left: 1})});
        const right = new Node({parents: [root], callback: () => ({right: 2})});
        const draw = jest.fn();
        const join = new Node({parents: [left, right], callback: draw});
        root.execute({});
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw).toHaveBeenCalledWith({left: 1, right: 2});
        for (const node of [left, right, root, join]) node.destroy();
    });

    test.each([null, undefined])('exposes empty output when a callback returns %p', value => {
        const node = new Node({callback: () => value});
        node.execute({});
        const output = node.output;
        expect(output).toEqual({});
        expect(node.output).toBe(output);
        node.destroy();
    });

    test.each(['linkParent', 'linkChild'] as const)('%s rejects destroyed nodes at either end of the link', link => {
        const destroyed = new Node({callback});
        const live = new Node({callback});
        destroyed.destroy();
        expect(() => live[link](destroyed)).toThrow(/destroyed node/i);
        expect(() => destroyed[link](live)).toThrow(/destroyed node/i);
        expect(live.parents).toEqual([]);
        expect(live.children).toEqual([]);
        live.destroy();
    });

    test.each(['parents', 'children'] as const)('rejects destroyed constructor %s without linking other nodes or reserving a label', side => {
        const live = new Node({callback});
        const destroyed = new Node({callback});
        destroyed.destroy();
        expect(() => new Node({label: 'retry', callback, [side]: [live, destroyed]})).toThrow(/destroyed node/i);
        expect(live.parents).toEqual([]);
        expect(live.children).toEqual([]);
        new Node({label: 'retry', callback}).destroy();
        live.destroy();
    });

    test('destroying an old node twice leaves its replacement in control of the label', () => {
        const params = {label: 'draw', callback};
        const original = new Node(params);
        expect(Reflect.set(original, 'label', 'renamed')).toBe(false);
        expect(original.label).toBe(params.label);
        original.destroy();
        const replacement = new Node(params);

        original.destroy();
        expect(() => new Node(params)).toThrow(/unique label/);

        replacement.destroy();
        const next = new Node(params);
        next.destroy();
    });

    test('destroy detaches every edge when a node has multiple parents and multiple children', () => {
        const parents = [new Node({callback}), new Node({callback})];
        const children = [new Node({callback}), new Node({callback})];
        parents[0].linkChild(children[0]);
        const node = new Node({callback: () => ({drawn: true}), parents, children});
        for (const parent of parents) parent.execute({});
        expect(node.output).toEqual({drawn: true});
        node.destroy();
        expect(node).toMatchObject({parents: [], children: [], hasExecuted: false, output: {}});
        for (const parent of parents) expect(parent.children).not.toContain(node);
        for (const child of children) expect(child.parents).not.toContain(node);
        expect(parents[0].children).toEqual([children[0]]);
        expect(children[0].parents).toEqual([parents[0]]);
        for (const neighbor of [...parents, ...children]) neighbor.destroy();
    });
});
