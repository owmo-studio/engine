import type {ConfigManager} from '../managers/config-manager';
import type {Resolution} from './engine.interface';
import {MAX_CANVAS_DIMENSION} from '../constants';

export function isCanvas(value: unknown): boolean {
    const getWidth = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!.get!;
    try {
        getWidth.call(value);
        return true;
    } catch {
        return false;
    }
}

export function applyCanvasSize(canvas: HTMLCanvasElement, config: Readonly<ConfigManager>): Resolution {
    const {fitMode, canvasPadding, devicePixelRatio} = config;
    let width = fitMode === 'exact' ? config.width : window.innerWidth;
    let height = fitMode === 'exact' ? config.height : window.innerHeight;
    if (fitMode === 'aspect') {
        const aspect = config.aspectRatio;
        if (height * aspect < width) width = height * aspect;
        else height = width / aspect;
    }

    const scaledWidth = width * devicePixelRatio;
    const scaledHeight = height * devicePixelRatio;
    const padding = fitMode !== 'exact' && canvasPadding > 0 && canvasPadding <= 0.5 ? Math.min(scaledWidth, scaledHeight) * canvasPadding : 0;
    const pixelWidth = Math.trunc(scaledWidth - padding);
    const pixelHeight = Math.trunc(scaledHeight - padding);
    const isValidWidth = pixelWidth >= 1 && pixelWidth <= MAX_CANVAS_DIMENSION;
    const isValidHeight = pixelHeight >= 1 && pixelHeight <= MAX_CANVAS_DIMENSION;
    if (!isValidWidth || !isValidHeight) {
        throw new Error(`Invalid drawing-buffer size ${pixelWidth} x ${pixelHeight}. Each dimension must be between 1 and ${MAX_CANVAS_DIMENSION} pixels.`);
    }

    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    return Object.freeze({width: canvas.width, height: canvas.height, aspectRatio: width / height, devicePixelRatio});
}
