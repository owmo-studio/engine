export function createFPSCalculator() {
    const durations: number[] = [];
    const windowSize = 60;
    let next = 0;
    let totalMs = 0;

    return (deltaMs: number) => {
        totalMs -= durations[next] ?? 0;
        durations[next] = deltaMs;
        totalMs += deltaMs;
        next = (next + 1) % windowSize;
        return totalMs > 0 ? (1000 * durations.length) / totalMs : 0;
    };
}
