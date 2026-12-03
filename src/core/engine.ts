import {Clock} from './clock';
import {releaseCanvasStyle, retainCanvasStyle} from './retained-canvas-styles';
import {Utils} from '../helpers/utils';
import {ConfigManager} from '../managers/config-manager';
import {EntityManager} from '../managers/entity-manager';
import {InputsHandler} from '../interaction/inputs-handler';

import type {Resolution, FrameData, Configuration, EngineOptions, EngineState, Reporter} from './engine.interface';

import * as ERR from './engine.errors';
import {createFPSCalculator} from '../helpers/fps';

type Phase = 'new' | 'ready' | 'starting' | 'waiting' | 'drawing' | 'exporting' | 'destroyed';
type Outcome = 'done' | 'cancelled' | 'error';

// HTML canvas width and height properties can reflect values through 2^31 - 1.
const MAX_CANVAS_DIMENSION = 2 ** 31 - 1;

function isValidCanvasDimension(pixels: number) {
    return pixels >= 1 && pixels <= MAX_CANVAS_DIMENSION;
}

class Engine {
    private readonly reporter?: Reporter;
    readonly #state: EngineState;

    get state() {
        return this.#state;
    }

    constructor({reporter}: EngineOptions = {}) {
        this.reporter = reporter;
        const engine = this;
        this.#state = Object.freeze({
            isHeadless: typeof navigator !== 'undefined' && /\bHeadlessChrome\b/.test(navigator.userAgent),
            get isFullscreen() {
                return typeof document !== 'undefined' && Boolean(
                    document.fullscreenElement ||
                    (document as any).mozFullScreenElement ||
                    (document as any).webkitFullscreenElement ||
                    (document as any).msFullscreenElement
                );
            },
            get phase(): EngineState['phase'] {
                switch (engine.phase) {
                    case 'new':
                    case 'ready':
                    case 'destroyed':
                        return engine.phase;
                    default:
                        return 'running';
                }
            },
            get renderMethod() { return engine.#config?.renderMethod; },
            get seed() { return engine.#config?.seed; },
            get resolution() { return engine.#resolution; },
        });
    }

    #canvas!: HTMLCanvasElement;
    get canvas() {
        return this.#canvas;
    }

    #resolution!: Resolution;

    entityManager!: EntityManager;
    inputsHandler!: InputsHandler;

    #config!: Readonly<ConfigManager>;

    get config() {
        return this.#config;
    }

    private readonly calculateFPS = createFPSCalculator();
    private clock!: Clock;
    private runStartedAt = 0;
    private frameData: FrameData = {
        deltaTime: 0,
        elapsedTime: 0,
        resolution: this.#resolution,
        sample: 0,
        frame: 0,
        fps: 0,
    };

    private phase: Phase = 'new';
    private requested?: 'done' | 'cancelled';
    private frameRequest?: number;
    private hasCompletedFrame = false;
    private needsResize = false;
    private style?: HTMLStyleElement;
    private handleResize?: (() => void) & {cancel(): void};
    private completion?: {resolve(): void; reject(error: unknown): void};

    private canProcess = () => this.requested !== 'cancelled';

    async init(...args: [] | [params: Configuration]) {
        if (this.phase === 'destroyed') throw new Error(ERR.IS_DESTROYED);
        if (this.phase !== 'new') throw new Error(ERR.IS_INITIALIZED);
        try {
            this.initialize(args.length ? args[0] : {});
            this.phase = 'ready';
        } catch (error) {
            this.finalize('error', [error]);
        }
    }

    private initialize(params: Configuration) {
        const config = Object.freeze(new ConfigManager(params));

        const {renderMethod, framerate, frame} = config;
        this.clock = new Clock();
        if (renderMethod === 'offline') {
            const elapsedTime = frame === 0 ? 0 : (1000 / framerate) * frame;
            if (!Number.isFinite(elapsedTime)) {
                throw new Error(`Offline timestamp must be finite for frame ${frame} at ${framerate} fps.`);
            }
            this.clock.setInitialElapsedTime(elapsedTime);
        }
        this.inputsHandler = new InputsHandler({target: window}, this.canProcess);
        this.entityManager = new EntityManager(this.canProcess);

        this.style = document.createElement('style');
        this.style.innerHTML = `*{margin:0;padding:0;overflow:clip;background:#000;height:100%;}body{display:flex;justify-content:center;align-items:center;}${config.css ?? ''}`;
        document.body.appendChild(this.style);

        if (renderMethod === 'realtime') {
            this.handleResize = Utils.debounce(() => {
                this.needsResize = true;
            }, config.debounceResizeMs);
            window.addEventListener('resize', this.handleResize);
        }

        this.#canvas = config.canvas;
        const resolution = this.sizeCanvas(config);
        document.body.appendChild(this.#canvas);
        // Replace the previous render's CSS only after this canvas has initialized successfully.
        releaseCanvasStyle(this.#canvas);
        this.#resolution = resolution;
        this.#config = config;
    }

    export: () => Promise<void> = async () => {};

    async run() {
        if (this.phase === 'new') throw new Error(ERR.NOT_INITIALIZED);
        if (this.phase === 'destroyed') throw new Error(ERR.IS_DESTROYED);
        if (this.phase !== 'ready') throw new Error(ERR.IS_RUNNING);
        return new Promise<void>((resolve, reject) => {
            this.completion = {resolve, reject};
            this.phase = 'starting';
            try {
                this.runStartedAt = Clock.now();
                this.needsResize = true;
                this.entityManager.start();
                if (this.canProcess() && this.#config.renderMethod === 'realtime') this.clock.start();
                this.advance();
            } catch (error) {
                this.finalize('error', [error]);
            }
        });
    }

    /** Cancel queued work. A callback already on the stack can return before teardown. */
    shutdown() {
        switch (this.phase) {
            case 'starting':
            case 'drawing':
                this.requested = 'cancelled';
                break;
            case 'ready':
            case 'waiting':
                this.finalize('cancelled');
                break;
        }
    }

    /** Finish the current frame, or export the last completed frame when waiting between frames. Await run() for the result. */
    finishAndExport() {
        if (this.phase !== 'starting' && this.phase !== 'drawing' && this.phase !== 'waiting') return;
        if (!this.canProcess()) return;
        this.requested = 'done';
        if (this.phase === 'waiting' && this.hasCompletedFrame) void this.exportFrame();
    }

    private advance() {
        if (this.requested === 'cancelled') {
            this.finalize('cancelled');
        } else if (this.requested === 'done' && this.hasCompletedFrame) {
            void this.exportFrame();
        } else {
            this.phase = 'waiting';
            this.frameRequest = window.requestAnimationFrame(this.tick);
        }
    }

    private tick = () => {
        if (this.phase !== 'waiting') return;
        this.frameRequest = undefined;
        this.phase = 'drawing';
        try {
            this.clock.tick();
            this.entityManager.processRemovals();
            if (this.canProcess() && this.needsResize) {
                this.needsResize = false;
                if (this.#config.renderMethod === 'realtime') this.#resolution = this.sizeCanvas(this.#config);
                this.entityManager.resize(this.#resolution);
            }
            if (this.canProcess()) this.update();
            if (this.canProcess()) this.lateUpdate();
            if (this.canProcess()) this.entityManager.execute(this.frameData);
            if (this.canProcess()) this.entityManager.finish();
            this.hasCompletedFrame = this.canProcess();
            if (this.hasCompletedFrame && this.reporter?.onTickEnd) {
                const {frame, fps, sample} = this.frameData;
                const {renderMethod, samples} = this.#config;
                const durationMs = Clock.now() - this.runStartedAt;
                this.reporter.onTickEnd(
                    renderMethod === 'realtime' ? {renderMethod, frame, fps, durationMs} : {renderMethod, frame, sample, samples, durationMs},
                );
            }
            this.advance();
        } catch (error) {
            this.finalize('error', [error]);
        }
    };

    private cancelFrame() {
        if (this.frameRequest !== undefined) {
            window.cancelAnimationFrame(this.frameRequest);
            this.frameRequest = undefined;
        }
    }

    private async exportFrame() {
        this.phase = 'exporting';
        try {
            this.cancelFrame();
            await this.export();
            this.reporter?.onExportComplete?.({durationMs: Clock.now() - this.runStartedAt});
        } catch (error) {
            this.finalize('error', [error]);
            return;
        }
        this.finalize('done');
    }

    private sizeCanvas(config: Readonly<ConfigManager>): Resolution {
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
        if (!isValidCanvasDimension(pixelWidth) || !isValidCanvasDimension(pixelHeight)) {
            throw new Error(`Invalid drawing-buffer size ${pixelWidth} x ${pixelHeight}. Each dimension must be between 1 and ${MAX_CANVAS_DIMENSION} pixels.`);
        }

        // Assigning a canvas dimension resets its backing buffer, even when the value is unchanged.
        if (this.#canvas.width !== pixelWidth) this.#canvas.width = pixelWidth;
        if (this.#canvas.height !== pixelHeight) this.#canvas.height = pixelHeight;
        this.#canvas.style.width = width + 'px';
        this.#canvas.style.height = height + 'px';

        return Object.freeze({width: this.#canvas.width, height: this.#canvas.height, aspectRatio: width / height, devicePixelRatio});
    }

    toggleFullscreen() {
        if (!this.#config.canToggleFullscreen) return;

        if (!this.state.isFullscreen) {
            if (document.documentElement.requestFullscreen) {
                document.documentElement.requestFullscreen();
            } else if ((document.documentElement as any).msRequestFullscreen) {
                (document.documentElement as any).msRequestFullscreen();
            } else if ((document.documentElement as any).mozRequestFullScreen) {
                (document.documentElement as any).mozRequestFullScreen();
            } else if ((document.documentElement as any).webkitRequestFullscreen) {
                (document.documentElement as any).webkitRequestFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if ((document as any).msExitFullscreen) {
                (document as any).msExitFullscreen();
            } else if ((document as any).mozCancelFullScreen) {
                (document as any).mozCancelFullScreen();
            } else if ((document as any).webkitExitFullscreen) {
                (document as any).webkitExitFullscreen();
            }
        }
    }

    private update() {
        this.frameData = {
            ...this.frameData,
            deltaTime: this.clock.delta,
            elapsedTime: this.clock.elapsed,
            resolution: this.#resolution,
        };

        if (this.#config.renderMethod === 'realtime') {
            this.frameData.frame++;
            this.frameData.fps = this.calculateFPS(this.frameData.deltaTime);
        }

        if (this.#config.renderMethod === 'offline') {
            this.frameData.sample++;
            this.frameData.frame = this.#config.frame;

            if (this.frameData.sample >= this.#config.samples) {
                this.finishAndExport();
            }
        }

        this.inputsHandler.update();
        if (this.canProcess()) this.entityManager.update(this.frameData);
    }

    private lateUpdate() {
        this.inputsHandler.lateUpdate();
        this.entityManager.lateUpdate(this.frameData);
    }

    private finalize(outcome: Outcome, errors: unknown[] = []) {
        if (this.phase === 'destroyed') return;
        const initialized = this.phase !== 'new';
        this.phase = 'destroyed';
        const completion = this.completion;
        this.completion = undefined;

        const cleanup = [
            () => this.cancelFrame(),
            () => this.handleResize?.cancel(),
            () => {
                if (this.handleResize) window.removeEventListener('resize', this.handleResize);
            },
            () => this.entityManager?.destroy(),
            () => this.inputsHandler?.destroy(),
            () => this.clock?.destroy(),
            () => {
                if (initialized && !this.#config.keepCanvasOnDestroy) this.#canvas.remove();
            },
            () => {
                if (initialized && this.#config.keepCanvasOnDestroy && this.style) retainCanvasStyle(this.#canvas, this.style);
                else this.style?.remove();
            },
        ];
        for (const release of cleanup) {
            try {
                release();
            } catch (error) {
                errors.push(error);
            }
        }

        try {
            const first = errors[0];
            const status = errors.length ? {data: 'error', message: first instanceof Error ? first.message : String(first)} : {data: outcome};
            window.parent.postMessage({type: 'status', ...status}, '*');
        } catch (error) {
            errors.push(error);
        }

        if (errors.length) {
            const failure = errors.length === 1 ? errors[0] : new AggregateError(errors, 'Engine shutdown failed', {cause: errors[0]});
            if (!completion) throw failure;
            completion.reject(failure);
        } else {
            completion?.resolve();
        }
    }
}

export {Engine};
