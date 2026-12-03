import {Seed} from '../types';
import {SFC32} from './prng';

export interface RandomParams {
    seed?: Seed;
}

export class Random {
    private readonly prng: SFC32;

    constructor(params: RandomParams) {
        if (arguments.length !== 1 || params === null || typeof params !== 'object' || Array.isArray(params)) {
            throw new TypeError('Random requires one options object with an optional seed');
        }
        if ('prng' in params) throw new TypeError('Random no longer accepts the prng option. Use new Random({seed}).');
        for (const option of Reflect.ownKeys(params)) {
            if (option !== 'seed') throw new TypeError(`Unknown Random option ${String(option)}`);
        }
        const {seed = Random.generateHashSeed()} = params;

        let numericSeed = 0;
        if (typeof seed === 'string') {
            for (let i = 0; i < seed.length; i++) {
                const char = seed.charCodeAt(i);
                numericSeed = (numericSeed << 5) - numericSeed + char;
            }
        } else if (typeof seed === 'number') {
            numericSeed = seed;
        } else {
            throw new TypeError('Random seed must be a string or number');
        }

        this.prng = new SFC32(numericSeed);
    }

    // Return a random number
    static generateSeed(digits: number = 10) {
        const min = Math.pow(10, digits - 1);
        const max = Math.pow(10, digits) - 1;
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    // Returns a random hash formatted string
    static generateHashSeed() {
        const chars = '0123456789abcdef';
        let hash = '0x';
        for (let i = 64; i > 0; --i) hash += chars[Math.floor(Math.random() * chars.length)];
        return hash;
    }

    // Returns a number in [0, 1)
    dec(): number {
        return this.prng.nextNumber();
    }

    // Returns a number in [0, 1]
    inc(): number {
        return this.prng.nextNumberInclusive();
    }

    // Returns a number in range [a, b)
    num(a: number, b: number): number {
        return a + this.dec() * (b - a);
    }

    // Return an adjacent number to a in the range of b +/-
    adj(a: number, b: number) {
        return a + this.num(-b, b);
    }

    // Returns an integer in [a, b]
    int(a: number, b: number): number {
        if (a > b) throw Error('int() requires a <= b');
        return Math.floor(a + this.dec() * (b - a + 1));
    }

    // Returns true with probabiliy (0 <= p <= 1)
    bool(p: number): boolean {
        if (p < 0 || p > 1) {
            throw Error('Probability p must be between 0 and 1 inclusive');
        }
        return this.dec() < p;
    }

    // Returns a random element in an array
    pick<T>(arr: T[]): T {
        return arr[this.int(0, arr.length - 1)];
    }
}
