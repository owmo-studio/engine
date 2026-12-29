import {Configuration, FitMode, RenderMethod, Seed} from '../core/engine.interface';
import {Random} from '../stochastic/random';
import {validateConfig} from './config-manager.validation';

export class ConfigManager implements Configuration {
    seed: Seed;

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
    runWhenHidden: boolean;

    frame: number;
    samples: number;
    framerate: number;
    fixedRate: number;
    maxFixedSteps: number;

    constructor(params: Configuration) {
        validateConfig(params, 'artwork');
        const json = new URLSearchParams(window.location.search).get('config');
        if (json !== null) {
            let config: Configuration;
            try {
                config = JSON.parse(json);
            } catch (cause) {
                throw new Error('Invalid URL config. Expected a JSON object.', {cause});
            }
            validateConfig(config, 'URL');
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
        this.runWhenHidden = params.runWhenHidden ?? false;

        this.frame = params.frame ?? 0;
        this.samples = params.samples ?? 1;
        this.framerate = params.framerate ?? 30;
        this.fixedRate = params.fixedRate ?? 60;
        this.maxFixedSteps = params.maxFixedSteps ?? 5;
    }
}
