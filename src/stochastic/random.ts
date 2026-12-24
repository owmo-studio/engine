import type {Seed} from '../types';
import {RandomDistribution} from './distribution';
import {Xoshiro128StarStar} from './prng';
import {RandomSelection} from './selection';

export interface RandomParams {
    seed?: Seed;
}

export interface UniformOptions {
    inclusive?: boolean;
}

class Fork {
    constructor(
        readonly seed: Seed,
        readonly path: readonly string[],
    ) {}
}

export class Random {
    private readonly seed: Seed;
    private readonly path: readonly string[];
    private readonly prng: Xoshiro128StarStar;

    readonly distribution = new RandomDistribution(this.uniform.bind(this));
    readonly selection = new RandomSelection(() => this.uniform(), this.pick.bind(this));

    constructor(params: RandomParams) {
        if (arguments.length !== 1 || params === null || typeof params !== 'object' || Array.isArray(params)) {
            throw new TypeError('Random requires one options object with an optional seed');
        }
        if (params instanceof Fork) {
            this.seed = params.seed;
            this.path = params.path;
        } else {
            if ('prng' in params) throw new TypeError('Random no longer accepts the prng option. Use new Random({seed}).');
            for (const option of Reflect.ownKeys(params)) {
                if (option !== 'seed') throw new TypeError(`Unknown Random option ${String(option)}`);
            }
            const {seed = Random.generateHashSeed()} = params;
            if (typeof seed !== 'string' && !Number.isFinite(seed)) throw new TypeError('Random seed must be a string or a finite number');
            this.seed = seed;
            this.path = [];
        }
        this.prng = new Xoshiro128StarStar(this.seed, this.path);
    }

    fork(name: string): Random {
        if (typeof name !== 'string') throw new TypeError('fork() requires a string name');
        return new Random(new Fork(this.seed, [...this.path, name]));
    }

    static generateSeed(digits: number = 10) {
        const min = Math.pow(10, digits - 1);
        const max = Math.pow(10, digits) - 1;
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    static generateHashSeed() {
        const chars = '0123456789abcdef';
        let hash = '';
        for (let i = 64; i > 0; --i) hash += chars[Math.floor(Math.random() * chars.length)];
        return hash;
    }

    uniform(options?: UniformOptions): number;
    uniform(max: number, options?: UniformOptions): number;
    uniform(min: number, max: number, options?: UniformOptions): number;
    uniform(first?: number | UniformOptions, second?: number | UniformOptions, options?: UniformOptions): number {
        if (typeof first !== 'number') return first?.inclusive ? this.inc() : this.dec();
        if (typeof second === 'number') return this.drawRange(first, second, options?.inclusive);
        return this.drawRange(0, first, second?.inclusive);
    }

    integer(min: number, max: number): number {
        if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
            throw new RangeError('integer() requires safe integer bounds with min <= max');
        }
        return Math.min(max, this.drawInteger(min, max));
    }

    chance(probability = 0.5): boolean {
        if (!Number.isFinite(probability)) throw new RangeError('Probability must be finite');
        return this.drawChance(probability);
    }

    jitter(value: number, amount: number): number {
        return value + this.drawRange(-amount, amount);
    }

    pick<T>(items: readonly T[]): T {
        if (!items.length) throw new RangeError('pick() requires at least one item');
        return items[this.drawInteger(0, items.length - 1)];
    }

    private drawRange(min: number, max: number, inclusive = false) {
        const unit = inclusive ? this.inc() : this.dec();
        if (inclusive && unit === 1) return max;
        return min + unit * (max - min);
    }

    private drawInteger(min: number, max: number) {
        return Math.floor(min + this.dec() * (max - min + 1));
    }

    private drawChance(probability: number) {
        if (probability < 0 || probability > 1) throw new RangeError('Probability p must be between 0 and 1 inclusive');
        return this.dec() < probability;
    }

    dec(): number {
        return this.prng.next() / 0x100000000;
    }

    inc(): number {
        return this.prng.next() / 0xffffffff;
    }

    num(a: number, b: number): number {
        return this.drawRange(a, b);
    }

    adj(a: number, b: number) {
        return this.jitter(a, b);
    }

    int(a: number, b: number): number {
        if (a > b) throw Error('int() requires a <= b');
        return this.drawInteger(a, b);
    }

    bool(p: number): boolean {
        return this.drawChance(p);
    }
}
