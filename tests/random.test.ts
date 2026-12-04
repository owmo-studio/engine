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

    test('scales the same seeded words to exclusive and inclusive upper bounds', () => {
        const exclusive = new Random({seed: 42});
        expect(exclusive.dec()).toBe(86963 / 0x100000000);
        const inclusive = new Random({seed: 42});
        expect(exclusive.dec()).toBe(181062379 / 0x100000000);
        expect(inclusive.inc()).toBe(86963 / 0xffffffff);
        expect(inclusive.inc()).toBe(181062379 / 0xffffffff);
        expect(inclusive.inc()).toBe(3389692904 / 0xffffffff);
        expect(exclusive.dec()).toBe(3389692904 / 0x100000000);
    });

    test.each([
        [0, 2121],
        ['', 2121],
        ['abcdefghij', 3733164135],
        ['b92d27235c0ebec949cb7282f580fc48f3faa4ab9866d6795350d6ef2bb0ca4a', 3357307797],
    ] as const)('preserves the first default-generator draw for seed %p', (seed, word) => {
        expect(new Random({seed}).dec()).toBe(word / 0x100000000);
    });

    const entropyHash = '6c0827efe6858a70bd1fcdbafc489156ebf3f1129de0e66d40373821387047c9';
    test.each([
        ['0x' + entropyHash, [2529927282, 3067100418, 672625668]],
        [entropyHash, [3227283912, 618353618, 3310689572]],
    ] as const)('preserves the seeded sequence for %s', (seed, expectedWords) => {
        const random = new Random({seed});
        for (const word of expectedWords) expect(random.dec()).toBe(word / 0x100000000);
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
