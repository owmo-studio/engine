import {Random} from '../stochastic/random';
import {Configuration, RenderMethod, FitMode, Seed} from '../core/engine.interface';

const configOptions = new Set<PropertyKey>([
    'seed', 'css', 'canvas', 'canToggleFullscreen', 'keepCanvasOnDestroy', 'debounceResizeMs',
    'fitMode', 'width', 'height', 'aspectRatio', 'devicePixelRatio', 'canvasPadding',
    'renderMethod', 'frame', 'samples', 'framerate',
] satisfies (keyof Configuration)[]);

function isCanvas(value: unknown): boolean {
    // The native width getter recognizes canvases from any window, even after DOM adoption.
    const getWidth = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!.get!;
    try {
        getWidth.call(value);
        return true;
    } catch {
        return false;
    }
}

function validateRenderOptions(config: Configuration, source: 'artwork' | 'URL') {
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

    const {seed, css, canvas, renderMethod, fitMode, frame, samples, canvasPadding, debounceResizeMs} = config;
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
    for (const option of ['width', 'height', 'aspectRatio', 'devicePixelRatio', 'framerate'] as const) {
        const value = config[option];
        if (value !== undefined && (!Number.isFinite(value) || value <= 0)) invalid(option, 'a finite positive number');
    }
    if (canvasPadding !== undefined && (!Number.isFinite(canvasPadding) || canvasPadding < 0 || canvasPadding > 0.5)) {
        invalid('canvasPadding', 'a finite number between 0 and 0.5 inclusive');
    }
    for (const option of ['canToggleFullscreen', 'keepCanvasOnDestroy'] as const) {
        const value = config[option];
        if (value !== undefined && typeof value !== 'boolean') invalid(option, 'true or false');
    }
    if (debounceResizeMs !== undefined && (!Number.isFinite(debounceResizeMs) || debounceResizeMs < 0)) {
        invalid('debounceResizeMs', 'a finite nonnegative number of milliseconds');
    }
}

export class ConfigManager implements Configuration {
    seed?: Seed;

    css: string;
    canvas: HTMLCanvasElement;

    canToggleFullscreen: boolean;
    keepCanvasOnDestroy: boolean;
    debounceResizeMs: number;

    fitMode: FitMode;

    width: number;
    height: number;
    aspectRatio: number;
    devicePixelRatio: number;
    canvasPadding: number;

    renderMethod: RenderMethod;

    frame: number;
    samples: number;
    framerate: number;

    constructor(params: Configuration) {
        validateRenderOptions(params, 'artwork');
        const json = new URLSearchParams(window.location.search).get('config');
        if (json !== null) {
            let config: Configuration;
            try {
                config = JSON.parse(json);
            } catch (cause) {
                throw new Error('Invalid URL config. Expected a JSON object.', {cause});
            }
            validateRenderOptions(config, 'URL');
            params = {...params, ...config};
        }

        this.seed = params.seed ?? Random.generateHashSeed();

        this.css = params.css ?? '';
        this.canvas = params.canvas ?? document.createElement('canvas');

        this.canToggleFullscreen = params.canToggleFullscreen ?? true;
        this.keepCanvasOnDestroy = params.keepCanvasOnDestroy ?? false;
        this.debounceResizeMs = params.debounceResizeMs ?? 0;

        this.fitMode = params.fitMode ?? 'fill';
        this.width = params.width ?? window.innerWidth;
        this.height = params.height ?? window.innerHeight;
        this.aspectRatio = params.aspectRatio ?? window.innerWidth / window.innerHeight;
        this.devicePixelRatio = params.devicePixelRatio ?? (window.devicePixelRatio || 1);
        this.canvasPadding = params.canvasPadding ?? 0;

        this.renderMethod = params.renderMethod ?? 'realtime';

        this.frame = params.frame ?? 0;
        this.samples = params.samples ?? 1;
        this.framerate = params.framerate ?? 30;
    }
}
