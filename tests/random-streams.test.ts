import {createHash} from 'node:crypto';
import {Random, type Seed} from '../src';
import {Xoshiro128StarStar} from '../src/stochastic/prng';

const hash = '0x6c0827efe6858a70bd1fcdbafc489156ebf3f1129de0e66d40373821387047c9';
const palette = ['a', 'b', 'c'] as const;

function words(random: Random) {
    return Array.from({length: 4}, () => random.uniform() * 0x100000000);
}

function legacy(random: Random) {
    return [random.dec(), random.inc(), random.num(-8.2, 9.4), random.adj(0.1, 0.2), random.int(1, 100), random.bool(0.33), random.pick(palette), random.dec()];
}

function preferred(random: Random) {
    return [
        random.uniform(),
        random.uniform({inclusive: true}),
        random.distribution.uniform(-8.2, 9.4),
        random.jitter(0.1, 0.2),
        random.integer(1, 100),
        random.chance(0.33),
        random.selection.pick(palette),
        random.uniform(),
    ];
}

describe('Random compatibility', () => {
    test.each([
        [42, [0.6701745335012674, 0.7623538383660731, 3.7807978615164775, 0.10507855825126172, 53, false, 'b', 0.7265684842132032]],
        ['42', [0.33329923544079065, 0.6337610899083691, 1.7966611448675405, -0.036007201485335844, 36, false, 'c', 0.5092521102633327]],
        [hash, [0.22158541064709425, 0.7504786662176435, -0.6154651936143622, 0.05349958473816516, 19, false, 'b', 0.564087048638612]],
    ] as const)('matches the exact 1.1.0 mixed sequence for %p', (seed, expected) => {
        expect(legacy(new Random({seed}))).toEqual(expected);
        expect(preferred(new Random({seed}))).toEqual(expected);
    });

    test.each([0, -0.25, 42, '42', '0042', '', hash, '🌊'])('interchanges old and new names without shifting stream %p', seed => {
        const a = new Random({seed});
        const b = new Random({seed});
        for (let i = 0; i < 128; i++) {
            expect(preferred(a)).toEqual(legacy(b));
            expect(a.chance()).toBe(b.bool(0.5));
            expect(a.uniform(70)).toBe(b.num(0, 70));
            expect(a.distribution.uniform(70, {inclusive: true})).toBe(b.inc() * 70);
            expect(a.uniform()).toBe(b.dec());
        }
        expect(words(a)).toEqual(words(b));
    });

    test.each([0, 1, 0xfffffffe, 0xffffffff])('uses one word and the correct endpoint scaling for %p', word => {
        const random = new Random({seed: 42});
        const next = jest.spyOn(Xoshiro128StarStar.prototype, 'next').mockReturnValue(word);
        try {
            const exclusive = word / 0x100000000;
            const inclusive = word / 0xffffffff;
            expect(random.uniform()).toBe(exclusive);
            expect(random.uniform({inclusive: true})).toBe(inclusive);
            expect(random.uniform(10)).toBe(10 * exclusive);
            expect(random.distribution.uniform(10, {inclusive: true})).toBe(10 * inclusive);
            expect(random.uniform(-1, 3, {inclusive: false})).toBe(-1 + 4 * exclusive);
            expect(random.uniform(-1, 3, {inclusive: true})).toBe(-1 + 4 * inclusive);
            expect(random.integer(1, 6)).toBe(word < 2 ? 1 : 6);
            expect(random.chance(0)).toBe(false);
            expect(random.chance(1)).toBe(true);
            expect(next).toHaveBeenCalledTimes(9);
        } finally {
            next.mockRestore();
        }
    });

    test('defaults chance to a strict half and preserves singleton draws', () => {
        const random = new Random({seed: 0});
        const draw = jest.spyOn(random, 'dec').mockReturnValue(0.5);
        expect(random.chance()).toBe(false);
        expect(random.uniform(2, 2)).toBe(2);
        expect(random.integer(5, 5)).toBe(5);
        expect(random.jitter(5, 0)).toBe(5);
        expect(random.selection.pick(['only'])).toBe('only');
        expect(draw).toHaveBeenCalledTimes(5);
    });

    test('respects the largest singleton integer bound without changing the legacy sequence', () => {
        const max = Number.MAX_SAFE_INTEGER;
        const random = new Random({seed: 42});
        const legacy = new Random({seed: 42});
        expect(random.integer(max, max)).toBe(max);
        expect(legacy.int(max, max)).toBe(max + 1);
        expect(words(random)).toEqual(words(legacy));
    });

    test('rejects invalid integer bounds and probabilities before drawing', () => {
        const random = new Random({seed: 0});
        for (const bad of [NaN, Infinity, -Infinity, -1, 2]) expect(() => random.chance(bad)).toThrow();
        for (const bad of [NaN, Infinity, -Infinity, 0.5, 3]) expect(() => random.integer(bad, 2)).toThrow();
        expect(words(random)).toEqual(words(new Random({seed: 0})));
    });

    test('legacy methods keep their original argument handling separately from the new overloads', () => {
        const random = new Random({seed: 42});
        const reference = new Random({seed: 42});
        expect(random.int(1.2, 2.1)).toBe(Math.floor(1.2 + reference.dec() * (2.1 - 1.2 + 1)));
        expect(random.bool(NaN)).toBe(false);
        reference.dec();
        // @ts-expect-error A missing bound in legacy JavaScript is not the new single-argument overload.
        expect(random.num(10)).toBeNaN();
        reference.dec();
        expect(words(random)).toEqual(words(reference));
    });
});

describe('Named random streams', () => {
    test.each([
        [42, ['style'], [3384349386, 954564963, 769012614, 1644768506]],
        ['42', ['style'], [566712423, 4019683261, 3175271050, 192358154]],
        [hash, ['style'], [2741625013, 909521796, 2546889841, 4248480030]],
        [42, ['style', 'palette'], [4164607608, 3440477908, 3251080667, 207179003]],
        ['é🌐', ['layout/1', 'e\u0301🪶'], [3878426771, 121456515, 4232335859, 2642390422]],
    ] as const)('pins the fork encoding for %p at %p', (seed, path, expected) => {
        let stream = new Random({seed});
        for (const name of path) stream = stream.fork(name);
        expect(words(stream)).toEqual(expected);
    });

    test('uses exact names and path boundaries rather than a delimiter or a shared child seed', () => {
        const root = new Random({seed: 42});
        const streams = [
            root,
            root.fork(''),
            root.fork('a/b'),
            root.fork('a').fork('b'),
            root.fork('a').fork('B'),
            root.fork('other').fork('b'),
            root.fork('b'),
            root.fork('b').fork('a'),
            root.fork('é'),
            root.fork('e\u0301'),
            root.fork('style'),
            new Random({seed: 'f1:[42,"style"]'}),
        ];
        expect(new Set(streams.map(stream => words(stream).join())).size).toBe(streams.length);
        for (const invalid of [null, undefined, false, 0, {}]) {
            // @ts-expect-error Non-string names must not be coerced for JavaScript callers.
            expect(() => root.fork(invalid)).toThrow(/string/);
        }
    });

    test('parent draws, branch order, and 10,000 unrelated draws cannot affect any other path', () => {
        const root = new Random({seed: hash});
        const reference = new Random({seed: hash});
        const texture = root.fork('texture');
        const style = root.fork('style');
        const first = style.fork('color');
        const otherStyle = reference.fork('style');
        for (let i = 0; i < 10000; i++) texture.dec();
        root.fork('extra');
        expect(words(root)).toEqual(words(reference));
        expect(words(style)).toEqual(words(otherStyle));
        expect(words(texture)).not.toEqual(words(reference.fork('texture')));
        const fresh = root.fork('style').fork('color');
        expect(first).not.toBe(fresh);
        expect(words(first)).toEqual(words(fresh));
        expect(words(style.fork('color'))).toEqual(words(otherStyle.fork('color')));
        expect(words(first)).toEqual(words(fresh));
    });

    test('resolves an automatic seed once, including for nested forks', () => {
        const generate = jest.spyOn(Random, 'generateHashSeed').mockReturnValue(hash);
        try {
            const root = new Random({});
            expect(words(root.fork('a').fork('b'))).toEqual(words(new Random({seed: hash}).fork('a').fork('b')));
            expect(words(root.fork('a'))).toEqual(words(root.fork('a')));
            expect(generate).toHaveBeenCalledTimes(1);
        } finally {
            generate.mockRestore();
        }
    });
});

function artworkDecisions(seed: Seed, extraTextureDraws = 0) {
    const root = new Random({seed});
    const layout = root.fork('layout');
    const style = root.fork('style');
    const texture = style.fork('texture');
    const shapes = layout.selection.bag(['square', 'circle', 'triangle']);
    const palette = style.selection.weightedBag([
        {value: 'ochre', count: 3},
        {value: 'blue', count: 1},
    ]);
    const passes = root.selection.shuffle(['shadow', 'ink', 'paper']);
    const marks = Array.from({length: 40}, () => {
        for (let i = 0; i < extraTextureDraws; i++) texture.uniform();
        return {
            x: layout.distribution.normal(200, 42),
            y: layout.distribution.triangular(0, 400, 200),
            shape: shapes.draw(),
            color: palette.draw(),
            size: style.distribution.power(1, 100, 2.75),
            halo: style.chance() ? style.distribution.exponential(2) : 0,
            angle: root.jitter(0, 0.1),
        };
    });
    return {passes, marks};
}

test('curated artworks reproduce exactly in another order, without ambient randomness or cross-fork drift', () => {
    const ambient = jest.spyOn(Math, 'random').mockImplementation(() => {
        throw new Error('Unseeded draw');
    });
    try {
        const seeds = [0, 42, '42', '0042', hash, 'é🌐'];
        const original = new Map(seeds.map(seed => [seed, artworkDecisions(seed)]));
        const fingerprint = createHash('sha256')
            .update(JSON.stringify([...original]))
            .digest('hex');
        expect(fingerprint).toBe('035e2c1183814605a8ce11f55bfc78e14ea670526abcd48eb582813d1ef0f7f7');
        for (const seed of seeds.reverse()) {
            expect(artworkDecisions(seed)).toEqual(original.get(seed));
            expect(artworkDecisions(seed, 100)).toEqual(original.get(seed));
        }
        expect(original.get('42')).not.toEqual(original.get(42));
    } finally {
        ambient.mockRestore();
    }
});
