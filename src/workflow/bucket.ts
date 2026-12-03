import type {PixelBounds, UVBounds} from './workflow.types';

export class Bucket {
    [key: string]: any;

    constructor(
        public size: number,
        public pixelBounds: PixelBounds,
        public uvBounds: UVBounds,
    ) {}

    uvOffset() {
        return [this.uvBounds.umin, this.uvBounds.vmin];
    }

    uvScale() {
        return [this.uvBounds.umax - this.uvBounds.umin, this.uvBounds.vmax - this.uvBounds.vmin];
    }
}
