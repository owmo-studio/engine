import {Clock, Engine, type FrameData, type RenderMethod} from '../src';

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
        expect(engine.state.resolution).toMatchObject({width, height, devicePixelRatio});
        expect([engine.canvas.width, engine.canvas.height]).toEqual([width, height]);
        expect([engine.canvas.style.width, engine.canvas.style.height]).toEqual(['1901px', '1080px']);

        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const writeHeight = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        const resize = jest.fn();
        engine.entityManager.register({resize});
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        expect(resize).toHaveBeenCalledWith(engine.state.resolution);
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).not.toHaveBeenCalled();

        resizeWindow(800, 600);
        jest.advanceTimersToNextTimer();
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).not.toHaveBeenCalled();
        expect(engine.state.resolution?.height).toBe(height);
        expect(engine.canvas.height).toBe(engine.state.resolution?.height);
        engine.shutdown();
        await run;
    });

    test('half a CSS pixel at pixel ratio two produces a one-pixel drawing buffer', async () => {
        await engine.init({fitMode: 'exact', width: 0.5, height: 0.5, devicePixelRatio: 2});
        expect([engine.canvas.width, engine.canvas.height]).toEqual([1, 1]);
    });

    test('accepts the largest representable canvas dimension', async () => {
        // Observe the requested dimension without allocating a backing buffer.
        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set').mockImplementation(() => {});
        await engine.init({fitMode: 'exact', width: 2 ** 31 - 1, height: 1, devicePixelRatio: 1});
        expect(writeWidth).toHaveBeenCalledWith(2 ** 31 - 1);
    });

    test.each([
        [1, 100, 0.5, '0 x 50'],
        [100, 1, 0.5, '50 x 0'],
        [100, Number.MAX_VALUE, 2, '200 x Infinity'],
        [2 ** 31, 1, 1, '2147483648 x 1'],
        [2 ** 32, 1, 1, '4294967296 x 1'],
        [1, 2 ** 30, 2, '2 x 2147483648'],
    ] as const)('rejects CSS size %s x %s at pixel ratio %s before writing either axis', async (width, height, devicePixelRatio, result) => {
        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const writeHeight = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        await expect(engine.init({fitMode: 'exact', width, height, devicePixelRatio})).rejects.toThrow(`Invalid drawing-buffer size ${result}`);
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).not.toHaveBeenCalled();
    });

    test('aspect fit with padding reports the integer canvas dimensions', async () => {
        await engine.init({fitMode: 'aspect', aspectRatio: 1.5, devicePixelRatio: 0.5, canvasPadding: 0.1});
        const cssWidth = Math.min(window.innerWidth, window.innerHeight * 1.5);
        const cssHeight = cssWidth / 1.5;
        const padding = cssHeight * 0.5 * 0.1;
        expect(engine.state.resolution?.width).toBe(Math.trunc(cssWidth * 0.5 - padding));
        expect(engine.state.resolution?.height).toBe(Math.trunc(cssHeight * 0.5 - padding));
        expect(engine.canvas.width).toBe(engine.state.resolution?.width);
        expect(engine.canvas.height).toBe(engine.state.resolution?.height);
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
        const initial = {...engine.state.resolution};
        const widthWrites = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const heightWrites = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        const events: string[] = [];
        const checkSize = () => {
            expect(engine.state.resolution).toEqual(initial);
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
        const state = engine.state;
        resizeWindow(800, 600);
        await engine.init({renderMethod: 'realtime', fitMode: 'fill', devicePixelRatio: 1});
        const sizes: number[][] = [];
        engine.entityManager.register({resize: ({width, height}) => sizes.push([width, height])});
        resizeWindow(640, 480);
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const writeHeight = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        resizeWindow(640, 240);
        jest.advanceTimersToNextTimer();
        resizeWindow(320, 240);
        jest.advanceTimersToNextTimer();
        expect(sizes).toEqual([
            [640, 480],
            [640, 240],
            [320, 240],
        ]);
        expect(writeWidth.mock.calls).toEqual([[320]]);
        expect(writeHeight.mock.calls).toEqual([[240]]);
        expect(engine.state).toBe(state);
        expect(Object.isFrozen(state)).toBe(true);
        expect(Object.isFrozen(state.resolution)).toBe(true);
        expect(state.resolution).toMatchObject({width: 320, height: 240});
        expect([engine.canvas.width, engine.canvas.height]).toEqual([320, 240]);
        engine.shutdown();
        await run;
    });

    test.each([
        [1, '7 x 0'],
        [2 ** 31 + 4, '4 x 2147483648'],
    ] as const)('resizing to viewport height %s rejects the run before writing either axis', async (height, result) => {
        resizeWindow(4, 2);
        await engine.init({fitMode: 'fill', canvasPadding: 0.5, devicePixelRatio: 1});
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        expect([engine.canvas.width, engine.canvas.height]).toEqual([3, 1]);

        const writeWidth = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
        const writeHeight = jest.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
        resizeWindow(8, height);
        jest.advanceTimersToNextTimer();
        await expect(run).rejects.toThrow(`Invalid drawing-buffer size ${result}`);
        expect(writeWidth).not.toHaveBeenCalled();
        expect(writeHeight).not.toHaveBeenCalled();
    });

    describe('render configuration sources', () => {
        const originalUrl = window.location.href;

        function setUrlConfig(config: unknown) {
            const url = new URL(originalUrl);
            url.searchParams.set('config', JSON.stringify(config));
            window.history.replaceState(null, '', url);
        }

        afterEach(() => window.history.replaceState(null, '', originalUrl));

        test.each([null, 'abc', 0, false, ['ink'], undefined])('rejects %p as the artwork config', async value => {
            setUrlConfig({});
            // @ts-expect-error Exercise invalid arguments from JavaScript callers.
            await expect(engine.init(value)).rejects.toThrow(/artwork config.*object/i);
        });

        test.each([null, 'abc', 0, false, ['ink']])('rejects %p as the URL config', async value => {
            setUrlConfig(value);
            await expect(engine.init({})).rejects.toThrow(/URL config.*object/i);
        });

        test('rejects an empty config query parameter', async () => {
            window.history.replaceState(null, '', '?config=');
            await expect(engine.init()).rejects.toThrow(/URL config.*JSON object/i);
        });

        test('accepts empty artwork and URL config objects', async () => {
            setUrlConfig({});
            await engine.init({});
            expect(engine.config.renderMethod).toBe('realtime');
        });

        test('freezes the resolved config and leaves the artwork canvas usable', async () => {
            setUrlConfig({samples: 8});
            const canvas = document.createElement('canvas');
            await engine.init({samples: 1, canvas});
            expect(Object.isFrozen(engine.config)).toBe(true);
            expect(() => {
                // @ts-expect-error JavaScript callers also cannot change the resolved sample limit.
                engine.config.samples = Infinity;
            }).toThrow(TypeError);
            expect(engine.config.samples).toBe(8);
            engine.config.canvas.width = 64;
            expect(canvas.width).toBe(64);
        });

        test.each([
            ['offine', undefined, 'artwork'],
            ['offline', 'offine', 'URL'],
            ['offine', 'offline', 'artwork'],
            [null, 'realtime', 'artwork'],
            ['realtime', 1, 'URL'],
        ] as const)('rejects artwork %p and URL %p when the %s value is invalid', async (artwork, url, source) => {
            if (url !== undefined) setUrlConfig({renderMethod: url});
            const requestFrame = jest.spyOn(window, 'requestAnimationFrame');
            const invalid = source === 'artwork' ? artwork : url;
            const message = `Invalid renderMethod ${JSON.stringify(invalid)} in ${source} config. Expected "offline" or "realtime".`;

            await expect(engine.init({renderMethod: artwork as RenderMethod})).rejects.toThrow(message);
            expect(window.parent.postMessage).toHaveBeenCalledWith({type: 'status', data: 'error', message}, '*');
            expect(requestFrame).not.toHaveBeenCalled();
        });

        test.each([
            ['fitMode', 'stretch', 'fill'],
            ['seed', Infinity, '001'],
            ['css', false, ''],
            ['width', 0, 1],
            ['height', '1', 1],
            ['aspectRatio', -1, 1],
            ['devicePixelRatio', NaN, 1],
            ['canvasPadding', 0.51, 0.5],
            ['canToggleFullscreen', 1, true],
            ['keepCanvasOnDestroy', 'false', false],
            ['debounceResizeMs', Infinity, 0],
            ['frame', Number.MAX_SAFE_INTEGER + 1, 0],
            ['samples', 0, 1],
            ['framerate', '30', 30],
            ['fixedRate', 0, 60],
            ['fixedRate', Infinity, 60],
            ['fixedRate', Number.MIN_VALUE, 60],
            ['maxFixedSteps', 1.5, 5],
            ['maxFixedSteps', Number.MAX_SAFE_INTEGER + 1, 5],
        ] as const)('a valid URL override cannot mask invalid artwork %s in realtime mode', async (option, invalid, valid) => {
            setUrlConfig({[option]: valid});
            await expect(engine.init({renderMethod: 'realtime', [option]: invalid})).rejects.toThrow(new RegExp(`Invalid ${option} .* in artwork config`));
        });

        test.each([
            ['fitMode', null],
            ['seed', null],
            ['css', {}],
            ['width', '512'],
            ['height', -1],
            ['aspectRatio', null],
            ['devicePixelRatio', 0],
            ['canvasPadding', -0.01],
            ['canToggleFullscreen', 'false'],
            ['keepCanvasOnDestroy', null],
            ['debounceResizeMs', '10'],
            ['frame', 1.5],
            ['samples', '2'],
            ['framerate', -1],
            ['fixedRate', -1],
            ['fixedRate', '60'],
            ['maxFixedSteps', 0],
            ['maxFixedSteps', -1],
        ] as const)('rejects invalid URL %s in realtime mode', async (option, invalid) => {
            setUrlConfig({[option]: invalid});
            await expect(engine.init({renderMethod: 'realtime'})).rejects.toThrow(new RegExp(`Invalid ${option} .* in URL config`));
        });

        test('URL switches a realtime artwork to offline fast-forward and overrides the fixed settings', async () => {
            setUrlConfig({renderMethod: 'offline', frame: 1, framerate: 30, fixedRate: 120, maxFixedSteps: 1});
            await engine.init({renderMethod: 'realtime', fixedRate: 60, maxFixedSteps: 3});
            expect(engine.config).toMatchObject({fixedRate: 120, maxFixedSteps: 1});
            const fixedUpdate = jest.fn();
            engine.entityManager.register({fixedUpdate});
            const run = engine.run();
            jest.advanceTimersToNextTimer();
            await run;
            expect(fixedUpdate).toHaveBeenCalledTimes(4);
        });

        test.each([0, '', '001', -1.5, '0x00Ab', '00Ab'])('preserves the exact seed %p from artwork and URL config', async seed => {
            await engine.init({seed});
            expect(engine.state.seed).toBe(seed);
            engine.shutdown();

            engine = new Engine();
            setUrlConfig({seed});
            await engine.init({seed: 'overridden'});
            expect(engine.state.seed).toBe(seed);
        });

        test('an empty URL stylesheet clears the artwork CSS', async () => {
            setUrlConfig({css: ''});
            await engine.init({css: 'canvas { opacity: 0.5; }'});
            expect(engine.config.css).toBe('');
        });

        test('uses the iframe-created artwork canvas without selecting its rendering context', async () => {
            const iframe = document.body.appendChild(document.createElement('iframe'));
            try {
                const canvas = iframe.contentDocument!.createElement('canvas');
                const getContext = jest.spyOn(canvas, 'getContext');
                await engine.init({canvas});
                expect(engine.canvas).toBe(canvas);
                expect(getContext).not.toHaveBeenCalled();
            } finally {
                iframe.remove();
            }
        });

        test('rejects a non-canvas artwork element', async () => {
            // @ts-expect-error Exercise the runtime check for JavaScript callers.
            await expect(engine.init({canvas: document.createElement('div')})).rejects.toThrow(/canvas.*artwork config.*HTMLCanvasElement/);
        });

        test.each([null, '#canvas'])('rejects URL canvas %p before resizing or moving the artwork canvas', async value => {
            const parent = document.createElement('section');
            const canvas = parent.appendChild(document.createElement('canvas'));
            const size = [canvas.width, canvas.height];
            setUrlConfig({canvas: value});
            await expect(engine.init({canvas})).rejects.toThrow(/canvas.*URL config.*artwork/i);
            expect(canvas.parentNode).toBe(parent);
            expect([canvas.width, canvas.height]).toEqual(size);
        });

        test('offline mode rejects a negative resize delay', async () => {
            setUrlConfig({debounceResizeMs: -1});
            await expect(engine.init({renderMethod: 'offline'})).rejects.toThrow(/Invalid debounceResizeMs -1 in URL config/);
        });

        test('URL false flags and zero resize delay override artwork settings', async () => {
            const overrides = {canToggleFullscreen: false, keepCanvasOnDestroy: false, debounceResizeMs: 0};
            setUrlConfig(overrides);
            await engine.init({canToggleFullscreen: true, keepCanvasOnDestroy: true, debounceResizeMs: 2.5});
            expect(engine.config).toMatchObject(overrides);
        });

        test('rejects an unknown artwork option before applying URL config', async () => {
            setUrlConfig({renderMethod: 'offline'});
            const artwork = {renderMethod: 'realtime', imageKey: 'portrait'} as const;
            await expect(engine.init(artwork)).rejects.toThrow(/imageKey.*artwork config/);
        });

        test('rejects an unknown option inside URL config', async () => {
            setUrlConfig({renderMethd: 'offline'});
            await expect(engine.init()).rejects.toThrow(/renderMethd.*URL config/);
        });

        test('reads engine overrides while leaving ordinary query parameters to the artwork', async () => {
            const url = new URL('?imageKey=001&export&samples=99', originalUrl);
            url.searchParams.set('config', JSON.stringify({samples: 4}));
            window.history.replaceState(null, '', url);

            await engine.init({samples: 2});
            expect(engine.config.samples).toBe(4);
            expect(engine.config).not.toHaveProperty('userConfig');
            expect(engine.config).not.toHaveProperty('imageKey');
            expect(window.location.search).toBe(url.search);
        });
    });

    test.each([NaN, -Infinity, -1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects offline sample count %s during init', async samples => {
        await expect(engine.init({renderMethod: 'offline', samples})).rejects.toThrow(/samples/);
        expect(window.parent.postMessage).toHaveBeenCalledWith(expect.objectContaining({data: 'error'}), '*');
        expect(document.querySelector('style, canvas')).toBeNull();
    });

    test.each([NaN, Infinity, 0, -1])('rejects offline framerate %s during init', async framerate => {
        await expect(engine.init({renderMethod: 'offline', framerate})).rejects.toThrow(/framerate/);
    });

    test('remove before run destroys the entity immediately and only once', async () => {
        await engine.init({renderMethod: 'offline'});
        const entity = {start: jest.fn(), destroy: jest.fn()};
        engine.entityManager.register(entity);
        expect(engine.entityManager.queueDestroy(entity)).toBe(true);
        expect(entity.destroy).toHaveBeenCalledTimes(1);
        expect(engine.entityManager.queueDestroy(entity)).toBe(false);

        const run = engine.run();
        jest.advanceTimersToNextTimer();
        await run;
        expect(entity.start).not.toHaveBeenCalled();
        expect(entity.destroy).toHaveBeenCalledTimes(1);
    });

    test('self-removal lets both entities finish the tick and takes effect before the next resize', async () => {
        await engine.init();
        const calls: string[] = [];
        const first = {
            update: () => {
                calls.push('first update');
                expect(engine.entityManager.queueDestroy(first)).toBe(true);
                expect(engine.entityManager.queueDestroy(first)).toBe(false);
            },
            finish: () => calls.push('first finish'),
            destroy: () => calls.push('first destroy'),
        };
        engine.entityManager.register(first);
        engine.entityManager.register({
            resize: () => calls.push('resize'),
            update: () => calls.push('second update'),
            destroy: () => calls.push('second destroy'),
        });

        const run = engine.run();
        jest.advanceTimersToNextTimer();
        expect(calls).toEqual(['resize', 'first update', 'second update', 'first finish']);
        calls.length = 0;
        resizeWindow(640, 480);
        jest.advanceTimersToNextTimer();
        engine.shutdown();
        await run;
        expect(calls).toEqual(['first destroy', 'resize', 'second update', 'second destroy']);
    });

    test.each(['realtime', 'offline'] as const)('%s hooks share a read-only snapshot without changing progress', async renderMethod => {
        const offline = renderMethod === 'offline';
        await engine.init(offline ? {renderMethod, frame: 7, samples: 3} : {renderMethod});
        const updates: FrameData[] = [];
        const lateUpdates: FrameData[] = [];
        const draws: FrameData[] = [];
        const progress: number[] = [];
        const exported = jest.fn(async () => {});
        engine.export = exported;
        engine.reporter = {onTickEnd: info => progress.push(info.renderMethod === 'offline' ? info.sample : info.frame)};
        engine.entityManager.register({
            update(data) {
                updates.push(data);
                expect(() => {
                    // @ts-expect-error The sample counter is read-only in both TypeScript and JavaScript.
                    data.sample = 0;
                }).toThrow(TypeError);
                expect(Reflect.set(data, 'frame', 999)).toBe(false);
            },
        });
        engine.entityManager.register({lateUpdate: data => lateUpdates.push(data), execute: data => draws.push(data)});
        const run = engine.run();
        for (let i = 0; i < 3; i++) {
            expect(exported).not.toHaveBeenCalled();
            jest.advanceTimersToNextTimer();
        }
        engine.shutdown();
        await run;
        expect(exported).toHaveBeenCalledTimes(offline ? 1 : 0);
        expect(progress).toEqual([1, 2, 3]);
        expect(new Set(updates).size).toBe(3);
        for (const [i, data] of updates.entries()) {
            expect(Object.isFrozen(data)).toBe(true);
            expect(Object.isFrozen(data.resolution)).toBe(true);
            expect(lateUpdates[i]).toBe(data);
            expect(draws[i]).toBe(data);
            expect(data).toMatchObject(offline ? {frame: 7, sample: i + 1} : {frame: i + 1, sample: 0});
        }
    });

    test.each([
        [0, 1e-310, 0],
        [30, 30000 / 1001, 1001],
        [-30, 30000 / 1001, -1001],
    ])('offline frame %s at %s fps gives every sample exactly %s ms', async (frame, framerate, expected) => {
        await engine.init({renderMethod: 'offline', framerate, frame, samples: 2});
        const times: number[] = [];
        engine.entityManager.register({execute: data => times.push(data.elapsedTime)});
        const run = engine.run();
        jest.advanceTimersToNextTimer();
        jest.advanceTimersToNextTimer();
        await run;
        expect(times).toEqual([expected, expected]);
    });

    test.each([
        [1, 1e-310],
        [-2, 1e-305],
    ])('rejects offline timestamp overflow during init for frame %s at %s fps', async (frame, framerate) => {
        await expect(engine.init({renderMethod: 'offline', frame, framerate})).rejects.toThrow(
            `Offline timestamp must be finite for frame ${frame} at ${framerate} fps.`,
        );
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
