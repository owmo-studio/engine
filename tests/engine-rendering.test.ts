import {Clock, Engine} from '../src';

describe('Engine rendering', () => {
    let engine: Engine;

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
        engine = new Engine();
    });

    afterEach(() => {
        engine.shutdown();
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    test.each([
        [1, 1901, 1080],
        [1.5, 2851, 1620],
    ])('exact sizing uses the requested CSS dimensions at pixel ratio %s', async (devicePixelRatio, width, height) => {
        await engine.init({fitMode: 'exact', width: 1901, height: 1080, devicePixelRatio});
        expect(engine.resolution).toMatchObject({width, height, devicePixelRatio});
        expect([engine.canvas.width, engine.canvas.height]).toEqual([width, height]);
        expect([engine.canvas.style.width, engine.canvas.style.height]).toEqual(['1901px', '1080px']);

        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const writeHeight = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        const resize = jest.fn();
        engine.entityManager.register({resize});
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        expect(resize).toHaveBeenCalledWith(engine.resolution);
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).not.toHaveBeenCalled();

        engine.config.height = 800;
        window.dispatchEvent(new Event('resize'));
        jest.advanceTimersByTime(0);
        jest.advanceTimersToNextTimer();
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).toHaveBeenCalledTimes(1);
        expect(engine.resolution.height).toBe(800 * devicePixelRatio);
        expect(engine.canvas.height).toBe(engine.resolution.height);
        engine.shutdown();
        await run;
    });

    test('aspect fit with padding reports the integer canvas dimensions', async () => {
        await engine.init({fitMode: 'aspect', aspectRatio: 1.5, devicePixelRatio: 0.5, canvasPadding: 0.1});
        const cssWidth = Math.min(window.innerWidth, window.innerHeight * 1.5);
        const cssHeight = cssWidth / 1.5;
        const padding = cssHeight * 0.5 * 0.1;
        expect(engine.resolution.width).toBe(Math.trunc(cssWidth * 0.5 - padding));
        expect(engine.resolution.height).toBe(Math.trunc(cssHeight * 0.5 - padding));
        expect(engine.canvas.width).toBe(engine.resolution.width);
        expect(engine.canvas.height).toBe(engine.resolution.height);
    });

    function resizeWindow(width: number, height: number) {
        jest.replaceProperty(window, 'innerWidth', width);
        jest.replaceProperty(window, 'innerHeight', height);
        window.dispatchEvent(new Event('resize'));
        jest.advanceTimersByTime(0);
    }

    test.each(['fill', 'aspect', 'exact'] as const)('offline %s keeps the init size through export and notifies entities once', async fitMode => {
        resizeWindow(800, 600);
        await engine.init({renderMethod: 'offline', fitMode, aspectRatio: 1, samples: 2, devicePixelRatio: 0.5});
        const initial = {...engine.resolution};
        const widthWrites = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const heightWrites = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        const events: string[] = [];
        const checkSize = () => {
            expect(engine.resolution).toEqual(initial);
            expect([engine.canvas.width, engine.canvas.height]).toEqual([initial.width, initial.height]);
        };
        engine.entityManager.register({
            resize: resolution => {
                expect(resolution).toEqual(initial);
                events.push('resize');
            },
            execute: ({sample}) => {
                checkSize();
                events.push('draw ' + sample);
            },
        });
        engine.export = async () => {
            resizeWindow(400, 300);
            checkSize();
            events.push('export');
        };

        resizeWindow(640, 480);
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        resizeWindow(320, 240);
        jest.advanceTimersToNextTimer();
        await run;
        expect(events).toEqual(['resize', 'draw 1', 'draw 2', 'export']);
        expect(widthWrites).not.toHaveBeenCalled();
        expect(heightWrites).not.toHaveBeenCalled();
    });

    test('realtime fill reads the viewport on the first frame and on later window resize events', async () => {
        resizeWindow(800, 600);
        await engine.init({renderMethod: 'realtime', fitMode: 'fill', devicePixelRatio: 1});
        const sizes: number[][] = [];
        engine.entityManager.register({resize: ({width, height}) => sizes.push([width, height])});
        resizeWindow(640, 480);
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        resizeWindow(320, 240);
        jest.advanceTimersToNextTimer();
        expect(sizes).toEqual([[640, 480], [320, 240]]);
        expect([engine.canvas.width, engine.canvas.height]).toEqual([320, 240]);
        engine.shutdown();
        await run;
    });

    test.each([NaN, Infinity, -1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects offline sample count %s during init', async samples => {
        await expect(engine.init({renderMethod: 'offline', samples})).rejects.toThrow(/samples/);
        expect(window.parent.postMessage).toHaveBeenCalledWith(expect.objectContaining({data: 'error'}), '*');
        expect(document.querySelector('style, canvas')).toBeNull();
    });

    test.each([NaN, Infinity, 0, -1])('rejects offline framerate %s during init', async framerate => {
        await expect(engine.init({renderMethod: 'offline', framerate})).rejects.toThrow(/framerate/);
    });

    test('fractional offline framerate sets one timestamp for every sample of a frame', async () => {
        const framerate = 30000 / 1001;
        await engine.init({renderMethod: 'offline', framerate, frame: 30, samples: 2});
        const times: number[] = [];
        engine.entityManager.register({execute: data => times.push(data.elapsedTime)});
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        jest.advanceTimersToNextTimer();
        await run;
        expect(times).toHaveLength(2);
        expect(times[0]).toBeCloseTo(1001);
        expect(times[1]).toBe(times[0]);
    });

    test('realtime FPS averages the last 60 frame durations in milliseconds for each run', async () => {
        let now = 0;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        let fps = 0;
        const record = {
            update: (frame: {fps: number}) => {
                fps = frame.fps;
            },
        };
        await engine.init();
        engine.entityManager.register(record);
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        expect(fps).toBe(0);
        for (let i = 0; i < 60; ++i) {
            now += 20;
            jest.advanceTimersToNextTimer();
        }
        expect(fps).toBeCloseTo(50);
        now += 40;
        jest.advanceTimersToNextTimer();
        expect(fps).toBeCloseTo(60000 / (59 * 20 + 40));
        engine.shutdown();
        await run;

        engine = new Engine();
        await engine.init();
        engine.entityManager.register({update: record.update});
        const secondRun = engine.run();
        now += 100;
        jest.advanceTimersToNextTimer();
        expect(fps).toBeCloseTo(10);
        engine.shutdown();
        await secondRun;
    });
});
