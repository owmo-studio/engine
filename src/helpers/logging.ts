import type {Reporter} from '../core/engine.interface';

function formatElapsedTime(elapsedTime: number) {
    const totalSeconds = Math.floor(elapsedTime / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return [hours.toString().padStart(2, '0'), minutes.toString().padStart(2, '0'), seconds.toString().padStart(2, '0')].join(':');
}

export const consoleReporter = {
    onTickEnd(info) {
        if (info.renderMethod === 'realtime') {
            console.log(`FPS: ${info.fps}, Frame: ${info.frame}`);
        } else if (info.samples !== Infinity) {
            const percent = Math.floor((info.sample / info.samples) * 100);
            console.log(`Render > Sample: ${info.sample} / ${info.samples} | ${formatElapsedTime(info.durationMs)} | ${percent}%`);
        }
    },
    onExportComplete({durationMs}) {
        console.log(`Render > Total Time: ${formatElapsedTime(durationMs)}`);
    },
} satisfies Reporter;
