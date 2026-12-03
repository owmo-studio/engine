import {readFullscreenState} from './document';
import type {EngineState, Resolution} from './engine.interface';
import type {EnginePhase} from './engine.types';
import type {ConfigManager} from '../managers/config-manager';

interface EngineStateSource {
    getPhase(): EnginePhase;
    getConfig(): Readonly<ConfigManager> | undefined;
    getResolution(): Resolution | undefined;
}

export function createEngineState(source: EngineStateSource): EngineState {
    return Object.freeze({
        isHeadless: typeof navigator !== 'undefined' && /\bHeadlessChrome\b/.test(navigator.userAgent),
        get isFullscreen() {
            return readFullscreenState();
        },
        get phase(): EngineState['phase'] {
            const phase = source.getPhase();
            switch (phase) {
                case 'new':
                case 'ready':
                case 'destroyed':
                    return phase;
                default:
                    return 'running';
            }
        },
        get renderMethod() {
            return source.getConfig()?.renderMethod;
        },
        get seed() {
            return source.getConfig()?.seed;
        },
        get resolution() {
            return source.getResolution();
        },
    });
}
