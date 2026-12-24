import {Random} from '../src/stochastic/random';

describe('Random', () => {
    test.each(['sfc32', 'sfc64', 'sfc128', undefined])('rejects an explicit prng option (%p)', prng => {
        // @ts-expect-error Exercise an obsolete option supplied by a JavaScript caller.
        expect(() => new Random({seed: 42, prng})).toThrow(/prng/);
    });

    test('requires a single options object', () => {
        // @ts-expect-error Positional seeds are unsupported.
        expect(() => new Random(42)).toThrow(/options object/);
        // @ts-expect-error A second argument must not be silently ignored.
        expect(() => new Random({seed: 42}, 'sfc64')).toThrow(/options object/);
    });

    test('rejects unknown options and invalid seed types', () => {
        // @ts-expect-error A misspelled seed must not produce an unseeded stream.
        expect(() => new Random({sead: 42})).toThrow(/sead/);
        // @ts-expect-error Only numbers and strings are seeds.
        expect(() => new Random({seed: null})).toThrow(/seed/);
    });

    test('an empty options object uses a generated seed', () => {
        const generateSeed = jest.spyOn(Random, 'generateHashSeed').mockReturnValue('generated');
        try {
            expect(new Random({}).dec()).toBe(new Random({seed: 'generated'}).dec());
            expect(generateSeed).toHaveBeenCalledTimes(1);
        } finally {
            generateSeed.mockRestore();
        }
    });

    test.each([NaN, Infinity, -Infinity])('rejects non-finite numeric seed %p', seed => {
        expect(() => new Random({seed})).toThrow(/finite/);
    });

    test('scales the same seeded words to exclusive and inclusive upper bounds', () => {
        const exclusive = new Random({seed: 42});
        const inclusive = new Random({seed: 42});
        for (const word of [2878377704, 3274284803, 2923700852, 2202014252, 2262732926, 3989516690, 1522872105, 3120587878]) {
            expect(exclusive.dec()).toBe(word / 0x100000000);
            expect(inclusive.inc()).toBe(word / 0xffffffff);
        }
    });

    const entropyHash = '6c0827efe6858a70bd1fcdbafc489156ebf3f1129de0e66d40373821387047c9';
    test.each([
        [0, [585453651, 2005191413, 2853941283, 3366666354, 3303387334]],
        ['', [3406283170, 1586094192, 1515396008, 1736696936, 868565308]],
        ['42', [1431509316, 2721983154, 2439507539, 687117442, 1533459083]],
        ['a🌾', [1101406611, 253377069, 606396703, 2329839970, 859967695]],
        ['0x' + entropyHash, [951702092, 3223281327, 1850870963, 1648189241, 808389322]],
        [entropyHash, [270143774, 2258829628, 3141267377, 2653652346, 1557230127]],
    ] as const)('replays the seeded sequence for %p', (seed, words) => {
        const random = new Random({seed});
        for (const word of words) expect(random.dec()).toBe(word / 0x100000000);
    });

    test('distinguishes full numbers, string spelling, and old string collisions', () => {
        const seeds = [0, 1, -1, 2, 3, 18726, 18727, 2.5, 2 + 2 ** 32, 0xffffffff, '', '2', '02', 'Aa', 'BB', entropyHash, '0x' + entropyHash];
        const streams = seeds.map(seed => {
            const random = new Random({seed});
            return Array.from({length: 4}, () => random.dec()).join();
        });
        expect(new Set(streams).size).toBe(seeds.length);
    });

    test.each([
        ['numbers', (i: number) => i],
        ['decimal strings', (i: number) => String(i)],
        ['64-digit hex strings', (i: number) => i.toString(16).padStart(64, '0')],
    ] as const)('spreads early choices across consecutive %s', (_, seedAt) => {
        const count = 4096;
        const streams = new Set<string>();
        const first = [0, 0, 0];
        const fifth = [0, 0, 0];
        let previous = -1;
        let repeated = 0;
        for (let i = 0; i < count; i++) {
            const random = new Random({seed: seedAt(i)});
            const draws = Array.from({length: 5}, () => random.dec());
            streams.add(draws.join());
            const choice = Math.floor(draws[0] * 3);
            first[choice]++;
            fifth[Math.floor(draws[4] * 3)]++;
            if (choice === previous) repeated++;
            previous = choice;
        }
        expect(streams.size).toBe(count);
        for (const total of [...first, ...fifth, repeated]) {
            expect(total / count).toBeGreaterThan(0.28);
            expect(total / count).toBeLessThan(0.38);
        }
    });

    test('rejects reversed integer bounds and out-of-range probabilities', () => {
        const random = new Random({seed: 0});
        expect(() => random.int(10, 1)).toThrow(/int\(\) requires/);
        expect(() => random.bool(-0.01)).toThrow(/Probability/);
        expect(() => random.bool(1.01)).toThrow(/Probability/);
    });

    test('maps draws to numeric ranges, offsets, and array elements', () => {
        const random = new Random({seed: 42});
        const draw = jest.spyOn(random, 'dec').mockReturnValue(0);
        expect(random.num(2, 10)).toBe(2);
        expect(random.int(2, 10)).toBe(2);
        expect(random.pick(['first', 'last'])).toBe('first');
        draw.mockReturnValue(0.75);
        expect(random.num(2, 10)).toBe(8);
        expect(random.adj(10, 4)).toBe(12);
        draw.mockReturnValue(0.99);
        expect(random.int(2, 10)).toBe(10);
        expect(random.pick(['first', 'last'])).toBe('last');
    });

    test('bool compares the draw to the probability threshold', () => {
        const random = new Random({seed: 42});
        jest.spyOn(random, 'dec').mockReturnValue(0.5);
        expect(random.bool(0)).toBe(false);
        expect(random.bool(0.5)).toBe(false);
        expect(random.bool(0.51)).toBe(true);
        expect(random.bool(1)).toBe(true);
    });

    test('generates numeric seeds with the requested digit count and a 64-digit hex hash seed', () => {
        expect(String(Random.generateSeed())).toMatch(/^\d{10}$/);
        expect(String(Random.generateSeed(6))).toMatch(/^\d{6}$/);
        expect(Random.generateHashSeed()).toMatch(/^[0-9a-f]{64}$/);
    });
});
