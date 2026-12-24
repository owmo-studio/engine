import type {FixedStep, Resolution} from './engine.interface';

const STEP_TOLERANCE = 1e-9;

export class FixedClock {
    private step = 0;
    private remainder = 0;
    private readonly deltaTime: number;

    constructor(private readonly rate: number) {
        this.deltaTime = 1000 / rate;
    }

    get completedSteps() {
        return this.step;
    }

    calculateFastForwardTarget(frame: number, framerate: number) {
        if (frame < 0) throw new Error(`Offline fixedUpdate requires a nonnegative frame. Received ${frame}.`);
        if (frame === 0) return 0;
        const steps = frame * (this.rate / framerate);
        const fastForwardTarget = Math.floor(steps + Math.min(STEP_TOLERANCE, steps * Number.EPSILON));
        if (!Number.isSafeInteger(fastForwardTarget)) throw new Error(`Offline fixedUpdate step count exceeds the safe integer range for frame ${frame}.`);
        return fastForwardTarget;
    }

    realtimeSteps(deltaMs: number, limit: number) {
        const available = this.remainder + deltaMs / this.deltaTime;
        const wholeSteps = Math.floor(available + STEP_TOLERANCE);
        this.remainder = Number.isFinite(available) ? available - wholeSteps : 0;
        return Math.min(wholeSteps, limit);
    }

    next(resolution: Resolution): FixedStep {
        this.step++;
        return Object.freeze({
            step: this.step,
            deltaTime: this.deltaTime,
            elapsedTime: (this.step * 1000) / this.rate,
            resolution,
        });
    }
}
