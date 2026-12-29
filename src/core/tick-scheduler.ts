import type {RenderMethod} from './engine.interface';

const HIDDEN_REALTIME_INTERVAL_MS = 1000 / 60;
const TIMER_WORKER_SOURCE = 'onmessage = ({data: {request, delayMs}}) => setTimeout(() => postMessage(request), delayMs);';

interface TickSchedulerParams {
    onTick: () => void;
    renderMethod: RenderMethod;
    runWhenHidden: boolean;
}

export class TickScheduler {
    private readonly onTick: () => void;
    private readonly renderMethod: RenderMethod;
    private readonly runWhenHidden: boolean;

    private isPending = false;
    private currentRequest = 0;
    private lastTickAt = -Infinity;
    private animationFrameId?: number;
    private timeoutId?: number;

    private channel?: MessageChannel;
    private timerWorker?: Worker;
    private timerWorkerUrl?: string;
    private canUseTimerWorker = true;

    constructor({onTick, renderMethod, runWhenHidden}: TickSchedulerParams) {
        this.onTick = onTick;
        this.renderMethod = renderMethod;
        this.runWhenHidden = runWhenHidden;
        if (runWhenHidden) document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    request() {
        this.cancel();
        this.isPending = true;
        if (!this.runWhenHidden || !document.hidden) this.animationFrameId = window.requestAnimationFrame(this.fire);
        else if (this.renderMethod === 'offline') this.requestImmediately();
        else this.requestAtInterval();
    }

    cancel() {
        this.isPending = false;
        this.currentRequest++;
        if (this.animationFrameId !== undefined) window.cancelAnimationFrame(this.animationFrameId);
        if (this.timeoutId !== undefined) window.clearTimeout(this.timeoutId);
        this.animationFrameId = undefined;
        this.timeoutId = undefined;
    }

    destroy() {
        this.cancel();
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        this.channel?.port1.close();
        this.destroyTimerWorker();
    }

    private requestImmediately() {
        if (!this.channel) {
            this.channel = new MessageChannel();
            this.channel.port1.onmessage = this.handleMessage;
        }
        this.channel.port2.postMessage(this.currentRequest);
    }

    private requestAtInterval() {
        const delayMs = Math.max(0, this.lastTickAt + HIDDEN_REALTIME_INTERVAL_MS - performance.now());
        const timerWorker = this.getTimerWorker();
        if (timerWorker) timerWorker.postMessage({request: this.currentRequest, delayMs});
        else this.timeoutId = window.setTimeout(this.fire, delayMs);
    }

    private getTimerWorker() {
        if (this.timerWorker || !this.canUseTimerWorker) return this.timerWorker;
        try {
            this.timerWorkerUrl = URL.createObjectURL(new Blob([TIMER_WORKER_SOURCE], {type: 'text/javascript'}));
            this.timerWorker = new Worker(this.timerWorkerUrl);
            this.timerWorker.onmessage = this.handleMessage;
            this.timerWorker.onerror = this.handleTimerWorkerError;
        } catch {
            this.canUseTimerWorker = false;
            this.destroyTimerWorker();
        }
        return this.timerWorker;
    }

    private destroyTimerWorker() {
        this.timerWorker?.terminate();
        this.timerWorker = undefined;
        if (this.timerWorkerUrl !== undefined) URL.revokeObjectURL(this.timerWorkerUrl);
        this.timerWorkerUrl = undefined;
    }

    private handleTimerWorkerError = (event: Event) => {
        event.preventDefault();
        this.canUseTimerWorker = false;
        this.destroyTimerWorker();
        if (this.isPending) this.request();
    };

    private handleMessage = ({data}: MessageEvent<number>) => {
        if (this.isPending && data === this.currentRequest) this.fire();
    };

    private handleVisibilityChange = () => {
        if (this.isPending) this.request();
    };

    private fire = () => {
        this.cancel();
        this.lastTickAt = performance.now();
        this.onTick();
    };
}
