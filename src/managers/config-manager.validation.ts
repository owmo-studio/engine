import {isCanvas} from '../core/canvas';
import type {Configuration} from '../core/engine.interface';

const configOptions = new Set<PropertyKey>([
    'seed',
    'css',
    'canvas',
    'canToggleFullscreen',
    'keepCanvasOnDestroy',
    'debounceResizeMs',
    'fitMode',
    'width',
    'height',
    'aspectRatio',
    'devicePixelRatio',
    'canvasPadding',
    'renderMethod',
    'runWhenHidden',
    'frame',
    'samples',
    'framerate',
    'fixedRate',
    'maxFixedSteps',
] satisfies (keyof Configuration)[]);

export function validateConfig(config: Configuration, source: 'artwork' | 'URL') {
    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error(`Invalid ${source} config. Expected an options object.`);
    }
    for (const option of Reflect.ownKeys(config)) {
        if (!configOptions.has(option)) throw new Error(`Unknown option ${String(option)} in ${source} config.`);
    }

    function invalid(option: keyof Configuration, expected: string): never {
        const value = config[option];
        const received = typeof value === 'string' ? JSON.stringify(value) : String(value);
        throw new Error(`Invalid ${option} ${received} in ${source} config. Expected ${expected}.`);
    }

    const {seed, css, canvas, renderMethod, fitMode, frame, samples, fixedRate, maxFixedSteps, canvasPadding, debounceResizeMs} = config;
    if (seed !== undefined && typeof seed !== 'string' && !Number.isFinite(seed)) invalid('seed', 'a string or a finite number');
    if (css !== undefined && typeof css !== 'string') invalid('css', 'a string');
    if (canvas !== undefined) {
        if (source === 'URL') throw new Error('Invalid canvas in URL config. Supply an HTMLCanvasElement in the artwork config.');
        if (!isCanvas(canvas)) invalid('canvas', 'an HTMLCanvasElement');
    }
    if (renderMethod !== undefined && renderMethod !== 'offline' && renderMethod !== 'realtime') {
        invalid('renderMethod', '"offline" or "realtime"');
    }
    if (fitMode !== undefined && fitMode !== 'fill' && fitMode !== 'aspect' && fitMode !== 'exact') {
        invalid('fitMode', '"fill", "aspect", or "exact"');
    }
    if (frame !== undefined && !Number.isSafeInteger(frame)) invalid('frame', 'a safe integer');
    if (samples !== undefined && samples !== Infinity && (!Number.isSafeInteger(samples) || samples <= 0)) {
        invalid('samples', 'a positive safe integer or Infinity');
    }
    if (fixedRate !== undefined && (!Number.isFinite(fixedRate) || fixedRate <= 0 || !Number.isFinite(1000 / fixedRate))) {
        invalid('fixedRate', 'a finite positive rate with a finite step duration');
    }
    if (maxFixedSteps !== undefined && (!Number.isSafeInteger(maxFixedSteps) || maxFixedSteps <= 0)) {
        invalid('maxFixedSteps', 'a positive safe integer');
    }
    for (const option of ['width', 'height', 'aspectRatio', 'devicePixelRatio', 'framerate'] as const) {
        const value = config[option];
        if (value !== undefined && (!Number.isFinite(value) || value <= 0)) invalid(option, 'a finite positive number');
    }
    if (canvasPadding !== undefined && (!Number.isFinite(canvasPadding) || canvasPadding < 0 || canvasPadding > 0.5)) {
        invalid('canvasPadding', 'a finite number between 0 and 0.5 inclusive');
    }
    for (const option of ['canToggleFullscreen', 'keepCanvasOnDestroy', 'runWhenHidden'] as const) {
        const value = config[option];
        if (value !== undefined && typeof value !== 'boolean') invalid(option, 'true or false');
    }
    if (debounceResizeMs !== undefined && (!Number.isFinite(debounceResizeMs) || debounceResizeMs < 0)) {
        invalid('debounceResizeMs', 'a finite nonnegative number of milliseconds');
    }
}
