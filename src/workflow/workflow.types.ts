import type {Callback, Resolution} from '../core/engine.interface';
import type {Node} from './node';

export interface NodeParams {
    label?: string;
    parents?: ReadonlyArray<Node>;
    children?: ReadonlyArray<Node>;
    callback: Callback;
}

export interface PipelineParams {
    label?: string;
    nodes: ReadonlyArray<Node>;
    globals?: {[key: string]: any};
}

export interface PixelBounds {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
}

export interface UVBounds {
    umin: number;
    umax: number;
    vmin: number;
    vmax: number;
}

export interface RenderBucketsParams {
    bucketSize: number;
    resolution: Resolution;
}
