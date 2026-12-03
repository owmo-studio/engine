export class SFC32 {
    private state: Uint32Array;

    constructor(seed: number) {
        this.state = new Uint32Array(4);
        this.state[0] = seed | 0x01;
        this.state[1] = this.rotl(this.state[0], 11);
        this.state[2] = this.rotl(this.state[1], 19);
        this.state[3] = this.rotl(this.state[2], 8);
    }

    private rotl(x: number, k: number): number {
        return (x << k) | (x >>> (32 - k)); // Ensure unsigned shift for right rotation
    }

    private next(): number {
        const t = this.state[0] ^ (this.state[0] << 11);
        this.state[0] = this.state[1];
        this.state[1] = this.state[2];
        this.state[2] = this.state[3];
        return (this.state[3] = (this.state[3] ^ (this.state[3] >>> 19) ^ (t ^ (t >>> 8))) >>> 0); // Ensure unsigned shift
    }

    // Returns a number in [0, 1)
    public nextNumber(): number {
        return this.next() / 0x100000000; // 2^32
    }

    // Returns a number in [0, 1]
    public nextNumberInclusive(): number {
        return this.next() / 0xffffffff; // 2^32 - 1
    }
}
