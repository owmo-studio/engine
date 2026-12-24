import type {Random} from './random';

function checkedSpan(min: number, max: number) {
    const span = max - min;
    if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(span) || span <= 0) {
        throw new RangeError('Expected finite bounds with min < max and a finite span');
    }
    return span;
}

// Fixed series after range reduction avoid runtime-specific rounding in log, cos and pow.
function negativeLog(unit: number) {
    if (unit === 0) return Infinity;
    let shifts = 0;
    while (unit < Math.SQRT1_2) {
        unit *= 2;
        shifts++;
    }
    // -log(x) = 2 atanh((1 - x) / (1 + x)), with |z| <= 0.172.
    const z = (1 - unit) / (1 + unit);
    let sum = 0;
    for (let n = 21; n >= 1; n -= 2) sum = 1 / n + z * z * sum;
    return shifts * Math.LN2 + 2 * z * sum;
}

function cosineTurn(turn: number) {
    const angle = (0.25 - Math.min(turn, 1 - turn)) * (2 * Math.PI);
    let sine = 1;
    for (let n = 21; n >= 3; n -= 2) sine = 1 - (angle * angle * sine) / (n * (n - 1));
    return angle * sine;
}

function unitPower(unit: number, exponent: number) {
    if (unit === 0 || exponent === 1) return unit;
    if (exponent === 2) return unit * unit;
    const decay = exponent * negativeLog(unit);
    const shifts = Math.round(decay / Math.LN2);
    if (shifts > 1074) return decay < 1075 * Math.LN2 ? Number.MIN_VALUE : 0;
    const remainder = shifts * Math.LN2 - decay;
    let exponential = 1;
    for (let n = 14; n >= 1; n--) exponential = 1 + (remainder * exponential) / n;
    return exponential * 2 ** -shifts;
}

export class RandomDistribution {
    constructor(readonly uniform: Random['uniform']) {}

    triangular(min: number, max: number, peak: number): number {
        const span = checkedSpan(min, max);
        if (!Number.isFinite(peak) || peak < min || peak > max) throw new RangeError('triangular() requires min <= peak <= max');
        const mode = (peak - min) / span;
        const u = this.uniform();
        if (u < mode) return Math.min(peak, min + span * Math.sqrt(u * mode));
        return Math.max(peak, max - span * Math.sqrt((1 - u) * (1 - mode)));
    }

    normal(mean: number, standardDeviation: number): number {
        if (!Number.isFinite(mean) || !Number.isFinite(standardDeviation) || standardDeviation <= 0) {
            throw new RangeError('normal() requires a finite mean and a positive finite standard deviation');
        }
        const radius = Math.sqrt(2 * negativeLog(1 - this.uniform()));
        return mean + standardDeviation * (radius * cosineTurn(this.uniform()));
    }

    power(min: number, max: number, exponent: number): number {
        const span = checkedSpan(min, max);
        if (!Number.isFinite(exponent) || exponent <= 0) throw new RangeError('power() requires a positive finite exponent');
        return Math.min(max, min + span * unitPower(this.uniform(), exponent));
    }

    exponential(mean: number): number {
        if (!Number.isFinite(mean) || mean <= 0) throw new RangeError('exponential() requires a positive finite mean');
        return mean * negativeLog(1 - this.uniform());
    }
}
