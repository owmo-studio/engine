import type {Seed} from '../types';

function rotateLeft(word: number, bits: number): number {
    return (word << bits) | (word >>> (32 - bits));
}

function mixBlock(block: number): number {
    return Math.imul(rotateLeft(Math.imul(block, 0xcc9e2d51), 15), 0x1b873593);
}

// MurmurHash3 x86_32 (Austin Appleby) over UTF-16LE code units.
function murmur32(text: string, hash: number): number {
    let i = 0;
    for (; i + 1 < text.length; i += 2) {
        const block = text.charCodeAt(i) | (text.charCodeAt(i + 1) << 16);
        hash ^= mixBlock(block);
        hash = Math.imul(rotateLeft(hash, 13), 5) + 0xe6546b64;
    }
    if (i < text.length) hash ^= mixBlock(text.charCodeAt(i));

    hash ^= text.length * 2;
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
}

// xoshiro128** 1.1 (David Blackman and Sebastiano Vigna).
export class Xoshiro128StarStar {
    private readonly state = new Uint32Array(4);

    constructor(seed: Seed, path: readonly string[] = []) {
        const text = path.length ? 'f1:' + JSON.stringify([seed, ...path]) : typeof seed === 'number' ? `n:${seed}` : `s:${seed}`;
        // For fixed text each hash step is invertible, so the four distinct inputs cannot all map to zero.
        for (let i = 0; i < this.state.length; i++) this.state[i] = murmur32(text, i);
    }

    next(): number {
        const s = this.state;
        const result = Math.imul(rotateLeft(Math.imul(s[1], 5), 7), 9);
        const t = s[1] << 9;

        s[2] ^= s[0];
        s[3] ^= s[1];
        s[1] ^= s[2];
        s[0] ^= s[3];
        s[2] ^= t;
        s[3] = rotateLeft(s[3], 11);

        return result >>> 0;
    }
}
