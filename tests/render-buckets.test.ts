import {RenderBuckets} from '../src';

test('visits each render bucket with its pixel bounds and matching UV transform', () => {
    const grid = new RenderBuckets({
        bucketSize: 128,
        resolution: {width: 256, height: 256, aspectRatio: 1, devicePixelRatio: 1},
    });
    const visit = jest.fn();
    grid.forEachBucket(visit);
    expect(visit.mock.calls.map(([bucket]) => bucket)).toEqual(grid.buckets);
    expect(grid.buckets.map(bucket => [bucket.pixelBounds, bucket.uvOffset(), bucket.uvScale()])).toEqual([
        [{xmin: 0, xmax: 128, ymin: 0, ymax: 128}, [0, 0], [0.5, 0.5]],
        [{xmin: 0, xmax: 128, ymin: 128, ymax: 256}, [0, 0.5], [0.5, 0.5]],
        [{xmin: 128, xmax: 256, ymin: 0, ymax: 128}, [0.5, 0], [0.5, 0.5]],
        [{xmin: 128, xmax: 256, ymin: 128, ymax: 256}, [0.5, 0.5], [0.5, 0.5]],
    ]);
});

test('a partial edge bucket keeps its full square bounds and UV transform', () => {
    const resolution = {width: 300, height: 200, aspectRatio: 1.5, devicePixelRatio: 1};
    const grid = new RenderBuckets({bucketSize: 128, resolution});
    expect(grid.buckets).toHaveLength(6);

    const edge = grid.buckets[5];
    expect(edge.size).toBe(128);
    expect(edge.pixelBounds).toEqual({xmin: 256, xmax: 384, ymin: 128, ymax: 256});
    expect(edge.uvOffset()).toEqual([256 / 300, 128 / 200]);
    const [uScale, vScale] = edge.uvScale();
    expect(uScale).toBeCloseTo(128 / 300);
    expect(vScale).toBeCloseTo(128 / 200);
});
