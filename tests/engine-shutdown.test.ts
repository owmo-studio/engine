import {Clock, consoleReporter, Engine} from '../src';
import * as ERR from '../src/core/engine.errors';

describe('Engine shutdown', () => {
    let engine: Engine;
    let frames: Map<number, FrameRequestCallback>;
    let post: jest.SpyInstance;

    function nextFrame() {
        const entry = frames.entries().next().value;
        if (!entry) throw new Error('No frame scheduled');
        const [id, callback] = entry;
        frames.delete(id);
        callback(0);
    }

    function expectStatus(data: string, message?: string) {
        const status = message === undefined ? {type: 'status', data} : {type: 'status', data, message};
        expect(post.mock.calls).toEqual([[status, '*']]);
    }

    beforeEach(() => {
        engine = new Engine();
        frames = new Map();
        let nextId = 0;
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            const id = nextId++;
            frames.set(id, callback);
            return id;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
            frames.delete(id);
        });
        post = jest.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
        engine.export = jest.fn().mockResolvedValue(undefined);
    });

    afterEach(() => {
        engine.shutdown();
        document.body.replaceChildren();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test.each([1, 2])('draws and finishes all %i offline samples before exporting', async samples => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        await engine.init({renderMethod: 'offline', samples, keepCanvasOnDestroy: true});
        const calls: string[] = [];
        engine.entityManager.register({
            update: ({sample}) => calls.push('update ' + sample),
            lateUpdate: () => calls.push('late'),
            execute: ({sample}) => calls.push('draw ' + sample),
            finish: () => calls.push('finish'),
            destroy: () => calls.push('destroy'),
        });
        engine.export = async () => {
            calls.push('export');
        };
        post.mockImplementation(() => calls.push('done'));
        const run = engine.run();
        const expected = [];
        for (let sample = 1; sample <= samples; sample++) {
            nextFrame();
            expected.push('update ' + sample, 'late', 'draw ' + sample, 'finish');
        }
        await run;
        expect(calls).toEqual([...expected, 'export', 'destroy', 'done']);
        expect(frames.size).toBe(0);
        expectStatus('done');
        expect(log).not.toHaveBeenCalled();
    });

    async function renderSample() {
        const run = engine.run();
        nextFrame();
        await run;
    }

    test('reports each finished tick of an unbounded offline render until explicit export', async () => {
        let now = 1000;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        const onTickEnd = jest.fn();
        const onExportComplete = jest.fn();
        await engine.init({renderMethod: 'offline', frame: 9, samples: Infinity});
        engine.reporter = {onTickEnd, onExportComplete};
        engine.entityManager.register({
            finish() {
                now += 10;
            },
        });
        engine.export = async () => {
            now += 50;
        };
        const run = engine.run();
        nextFrame();
        nextFrame();
        expect(onTickEnd.mock.calls).toEqual([
            [{state: engine.state, renderMethod: 'offline', frame: 9, sample: 1, samples: Infinity, durationMs: 10}],
            [{state: engine.state, renderMethod: 'offline', frame: 9, sample: 2, samples: Infinity, durationMs: 20}],
        ]);
        expect(onExportComplete).not.toHaveBeenCalled();
        engine.finishAndExport();
        await run;
        expect(onExportComplete.mock.calls).toEqual([[{durationMs: 70, exported: true}]]);
        expect(frames.size).toBe(0);
    });

    test.each(['cancel', 'throw'])('skips reporter callbacks when an unbounded tick ends with %s', async action => {
        const reporter = {onTickEnd: jest.fn(), onExportComplete: jest.fn()};
        await engine.init({renderMethod: 'offline', samples: Infinity});
        engine.reporter = reporter;
        engine.entityManager.register({
            finish() {
                if (action === 'throw') throw new Error('draw failed');
                engine.shutdown();
            },
        });
        const run = engine.run();
        nextFrame();
        if (action === 'throw') await expect(run).rejects.toThrow('draw failed');
        else await run;
        expect(reporter.onTickEnd).not.toHaveBeenCalled();
        expect(reporter.onExportComplete).not.toHaveBeenCalled();
    });

    test('a custom reporter receives every realtime frame while the shared preset logs once per second per run', async () => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        let now = 0;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        for (let runIndex = 0; runIndex < 2; runIndex++) {
            engine = new Engine();
            await engine.init();
            const observedFrames: number[] = [];
            engine.reporter = {
                ...consoleReporter,
                onTickEnd(info) {
                    observedFrames.push(info.frame);
                    consoleReporter.onTickEnd(info);
                },
            };
            const run = engine.run();
            for (const delta of [16, 999, 1, 1]) {
                now += delta;
                nextFrame();
            }
            engine.finishAndExport();
            await run;
            expect(observedFrames).toEqual([1, 2, 3, 4]);
            expect(log.mock.calls).toEqual([['Realtime | Frame 1 | 62.5 FPS'], ['Realtime | Frame 3 | 3.0 FPS'], ['Completed | Total time: 00:00:01']]);
            log.mockClear();
        }
    });

    test.each([3, Infinity])('the console preset reports offline progress for a render with %s samples', async samples => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        let now = 0;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        await engine.init({renderMethod: 'offline', frame: 7, samples});
        engine.reporter = consoleReporter;
        engine.export = async () => {
            now = 8263999;
        };
        const run = engine.run();
        nextFrame();
        now = 991500;
        nextFrame();
        if (samples === Infinity) engine.finishAndExport();
        else nextFrame();
        await run;
        const expectedProgress =
            samples === Infinity
                ? ['Offline | Frame 7 | Sample 1 | 00:00:00', 'Offline | Frame 7 | Sample 2 | 00:16:31']
                : [
                      'Offline | Frame 7 | Sample 1/3 (33%) | 00:00:00',
                      'Offline | Frame 7 | Sample 2/3 (66%) | 00:16:31',
                      'Offline | Frame 7 | Sample 3/3 (100%) | 00:16:31',
                  ];
        expect(log.mock.calls.map(([line]) => line)).toEqual([...expectedProgress, 'Exported | Total time: 02:17:43']);
    });

    test('the retained one-sample canvas has the same page layout and custom CSS at done as during the draw', async () => {
        await engine.init({renderMethod: 'offline', keepCanvasOnDestroy: true, css: 'body > canvas:empty { border-top: 3px solid red; }'});
        function presentation() {
            const body = getComputedStyle(document.body);
            return [
                body.backgroundColor,
                body.height,
                body.margin,
                body.display,
                body.justifyContent,
                body.alignItems,
                getComputedStyle(engine.canvas).borderTopWidth,
            ];
        }
        let duringDraw: string[] = [];
        let atDone: string[] = [];
        engine.entityManager.register({
            execute: () => {
                duringDraw = presentation();
            },
        });
        post.mockImplementation(() => {
            atDone = presentation();
        });
        await renderSample();
        expectStatus('done');
        expect(duringDraw).toEqual(['rgb(0, 0, 0)', '100%', '0px', 'flex', 'center', 'center', '3px']);
        expect(atDone).toEqual(duringDraw);
        expect(engine.canvas.isConnected).toBe(true);
    });

    test('reusing a retained canvas replaces its CSS, and discarding it restores the host stylesheet', async () => {
        const hostStyle = document.body.appendChild(document.createElement('style'));
        hostStyle.textContent = 'body { background: white; }';
        const hostBackground = getComputedStyle(document.body).backgroundColor;
        const canvas = document.createElement('canvas');
        for (const color of ['red', 'blue']) {
            engine = new Engine();
            await engine.init({renderMethod: 'offline', canvas, keepCanvasOnDestroy: true, css: 'body { color: ' + color + '; }'});
            await renderSample();
            expect(document.querySelectorAll('style')).toHaveLength(2);
            expect(getComputedStyle(document.body).color).toBe(color);
        }

        engine = new Engine();
        await engine.init({renderMethod: 'offline', canvas});
        expect(document.querySelectorAll('style')).toHaveLength(2);
        await renderSample();
        expect(canvas.isConnected).toBe(false);
        expect([...document.querySelectorAll('style')]).toEqual([hostStyle]);
        expect(getComputedStyle(document.body).backgroundColor).toBe(hostBackground);
    });

    test('removing a retained canvas releases only its stylesheet', async () => {
        await engine.init({renderMethod: 'offline', keepCanvasOnDestroy: true, css: 'body { color: red; }'});
        await renderSample();
        const first = engine.canvas;
        engine = new Engine();
        await engine.init({renderMethod: 'offline', keepCanvasOnDestroy: true, css: 'body { color: blue; }'});
        await renderSample();
        first.remove();
        await Promise.resolve();
        expect(document.querySelectorAll('style')).toHaveLength(1);
        expect(getComputedStyle(document.body).color).toBe('blue');
        engine.canvas.remove();
        await Promise.resolve();
        expect(document.querySelector('style')).toBeNull();
    });

    test('a failed initialization on a retained canvas rolls back only the new stylesheet', async () => {
        await engine.init({renderMethod: 'offline', keepCanvasOnDestroy: true, css: 'body { color: red; }'});
        await renderSample();
        const canvas = engine.canvas;
        const style = document.querySelector('style');
        engine = new Engine();
        jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set').mockImplementationOnce(() => {
            throw Error('resize failed');
        });
        await expect(engine.init({canvas, keepCanvasOnDestroy: true, fitMode: 'exact', width: canvas.width + 1, devicePixelRatio: 1})).rejects.toThrow(
            'resize failed',
        );
        expect(canvas.isConnected).toBe(true);
        expect([...document.querySelectorAll('style')]).toEqual([style]);
        expect(getComputedStyle(document.body).color).toBe('red');
    });

    test.each([0, 1])('cancels queued work after %i completed frames', async count => {
        await engine.init();
        const execute = jest.fn();
        const destroy = jest.fn();
        const entity = {execute, destroy};
        engine.entityManager.register(entity);
        const run = engine.run();
        if (count) nextFrame();
        const [stale] = frames.values();
        engine.entityManager.queueDestroy(entity);
        expect(destroy).not.toHaveBeenCalled();
        engine.shutdown();
        expect(frames.size).toBe(0);
        expect(destroy).toHaveBeenCalledTimes(1);
        stale(0);
        engine.shutdown();
        engine.finishAndExport();
        await run;
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(execute).toHaveBeenCalledTimes(count);
        expect(engine.export).not.toHaveBeenCalled();
        expectStatus('cancelled');
        await expect(engine.run()).rejects.toThrow(ERR.IS_DESTROYED);
    });

    test('Escape on the last offline sample skips the remaining commands, draw, and export', async () => {
        await engine.init({renderMethod: 'offline', samples: 1});
        const before = jest.fn();
        const skip = jest.fn();
        const destroy = jest.fn();
        engine.inputsHandler.bind({input: 'KeyB', keyAction: 'down', command: {execute: before}});
        engine.inputsHandler.bind({input: 'KeyA', keyAction: 'down', command: {execute: skip}});
        engine.inputsHandler.bind({input: 'Space', keyAction: 'hold', command: {execute: skip}});
        engine.inputsHandler.bind({
            input: 'Escape',
            keyAction: 'down',
            command: {
                execute: () => {
                    engine.shutdown();
                    expect(destroy).not.toHaveBeenCalled();
                },
            },
        });
        engine.entityManager.register({update: skip, lateUpdate: skip, execute: skip, finish: skip, destroy});
        const run = engine.run();
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space'}));
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyB'}));
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Escape', key: 'Escape'}));
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyA', key: 'a'}));
        nextFrame();
        await run;
        expect(before).toHaveBeenCalledTimes(1);
        expect(skip).not.toHaveBeenCalled();
        expect(engine.export).not.toHaveBeenCalled();
        expect(destroy).toHaveBeenCalledTimes(1);
        expectStatus('cancelled');
    });

    test.each(['start', 'resize', 'update', 'lateUpdate', 'execute', 'finish'])('cancelling in %s skips later entities in that phase', async hook => {
        await engine.init();
        const skip = jest.fn();
        engine.entityManager.register({[hook]: () => engine.shutdown()});
        engine.entityManager.register({[hook]: skip});
        const run = engine.run();
        if (hook !== 'start') nextFrame();
        await run;
        expect(skip).not.toHaveBeenCalled();
        expect(frames.size).toBe(0);
        expectStatus('cancelled');
    });

    test.each(['before first frame', 'during draw', 'between frames'])('finishAndExport %s exports one complete realtime frame', async timing => {
        await engine.init();
        const calls: string[] = [];
        engine.entityManager.register({
            execute: () => {
                calls.push('draw');
                if (timing === 'during draw') engine.finishAndExport();
            },
            finish: () => calls.push('finish'),
        });
        engine.export = async () => {
            calls.push('export');
        };
        const run = engine.run();
        if (timing === 'before first frame') engine.finishAndExport();
        nextFrame();
        if (timing === 'between frames') {
            const [stale] = frames.values();
            engine.finishAndExport();
            stale(0);
        }
        await run;
        expect(calls).toEqual(['draw', 'finish', 'export']);
        expect(frames.size).toBe(0);
        expectStatus('done');
    });

    test.each(['resolve', 'reject'])('an in-flight export owns the run until it settles (%s)', async outcome => {
        const onExportComplete = jest.fn();
        const state = engine.state;
        await engine.init({renderMethod: 'offline'});
        engine.reporter = {onExportComplete};
        expect(state).toMatchObject({phase: 'ready', renderMethod: 'offline'});
        const destroy = jest.fn();
        const entity = {finish: () => engine.entityManager.queueDestroy(entity), destroy};
        engine.entityManager.register(entity);
        const failure = new Error('export failed');
        let settle!: () => void;
        engine.export = jest.fn(
            () =>
                new Promise<void>((resolve, reject) => {
                    settle = outcome === 'resolve' ? resolve : () => reject(failure);
                }),
        );
        const run = engine.run();
        nextFrame();
        engine.shutdown();
        engine.finishAndExport();
        engine.shutdown();
        await expect(engine.run()).rejects.toThrow(ERR.IS_RUNNING);
        expect(post).not.toHaveBeenCalled();
        expect(destroy).not.toHaveBeenCalled();
        expect(engine.canvas.isConnected).toBe(true);
        expect(onExportComplete).not.toHaveBeenCalled();
        expect(state.phase).toBe('running');
        settle();
        if (outcome === 'resolve') {
            await expect(run).resolves.toBeUndefined();
            expectStatus('done');
            expect(onExportComplete).toHaveBeenCalledTimes(1);
        } else {
            await expect(run).rejects.toBe(failure);
            expectStatus('error', failure.message);
            expect(onExportComplete).not.toHaveBeenCalled();
        }
        expect(engine.export).toHaveBeenCalledTimes(1);
        expect(state).toMatchObject({phase: 'destroyed', renderMethod: 'offline'});
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(engine.canvas.isConnected).toBe(false);
    });

    test.each(['start', 'resize', 'update', 'lateUpdate', 'execute', 'finish'])('a %s failure rejects the run after cleanup', async hook => {
        await engine.init();
        const error = new Error(hook);
        const destroy = jest.fn();
        engine.entityManager.register({
            [hook]: () => {
                throw error;
            },
            destroy,
        });
        const run = engine.run();
        if (hook !== 'start') nextFrame();
        await expect(run).rejects.toBe(error);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(frames.size).toBe(0);
        expect(engine.export).not.toHaveBeenCalled();
        expectStatus('error', hook);
    });

    test('continues teardown in reverse order and reports processing and destructor failures together', async () => {
        await engine.init();
        const order: string[] = [];
        const processing = new Error('draw failed');
        const cleanup = new Error('cleanup failed');
        const first = {isActive: false, destroy: () => order.push('first')};
        engine.entityManager.register(first);
        engine.entityManager.register({
            destroy: () => {
                order.push('second');
                throw cleanup;
            },
        });
        engine.entityManager.register({
            execute: () => {
                engine.entityManager.queueDestroy(first);
                throw processing;
            },
            destroy: () => {
                order.push('third');
                engine.shutdown();
                engine.entityManager.queueDestroy(first);
                engine.entityManager.destroy();
            },
        });
        const run = engine.run();
        nextFrame();
        await expect(run).rejects.toMatchObject({cause: processing, errors: [processing, cleanup]});
        expect(order).toEqual(['third', 'second', 'first']);
        expectStatus('error', processing.message);
        expect(document.querySelector('style, canvas')).toBeNull();
        const next = new Engine();
        await next.init();
        next.shutdown();
    });

    test('a cleanup-only failure suppresses done after a successful export', async () => {
        await engine.init({renderMethod: 'offline'});
        const failure = new Error('cleanup failed');
        engine.entityManager.register({
            destroy: () => {
                throw failure;
            },
        });
        const run = engine.run();
        nextFrame();
        await expect(run).rejects.toBe(failure);
        expect(engine.export).toHaveBeenCalledTimes(1);
        expectStatus('error', failure.message);
    });

    test.each([
        [true, true],
        [true, false],
        [false, true],
        [false, false],
    ])('shutdown before run with supplied canvas %s and retention %s', async (supplied, keep) => {
        jest.useFakeTimers({doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame']});
        const style = document.body.appendChild(document.createElement('style'));
        const canvas = supplied ? document.body.appendChild(document.createElement('canvas')) : undefined;
        await engine.init({canvas, keepCanvasOnDestroy: keep, debounceResizeMs: 100});
        const renderStyle = document.body.querySelectorAll('style')[1];
        const destroy = jest.fn();
        engine.entityManager.register({destroy});
        const {width, height} = engine.canvas;
        window.dispatchEvent(new Event('resize'));
        expect(jest.getTimerCount()).toBe(1);
        engine.shutdown();
        engine.shutdown();
        window.dispatchEvent(new Event('resize'));
        expect(jest.getTimerCount()).toBe(0);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(engine.canvas.isConnected).toBe(keep);
        expect(engine.canvas.width).toBe(width);
        expect(engine.canvas.height).toBe(height);
        expect([...document.body.querySelectorAll('style')]).toEqual(keep ? [style, renderStyle] : [style]);
        expectStatus('cancelled');
    });

    test('a partial initialization rolls back acquired resources and leaves a supplied canvas with its owner', async () => {
        const owner = document.body.appendChild(document.createElement('section'));
        const canvas = owner.appendChild(document.createElement('canvas'));
        const failure = new Error('resize failed');
        const width = jest.spyOn(HTMLCanvasElement.prototype, 'width', 'set').mockImplementationOnce(() => {
            throw failure;
        });
        const clocks = jest.spyOn(Clock.prototype, 'destroy');
        const remove = jest.spyOn(window, 'removeEventListener');
        await expect(engine.init({canvas})).rejects.toBe(failure);
        expect(engine.state).toMatchObject({phase: 'destroyed', renderMethod: undefined, seed: undefined, resolution: undefined});
        engine.shutdown();
        expectStatus('error', failure.message);
        expect(clocks).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
        expect(canvas.parentNode).toBe(owner);
        expect(document.querySelector('style')).toBeNull();
        width.mockRestore();
        const next = new Engine();
        await next.init();
        next.shutdown();
    });
});
