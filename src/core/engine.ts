import {Clock} from './clock';
import {releaseCanvasStyle, retainCanvasStyle} from './retained-canvas-styles';
import {Utils} from '../helpers/utils';
import {ConfigManager} from '../managers/config-manager';
import {EntityManager} from '../managers/entity-manager';
import {InputsHandler} from '../interaction/inputs-handler';

import {Resolution, FrameData, Configuration} from './engine.interface';

import * as ERR from './engine.errors';
import {createFPSCalculator} from '../helpers/fps';
import {logFrameFPS, logRenderTime, logSampleProgress} from '../helpers/logging';

type Phase = 'new' | 'ready' | 'starting' | 'waiting' | 'drawing' | 'exporting' | 'destroyed';
type Outcome = 'done' | 'cancelled' | 'error';

class Engine {
    constructor() {}

    #canvas!: HTMLCanvasElement;
    get canvas() {
        return this.#canvas;
    }

    #resolution!: Resolution;
    get resolution() {
        return this.#resolution;
    }

    entityManager!: EntityManager;
    inputsHandler!: InputsHandler;

    #config!: ConfigManager;

    get config() {
        return this.#config;
    }

    get seed() {
        return this.#config.seed;
    }

    private readonly calculateFPS = createFPSCalculator();
    private clock!: Clock;
    private timer!: Clock;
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

    async init(params?: Configuration) {
        if (this.phase === 'destroyed') throw new Error(ERR.IS_DESTROYED);
        if (this.phase !== 'new') throw new Error(ERR.IS_INITIALIZED);
        try {
            this.initialize(params);
            this.phase = 'ready';
        } catch (error) {
            this.finalize('error', [error]);
        }
    }

    private initialize(params?: Configuration) {
        this.#config = new ConfigManager(params ?? {});

        const {renderMethod, framerate, frame, samples} = this.#config;
        if (renderMethod === 'offline') {
            if (!Number.isInteger(frame)) throw Error(ERR.MUST_BE_INT.replace('%s', 'frame'));
            if (!Number.isSafeInteger(samples) || samples <= 0) throw Error('samples must be a positive safe integer');
            if (!Number.isFinite(framerate) || framerate <= 0) throw Error('framerate must be a finite positive number');
        }

        this.clock = new Clock();
        if (renderMethod === 'offline') this.clock.setInitialElapsedTime((1000 / framerate) * frame);
        this.timer = new Clock();
        this.inputsHandler = new InputsHandler({target: window}, this.canProcess);
        this.entityManager = new EntityManager(this.canProcess);

        this.style = document.createElement('style');
        this.style.innerHTML = `*{margin:0;padding:0;overflow:clip;background:#000;height:100%;}body{display:flex;justify-content:center;align-items:center;}${this.#config.css ?? ''}`;
        document.body.appendChild(this.style);

        if (renderMethod === 'realtime') {
            this.handleResize = Utils.debounce(() => {
                this.needsResize = true;
            }, this.#config.debounceResizeMs);
            window.addEventListener('resize', this.handleResize);
        }

        this.#canvas = this.#config.canvas;

        this.#resolution = {
            width: this.#config.width,
            height: this.#config.height,
            devicePixelRatio: this.#config.devicePixelRatio,
            aspectRatio: this.#config.aspectRatio,
        };

        this.sizeCanvas();
        document.body.appendChild(this.#canvas);
        // Replace the previous render's CSS only after this canvas has initialized successfully.
        releaseCanvasStyle(this.#canvas);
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
                this.needsResize = true;
                this.entityManager.start();
                if (this.canProcess()) {
                    if (this.#config.renderMethod === 'realtime') this.clock.start();
                    this.timer.start();
                }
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
            this.timer.tick();
            if (this.needsResize) {
                this.needsResize = false;
                if (this.#config.renderMethod === 'realtime') this.sizeCanvas();
                this.entityManager.resize(this.#resolution);
            }
            if (this.canProcess()) this.update();
            if (this.canProcess()) this.lateUpdate();
            if (this.canProcess()) this.entityManager.execute(this.frameData);
            if (this.canProcess()) this.entityManager.finish();
            this.hasCompletedFrame = this.canProcess();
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
            if (this.#config.logRenderInfo) {
                this.timer.tick();
                logRenderTime('Render > Total Time: ', this.timer.elapsed);
            }
        } catch (error) {
            this.finalize('error', [error]);
            return;
        }
        this.finalize('done');
    }

    private sizeCanvas() {
        const {fitMode, canvasPadding} = this.#config;
        const devicePixelRatio = fitMode === 'exact' ? this.#config.devicePixelRatio : this.#resolution.devicePixelRatio;
        let width = fitMode === 'exact' ? this.#config.width : window.innerWidth;
        let height = fitMode === 'exact' ? this.#config.height : window.innerHeight;
        if (fitMode === 'aspect') {
            const aspect = this.#resolution.aspectRatio;
            if (height * aspect < width) width = height * aspect;
            else height = width / aspect;
        }

        const scaledWidth = width * devicePixelRatio;
        const scaledHeight = height * devicePixelRatio;
        const padding = fitMode !== 'exact' && canvasPadding > 0 && canvasPadding <= 0.5 ? Math.min(scaledWidth, scaledHeight) * canvasPadding : 0;
        const pixelWidth = Math.trunc(scaledWidth - padding);
        const pixelHeight = Math.trunc(scaledHeight - padding);

        // Assigning a canvas dimension resets its backing buffer, even when the value is unchanged.
        if (this.#canvas.width !== pixelWidth) this.#canvas.width = pixelWidth;
        if (this.#canvas.height !== pixelHeight) this.#canvas.height = pixelHeight;
        this.#canvas.style.width = width + 'px';
        this.#canvas.style.height = height + 'px';

        this.#resolution.width = this.#canvas.width;
        this.#resolution.height = this.#canvas.height;
        this.#resolution.aspectRatio = width / height;
        this.#resolution.devicePixelRatio = devicePixelRatio;
    }

    isFullscreen() {
        return (
            !document.fullscreenElement &&
            !(document as any).mozFullScreenElement &&
            !(document as any).webkitFullscreenElement &&
            !(document as any).msFullscreenElement
        );
    }

    toggleFullscreen() {
        if (!this.#config.canToggleFullscreen) return;

        if (this.isFullscreen()) {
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
            resolution: this.resolution,
        };

        if (this.#config.renderMethod === 'realtime') {
            this.frameData.frame++;
            this.frameData.fps = this.calculateFPS(this.frameData.deltaTime);

            if (this.#config.logRenderInfo) {
                logFrameFPS(this.frameData.frame, this.frameData.fps);
            }
        }

        if (this.#config.renderMethod === 'offline') {
            this.frameData.sample++;
            this.frameData.frame = this.#config.frame;

            if (this.#config.logRenderInfo) {
                logSampleProgress(this.frameData.sample, this.#config.samples, this.timer.elapsed);
            }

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
            () => this.timer?.destroy(),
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
