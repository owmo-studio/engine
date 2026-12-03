import {MIN_BUCKET_SIZE} from '../constants';
import {Bucket} from './bucket';
import type {RenderBucketsParams} from './workflow.types';

export {Bucket};
export type {RenderBucketsParams};

export class RenderBuckets {
    #buckets: Array<Bucket> = [];

    get buckets() {
        return this.#buckets;
    }

    constructor(params: RenderBucketsParams) {
        const {width, height} = params.resolution;
        const bucketSpacing = Math.max(params.bucketSize, MIN_BUCKET_SIZE);
        const bucketSize = Math.min(bucketSpacing, Math.max(width, height));

        let pixelX = 0;
        for (let column = 0; column < width / bucketSpacing; column++) {
            let pixelY = 0;
            for (let row = 0; row < height / bucketSpacing; row++) {
                const pixelBounds = {
                    xmin: pixelX,
                    xmax: pixelX + bucketSize,
                    ymin: pixelY,
                    ymax: pixelY + bucketSize,
                };

                const uvBounds = {
                    umin: pixelBounds.xmin / width,
                    umax: pixelBounds.xmax / width,
                    vmin: pixelBounds.ymin / height,
                    vmax: pixelBounds.ymax / height,
                };

                this.#buckets.push(new Bucket(bucketSize, pixelBounds, uvBounds));

                pixelY += bucketSpacing;
            }

            pixelX += bucketSpacing;
        }
    }

    forEachBucket(fn: (bucket: Bucket) => void) {
        for (const bucket of this.#buckets) {
            fn(bucket);
        }
    }
}
