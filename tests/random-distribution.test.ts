import {Random} from '../src';

describe('Random distributions', () => {
    test('pins the mixed stream, including the draw following each transform', () => {
        const random = new Random({seed: 42});
        const d = random.distribution;
        expect(d.triangular(-1, 1, -0.6)).toBe(-0.027346822059592713);
        expect(d.normal(10, 5)).toBe(6.42602166971785);
        expect(d.power(0, 1, 2.75)).toBe(0.15926330604389852);
        expect(d.exponential(0.36)).toBe(0.26939090820231737);
        expect(random.uniform()).toBe(0.9288817388005555);
    });

    test('uses one draw per transform except for two per normal, without caching', () => {
        const random = new Random({seed: 'study'});
        const reference = new Random({seed: 'study'});
        for (let i = 0; i < 256; i++) {
            expect(random.distribution.power(-2, 2, 1)).toBe(reference.uniform(-2, 2));
            random.distribution.triangular(0, 1, 0.5);
            random.distribution.normal(-2, 0.3);
            random.distribution.exponential(1.4);
            for (let n = 0; n < 4; n++) reference.uniform();
            expect(random.uniform()).toBe(reference.uniform());
        }
    });

    test('allows either endpoint as the triangular peak', () => {
        const random = new Random({seed: 1});
        const draw = jest.spyOn(random, 'dec').mockReturnValue(0.25);
        expect(random.distribution.triangular(1, 9, 9)).toBe(5);
        expect(random.distribution.triangular(1, 9, 3)).toBe(3);
        draw.mockReturnValue(0.75);
        expect(random.distribution.triangular(1, 9, 1)).toBe(5);
    });

    test('keeps bounded draws in range when floating-point subtraction loses the smaller endpoint', () => {
        const random = new Random({seed: 1});
        const draw = jest.spyOn(random, 'dec').mockReturnValue(0);
        expect(random.distribution.triangular(0.1, 1, 0.1)).toBe(0.1);
        draw.mockReturnValue(0.5);
        expect(random.distribution.power(-1e19, -1, 1e-20)).toBe(-1);
    });

    test('rounds tiny powers at the boundary between zero and the smallest positive number', () => {
        const random = new Random({seed: 42});
        jest.spyOn(random, 'dec').mockReturnValue(0.5);
        expect(random.distribution.power(0, 1, 1074.75)).toBe(Number.MIN_VALUE);
        expect(random.distribution.power(0, 1, 1075)).toBe(0);
    });

    test.each([0, 1 / 0x100000000, 0.25, 0.5, 0.75, 0xffffffff / 0x100000000])('handles unit draw %p without clipping or singularities', u => {
        const random = new Random({seed: 1});
        jest.spyOn(random, 'dec').mockReturnValue(u);
        const d = random.distribution;
        for (const exponent of [0.25, 1, 2, 2.75, 1000]) {
            expect(d.power(0, 1, exponent)).toBeCloseTo(u ** exponent, 13);
        }
        expect(d.exponential(3)).toBeCloseTo(-3 * Math.log1p(-u), 12);
        expect(d.normal(0, 1)).toBeCloseTo(Math.sqrt(-2 * Math.log1p(-u)) * Math.cos(2 * Math.PI * u), 13);
        for (const peak of [0, 0.2, 1]) {
            const x = d.triangular(0, 1, peak);
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(1);
        }
    });

    test('follows the reference curves across the seeded domain', () => {
        const random = new Random({seed: 'accuracy'});
        const source = new Random({seed: 'accuracy'});
        const d = random.distribution;
        let error = 0;
        for (let i = 0; i < 4096; i++) {
            const u = source.uniform();
            const v = source.uniform();
            const normal = Math.sqrt(-2 * Math.log1p(-u)) * Math.cos(2 * Math.PI * v);
            const exponent = [0.1, 0.8, 1.5, 2.75, 123][i % 5];
            error = Math.max(
                error,
                Math.abs(d.normal(0, 1) - normal),
                Math.abs(d.exponential(1) + Math.log1p(-source.uniform())),
                Math.abs(d.power(0, 1, exponent) - source.uniform() ** exponent),
            );
        }
        expect(error).toBeLessThan(1e-13);
    });

    test('has the expected means and spread for a fixed population', () => {
        const d = new Random({seed: 'moments'}).distribution;
        const count = 32768;
        let triangle = 0,
            normal = 0,
            squares = 0,
            power = 0,
            exponential = 0;
        for (let i = 0; i < count; i++) {
            triangle += d.triangular(0, 1, 0.2);
            const z = d.normal(0, 1);
            normal += z;
            squares += z * z;
            power += d.power(0, 1, 3);
            exponential += d.exponential(2);
        }
        expect(Math.abs(triangle / count - 0.4)).toBeLessThan(0.01);
        expect(Math.abs(normal / count)).toBeLessThan(0.03);
        expect(Math.abs(squares / count - 1)).toBeLessThan(0.04);
        expect(Math.abs(power / count - 0.25)).toBeLessThan(0.01);
        expect(Math.abs(exponential / count - 2)).toBeLessThan(0.06);
    });

    test('rejects invalid parameters without changing the next draw', () => {
        const random = new Random({seed: 'validation'});
        const d = random.distribution;
        for (const invalid of [NaN, Infinity, -Infinity, 0, -1]) {
            expect(() => d.normal(0, invalid)).toThrow();
            expect(() => d.power(0, 1, invalid)).toThrow();
            expect(() => d.exponential(invalid)).toThrow();
            expect(() => d.power(0, invalid, 1)).toThrow();
            expect(() => d.triangular(0, invalid, 0)).toThrow();
        }
        for (const invalid of [NaN, Infinity, -Infinity]) {
            expect(() => d.normal(invalid, 1)).toThrow();
            expect(() => d.triangular(invalid, 1, 0)).toThrow();
            expect(() => d.power(invalid, 1, 2)).toThrow();
        }
        for (const peak of [-1, 2, NaN, Infinity]) expect(() => d.triangular(0, 1, peak)).toThrow();
        expect(random.uniform()).toBe(new Random({seed: 'validation'}).uniform());
    });
});
