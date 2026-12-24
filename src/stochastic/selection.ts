import type {Random} from './random';

export interface WeightedEntry<T> {
    readonly value: T;
    readonly weight: number;
}

export interface CountedEntry<T> {
    readonly value: T;
    readonly count: number;
}

export interface ShuffleBag<T> {
    draw(): T;
}

function checkCount(count: number, available: number) {
    if (!Number.isInteger(count) || count < 0 || count > available) {
        throw new RangeError(`Expected an integer count between 0 and ${available}`);
    }
}

function sum(weights: readonly number[]) {
    return weights.reduce((total, weight) => total + weight, 0);
}

function weightedIndex(weights: readonly number[], total: number, unit: number): number {
    if (total === Infinity) {
        const largest = weights.reduce((max, weight) => Math.max(max, weight));
        const scaled = weights.map(weight => weight / largest);
        return weightedIndex(scaled, sum(scaled), unit);
    }
    let cumulative = 0;
    for (let i = 0; i < weights.length; i++) {
        cumulative += weights[i];
        if (unit < cumulative / total) return i;
    }
    throw new RangeError('Expected at least one positive weight');
}

export class RandomSelection {
    constructor(
        private readonly unit: () => number,
        readonly pick: Random['pick'],
    ) {}

    shuffle<T>(items: readonly T[]): T[] {
        const shuffled = [...items];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(this.unit() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    sample<T>(items: readonly T[], count: number): T[] {
        checkCount(count, items.length);
        if (count === 0) return [];
        const pool = [...items];
        for (let i = 0; i < count && i < pool.length - 1; i++) {
            const j = i + Math.floor(this.unit() * (pool.length - i));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        pool.length = count;
        return pool;
    }

    weightedPick<T>(entries: readonly WeightedEntry<T>[]): T {
        return this.weightedSample(entries, 1)[0];
    }

    weightedSample<T>(entries: readonly WeightedEntry<T>[], count: number): T[] {
        let available = 0;
        const weights = entries.map(({weight}) => {
            if (!Number.isFinite(weight) || weight < 0) throw new RangeError('Weights must be finite and nonnegative');
            if (weight > 0) available++;
            return weight;
        });
        checkCount(count, available);

        const sample: T[] = [];
        while (sample.length < count) {
            const index = weightedIndex(weights, sum(weights), this.unit());
            sample.push(entries[index].value);
            weights[index] = 0;
        }
        return sample;
    }

    bag<T>(items: readonly T[]): ShuffleBag<T> {
        if (items.length === 0) throw new RangeError('bag() requires at least one item');
        const contents = [...items];
        let cycle: T[] = [];
        let cursor = 0;
        return {
            draw: () => {
                if (cursor === cycle.length) {
                    cycle = this.shuffle(contents);
                    cursor = 0;
                }
                return cycle[cursor++];
            },
        };
    }

    weightedBag<T>(entries: readonly CountedEntry<T>[]): ShuffleBag<T> {
        const values = entries.map(entry => entry.value);
        const counts = entries.map(({count}) => {
            if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Bag counts must be nonnegative safe integers');
            return count;
        });
        const size = sum(counts);
        if (!Number.isSafeInteger(size) || size === 0) throw new RangeError('Total bag count must be a positive safe integer');

        let remaining = 0;
        let weights: number[] = [];
        return {
            draw: () => {
                if (remaining === 0) {
                    weights = counts.slice();
                    remaining = size;
                }
                const index = weightedIndex(weights, remaining, this.unit());
                weights[index]--;
                remaining--;
                return values[index];
            },
        };
    }
}
