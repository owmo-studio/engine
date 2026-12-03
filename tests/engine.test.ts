import {Engine} from '../src';
import * as ERR from '../src/core/engine.errors';

describe('Engine', () => {
    let engine: Engine;

    beforeEach(() => {
        jest.replaceProperty(window, 'innerWidth', 100);
        jest.replaceProperty(window, 'innerHeight', 50);
        jest.replaceProperty(window, 'devicePixelRatio', 2);
        engine = new Engine();
    });

    afterEach(() => {
        engine.shutdown();
        jest.restoreAllMocks();
    });

    test('reports fullscreen state and toggles in the matching direction', async () => {
        const state = engine.state;
        expect(state.isFullscreen).toBe(false);
        await engine.init();
        const requestFullscreen = jest.fn();
        const exitFullscreen = jest.fn();
        Object.assign(document.documentElement, {requestFullscreen});
        Object.assign(document, {exitFullscreen});
        try {
            engine.toggleFullscreen();
            expect(requestFullscreen).toHaveBeenCalledTimes(1);
            expect(exitFullscreen).not.toHaveBeenCalled();

            Object.defineProperty(document, 'fullscreenElement', {configurable: true, value: document.documentElement});
            expect(state.isFullscreen).toBe(true);
            engine.toggleFullscreen();
            expect(requestFullscreen).toHaveBeenCalledTimes(1);
            expect(exitFullscreen).toHaveBeenCalledTimes(1);
        } finally {
            Reflect.deleteProperty(document, 'fullscreenElement');
            Reflect.deleteProperty(document, 'exitFullscreen');
            Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
        }
    });

    test('before init only the environment and phase are available and run rejects', async () => {
        expect(engine.canvas).toBeUndefined();
        expect(engine.state).toEqual({
            isHeadless: false,
            isFullscreen: false,
            phase: 'new',
            renderMethod: undefined,
            seed: undefined,
            resolution: undefined,
        });
        await expect(engine.run()).rejects.toThrow(ERR.NOT_INITIALIZED);
    });

    test.each([
        ['Mozilla/5.0 HeadlessChrome/158.0 Safari/537.36', true],
        ['Mozilla/5.0 Chrome/158.0 Safari/537.36', false],
    ])('detects the browser environment before init for %s', (agent, expected) => {
        jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
        expect(new Engine().state.isHeadless).toBe(expected);
    });

    test('default initialization sizes the canvas to the viewport at the device pixel ratio', async () => {
        await engine.init();
        expect(engine.canvas).toBeInstanceOf(HTMLCanvasElement);
        expect(engine.state.resolution).toEqual({width: 200, height: 100, aspectRatio: 2, devicePixelRatio: 2});
        expect(engine.state.seed).toMatch(/^0x[0-9a-f]{64}$/);
        expect(engine.config.seed).toBe(engine.state.seed);
        expect(engine.state.renderMethod).toBe('realtime');
        expect([engine.canvas.width, engine.canvas.height]).toEqual([200, 100]);
    });
});
