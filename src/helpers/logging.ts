import type {EngineState, Reporter} from '../core/engine.interface';

const lastRealtimeLogMs = new WeakMap<EngineState, number>();

function formatElapsedTime(elapsedTime: number) {
    const totalSeconds = Math.floor(elapsedTime / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return [hours.toString().padStart(2, '0'), minutes.toString().padStart(2, '0'), seconds.toString().padStart(2, '0')].join(':');
}

export const consoleReporter = {
    onFastForwardProgress(info) {
        console.log(`Offline | Frame ${info.frame} | Step ${info.step}/${info.steps} | ${formatElapsedTime(info.durationMs)}`);
    },
    onTickEnd(info) {
        if (info.renderMethod === 'realtime') {
            const previous = lastRealtimeLogMs.get(info.state);
            if (previous !== undefined && info.durationMs - previous < 1000) return;
            lastRealtimeLogMs.set(info.state, info.durationMs);
            console.log(`Realtime | Frame ${info.frame} | ${info.fps.toFixed(1)} FPS`);
            return;
        }

        let progress = `Sample ${info.sample}`;
        if (info.samples !== Infinity) {
            const percent = Math.floor((info.sample / info.samples) * 100);
            progress += `/${info.samples} (${percent}%)`;
        }
        console.log(`Offline | Frame ${info.frame} | ${progress} | ${formatElapsedTime(info.durationMs)}`);
    },
    onExportComplete({durationMs, exported}) {
        console.log(`${exported ? 'Exported' : 'Completed'} | Total time: ${formatElapsedTime(durationMs)}`);
    },
} satisfies Reporter;
