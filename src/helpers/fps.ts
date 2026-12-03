import {FPS_SAMPLE_COUNT} from '../constants';

export function createFPSCalculator() {
    const durations: number[] = [];
    let sampleIndex = 0;
    let totalMs = 0;

    return (deltaMs: number) => {
        totalMs -= durations[sampleIndex] ?? 0;
        durations[sampleIndex] = deltaMs;
        totalMs += deltaMs;
        sampleIndex = (sampleIndex + 1) % FPS_SAMPLE_COUNT;
        return totalMs > 0 ? (1000 * durations.length) / totalMs : 0;
    };
}
