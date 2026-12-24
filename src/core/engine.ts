import {debounce} from '../helpers/debounce';
import {InputsHandler} from '../interaction/inputs-handler';
import {ConfigManager} from '../managers/config-manager';
import {EntityManager} from '../managers/entity-manager';
import {applyCanvasSize} from './canvas';
import {Clock} from './clock';
import {FixedClock} from './fixed-clock';
import {releaseRenderStylesheet, retainRenderStylesheet, toggleDocumentFullscreen} from './document';
import {DEFAULT_PAGE_CSS} from '../constants';
import {createEngineState} from './engine.state';

import type {Configuration, FrameData, Reporter, Resolution} from './engine.interface';
import type {EngineOutcome, EnginePhase} from './engine.types';

import {createFPSCalculator} from '../helpers/fps';
import * as ERR from './engine.errors';

const FAST_FORWARD_BATCH_MS = 4;
const defaultExport = async () => {};

class Engine {
    readonly #state = createEngineState({
        getPhase: () => this.phase,
        getConfig: () => this.#config,
        getResolution: () => this.#resolution,
    });

    get state() {
        return this.#state;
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
    private fixedClock!: FixedClock;
    private fastForwardTarget = 0;
    private runStartedAt = 0;
    private frameData: FrameData = {
        deltaTime: 0,
        elapsedTime: 0,
        resolution: this.#resolution,
        sample: 0,
        frame: 0,
        fps: 0,
    };

    private phase: EnginePhase = 'new';
    private requestedOutcome?: 'done' | 'cancelled';
    private frameRequestId?: number;
    private hasCompletedFrame = false;
    private needsResize = false;
    private style?: HTMLStyleElement;
    private handleResize?: (() => void) & {cancel(): void};
    private runCompletion?: {resolve(): void; reject(error: unknown): void};

    private canProcess = () => this.requestedOutcome !== 'cancelled';

    async init(...args: [] | [params: Configuration]) {
        if (this.phase === 'destroyed') throw new Error(ERR.IS_DESTROYED);
        if (this.phase !== 'new') throw new Error(ERR.IS_INITIALIZED);
        try {
            this.setup(args.length ? args[0] : {});
            this.phase = 'ready';
        } catch (error) {
            this.finalize('error', [error]);
        }
    }

    private setup(params: Configuration) {
        const config = Object.freeze(new ConfigManager(params));

        const {renderMethod, framerate, frame} = config;
        this.clock = new Clock();
        this.fixedClock = new FixedClock(config.fixedRate);
        if (renderMethod === 'offline') {
            const elapsedTime = frame === 0 ? 0 : (1000 / framerate) * frame;
            if (!Number.isFinite(elapsedTime)) {
                throw new Error(`Offline timestamp must be finite for frame ${frame} at ${framerate} fps.`);
            }
            this.clock.setInitialElapsedTime(elapsedTime);
        }
        this.inputsHandler = new InputsHandler({target: window, canvas: renderMethod === 'realtime' ? config.canvas : undefined}, this.canProcess);
        this.entityManager = new EntityManager(this.canProcess);

        this.style = document.createElement('style');
        this.style.textContent = DEFAULT_PAGE_CSS + config.css;
        document.body.appendChild(this.style);

        if (renderMethod === 'realtime') {
            this.handleResize = debounce(() => {
                this.needsResize = true;
            }, config.debounceResizeMs);
            window.addEventListener('resize', this.handleResize);
        }

        this.#canvas = config.canvas;
        const resolution = applyCanvasSize(this.#canvas, config);
        document.body.appendChild(this.#canvas);
        releaseRenderStylesheet(this.#canvas);
        this.#resolution = resolution;
        this.#config = config;
    }

    reporter?: Reporter;
    export: () => Promise<void> = defaultExport;

    async run() {
        if (this.phase === 'new') throw new Error(ERR.NOT_INITIALIZED);
        if (this.phase === 'destroyed') throw new Error(ERR.IS_DESTROYED);
        if (this.phase !== 'ready') throw new Error(ERR.IS_RUNNING);
        return new Promise<void>((resolve, reject) => {
            this.runCompletion = {resolve, reject};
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

    shutdown() {
        switch (this.phase) {
            case 'starting':
            case 'drawing':
                this.requestedOutcome = 'cancelled';
                break;
            case 'ready':
            case 'waiting':
                this.finalize('cancelled');
                break;
        }
    }

    finishAndExport() {
        if (this.phase !== 'starting' && this.phase !== 'drawing' && this.phase !== 'waiting') return;
        if (!this.canProcess()) return;
        this.requestedOutcome = 'done';
        if (this.phase === 'waiting' && this.hasCompletedFrame) void this.exportFrame();
    }

    private advance() {
        if (this.requestedOutcome === 'cancelled') {
            this.finalize('cancelled');
        } else if (this.requestedOutcome === 'done' && this.hasCompletedFrame) {
            void this.exportFrame();
        } else {
            this.phase = 'waiting';
            this.frameRequestId = window.requestAnimationFrame(this.tick);
        }
    }

    private tick = () => {
        if (this.phase !== 'waiting') return;
        this.frameRequestId = undefined;
        this.phase = 'drawing';
        try {
            if (this.fastForwardTarget === 0) this.beginFrame();
            if (this.canProcess() && this.fastForwardTarget > 0) this.runFastForwardBatch();
            if (this.canProcess() && this.fastForwardTarget === 0) this.drawFrame();
            this.advance();
        } catch (error) {
            this.finalize('error', [error]);
        }
    };

    private reportTickEnd() {
        if (!this.reporter?.onTickEnd) return;

        const {frame, fps, sample} = this.frameData;
        const {renderMethod, samples} = this.#config;
        const durationMs = Clock.now() - this.runStartedAt;
        if (renderMethod === 'realtime') {
            this.reporter.onTickEnd({state: this.state, renderMethod, frame, fps, durationMs});
        } else {
            this.reporter.onTickEnd({state: this.state, renderMethod, frame, sample, samples, durationMs});
        }
    }

    private cancelFrame() {
        if (this.frameRequestId !== undefined) {
            window.cancelAnimationFrame(this.frameRequestId);
            this.frameRequestId = undefined;
        }
    }

    private async exportFrame() {
        this.phase = 'exporting';
        try {
            this.cancelFrame();
            const exportHook = this.export;
            await exportHook.call(this);
            this.reporter?.onExportComplete?.({durationMs: Clock.now() - this.runStartedAt, exported: exportHook !== defaultExport});
        } catch (error) {
            this.finalize('error', [error]);
            return;
        }
        this.finalize('done');
    }

    toggleFullscreen() {
        if (!this.#config.canToggleFullscreen) return;

        toggleDocumentFullscreen();
    }

    private beginFrame() {
        this.clock.tick();
        this.entityManager.destroyQueuedEntities();
        const {renderMethod, frame, framerate} = this.#config;
        if (this.canProcess() && this.needsResize) {
            this.needsResize = false;
            if (renderMethod === 'realtime') this.#resolution = applyCanvasSize(this.#canvas, this.#config);
            this.entityManager.resize(this.#resolution);
        }
        if (this.canProcess()) this.inputsHandler.update();
        if (!this.canProcess()) return;

        if (renderMethod === 'realtime') {
            this.fixedUpdate();
        } else if (!this.hasCompletedFrame && this.entityManager.hasFixedUpdate()) {
            this.fastForwardTarget = this.fixedClock.calculateFastForwardTarget(frame, framerate);
        }
    }

    private drawFrame() {
        this.update();
        if (this.canProcess()) this.lateUpdate();
        if (this.canProcess()) this.entityManager.execute(this.frameData);
        if (this.canProcess()) this.entityManager.finish();
        this.hasCompletedFrame = this.canProcess();
        if (this.hasCompletedFrame) this.reportTickEnd();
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

        this.entityManager.update(this.frameData);
    }

    private fixedUpdate() {
        if (document.hidden || !this.entityManager.hasFixedUpdate()) return;

        const steps = this.fixedClock.realtimeSteps(this.clock.delta, this.#config.maxFixedSteps);
        for (let i = 0; i < steps && this.canProcess(); i++) {
            this.entityManager.fixedUpdate(this.fixedClock.next(this.#resolution));
        }
    }

    private runFastForwardBatch() {
        const steps = this.fastForwardTarget;
        const deadline = Clock.now() + FAST_FORWARD_BATCH_MS;
        while (this.fixedClock.completedSteps < steps) {
            this.entityManager.fixedUpdate(this.fixedClock.next(this.#resolution));
            if (!this.canProcess()) return;
            if (Clock.now() >= deadline) break;
        }

        const step = this.fixedClock.completedSteps;
        this.reporter?.onFastForwardProgress?.({state: this.state, frame: this.#config.frame, step, steps, durationMs: Clock.now() - this.runStartedAt});
        if (step === steps) this.fastForwardTarget = 0;
    }

    private lateUpdate() {
        this.inputsHandler.lateUpdate();
        this.entityManager.lateUpdate(this.frameData);
    }

    private finalize(outcome: EngineOutcome, errors: unknown[] = []) {
        if (this.phase === 'destroyed') return;
        const initialized = this.phase !== 'new';
        this.phase = 'destroyed';
        const runCompletion = this.runCompletion;
        this.runCompletion = undefined;

        const cleanupSteps = [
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
                if (initialized && this.#config.keepCanvasOnDestroy && this.style) retainRenderStylesheet(this.#canvas, this.style);
                else this.style?.remove();
            },
        ];

        for (const step of cleanupSteps) {
            try {
                step();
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
            if (!runCompletion) throw failure;
            runCompletion.reject(failure);
        } else {
            runCompletion?.resolve();
        }
    }
}

export {Engine};
