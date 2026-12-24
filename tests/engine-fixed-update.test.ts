import {Clock, Engine, consoleReporter, Random, type FixedStep} from '../src';

describe('Fixed updates', () => {
    let engine: Engine;
    let now: number;
    let pending: FrameRequestCallback | undefined;

    beforeEach(() => {
        engine = new Engine();
        now = 0;
        pending = undefined;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        jest.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            if (pending) throw new Error('Already waiting for a frame');
            pending = callback;
            return 1;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
            pending = undefined;
        });
    });

    afterEach(() => {
        engine.shutdown();
        jest.restoreAllMocks();
    });

    function tick(time = now) {
        const callback = pending;
        if (!callback) throw new Error('No frame scheduled');
        pending = undefined;
        now = time;
        callback(time);
    }

    test('input precedes ordered fixed passes, then one normal frame and report', async () => {
        await engine.init();
        expect(engine.config).toMatchObject({fixedRate: 60, maxFixedSteps: 5});
        const events: string[] = [];
        const steps: FixedStep[] = [];
        engine.inputsHandler.bind({input: 'Space', keyAction: 'down', command: {execute: () => events.push('input')}});
        engine.inputsHandler.bind({input: 'KeyA', keyAction: 'hold', command: {execute: () => events.push('hold')}});
        engine.entityManager.register({
            resize: () => events.push('resize'),
            fixedUpdate(data) {
                events.push('A' + data.step);
                steps.push(data);
            },
            update: ({frame, deltaTime, elapsedTime}) => events.push(`update ${frame} ${deltaTime} ${elapsedTime}`),
            lateUpdate: () => events.push('late'),
            execute: () => events.push('draw'),
            finish: () => events.push('finish'),
        });
        engine.entityManager.register({isActive: false, fixedUpdate: () => events.push('inactive')});
        engine.entityManager.register({
            fixedUpdate: data => {
                expect(data).toBe(steps.at(-1));
                events.push('B' + data.step);
            },
        });
        engine.reporter = {onTickEnd: () => events.push('report')};
        const run = engine.run();
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyA'}));
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space'}));
        tick(35);
        engine.shutdown();
        await run;
        expect(events).toEqual(['resize', 'input', 'hold', 'A1', 'B1', 'A2', 'B2', 'update 1 35 35', 'late', 'draw', 'finish', 'report']);
        expect(steps).toEqual([1, 2].map(step => ({step, deltaTime: 1000 / 60, elapsedTime: (step * 1000) / 60, resolution: engine.state.resolution})));
        expect(steps.every(Object.isFrozen)).toBe(true);
    });

    test.each([24, 30, 60, 90, 120, 144])('60 steps per second at %i Hz, including draws with no steps', async hz => {
        await engine.init({framerate: 24});
        let completed = 0;
        const atDraw: number[] = [];
        engine.entityManager.register({
            fixedUpdate: ({step}) => {
                completed = step;
            },
            execute: () => atDraw.push(completed),
        });
        const run = engine.run();
        for (let i = 1; i <= hz * 10; i++) tick((i * 1000) / hz);
        engine.shutdown();
        await run;
        expect(atDraw).toEqual(Array.from({length: hz * 10}, (_, i) => Math.floor(((i + 1) * 60) / hz)));
    });

    test.each([
        [60, 5, 240],
        [30, 5, 150],
        [30, 8, 240],
    ])('240 Hz with %i draws and cap %i runs %i steps', async (hz, maxFixedSteps, expected) => {
        await engine.init({fixedRate: 240, maxFixedSteps});
        const fixedUpdate = jest.fn();
        engine.entityManager.register({fixedUpdate});
        const run = engine.run();
        for (let i = 1; i <= hz; i++) tick((i * 1000) / hz);
        engine.shutdown();
        await run;
        expect(fixedUpdate).toHaveBeenCalledTimes(expected);
        expect(fixedUpdate).toHaveBeenLastCalledWith(expect.objectContaining({step: expected, deltaTime: 1000 / 240, elapsedTime: (expected * 1000) / 240}));
    });

    test('drop whole steps above the limit, keep the fractional remainder and preserve frame time', async () => {
        await engine.init({maxFixedSteps: 1});
        const frames: number[][] = [];
        let step = 0;
        engine.entityManager.register({
            fixedUpdate: data => {
                step = data.step;
            },
            execute: ({deltaTime}) => frames.push([step, deltaTime]),
        });
        const run = engine.run();
        [10, 5010, 5011, 5017, 5034].forEach(tick);
        engine.shutdown();
        await run;
        expect(frames).toEqual([
            [0, 10],
            [1, 5000],
            [1, 1],
            [2, 6],
            [3, 17],
        ]);
    });

    test('hidden callbacks and time spent hidden contribute no steps', async () => {
        const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
        const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        await engine.init();
        const fixedUpdate = jest.fn();
        engine.entityManager.register({fixedUpdate});
        const run = engine.run();
        tick(10);
        hidden.mockReturnValue(true);
        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        tick(6000);
        now = 9000;
        hidden.mockReturnValue(false);
        visibility.mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        tick(9005);
        expect(fixedUpdate).not.toHaveBeenCalled();
        tick(9007);
        expect(fixedUpdate).toHaveBeenCalledTimes(1);
        engine.shutdown();
        await run;
    });

    test('queued removal allows every pass of the current draw, but not the next', async () => {
        await engine.init();
        const entity = {
            fixedUpdate: jest.fn(() => {
                engine.entityManager.queueDestroy(entity);
            }),
            destroy: jest.fn(),
        };
        engine.entityManager.register(entity);
        const run = engine.run();
        tick(50);
        expect(entity.fixedUpdate).toHaveBeenCalledTimes(3);
        expect(entity.destroy).not.toHaveBeenCalled();
        tick(100);
        expect(entity.fixedUpdate).toHaveBeenCalledTimes(3);
        expect(entity.destroy).toHaveBeenCalledTimes(1);
        engine.shutdown();
        await run;
    });

    test('finish during a realtime step exports once after the remaining steps and draw', async () => {
        await engine.init();
        const events: string[] = [];
        engine.export = async () => {
            events.push('export');
        };
        engine.entityManager.register({
            fixedUpdate: ({step}) => {
                events.push('step ' + step);
                engine.finishAndExport();
            },
            execute: () => events.push('draw'),
        });
        const run = engine.run();
        tick(35);
        await run;
        expect(events).toEqual(['step 1', 'step 2', 'draw', 'export']);
        expect(pending).toBeUndefined();
    });

    test.each(['realtime', 'offline'] as const)('shutdown in %s skips later entities, steps, draw and export', async renderMethod => {
        await engine.init({renderMethod, frame: 8});
        const skip = jest.fn();
        engine.export = skip;
        engine.reporter = {onFastForwardProgress: skip, onTickEnd: skip};
        const first = jest.fn(() => engine.shutdown());
        engine.entityManager.register({fixedUpdate: first, update: skip});
        engine.entityManager.register({fixedUpdate: skip, execute: skip});
        const run = engine.run();
        tick(50);
        await run;
        expect(first).toHaveBeenCalledTimes(1);
        expect(skip).not.toHaveBeenCalled();
        expect(pending).toBeUndefined();
        expect(window.parent.postMessage).toHaveBeenCalledWith({type: 'status', data: 'cancelled'}, '*');
    });

    test.each(['realtime', 'offline'] as const)('a failed %s step rejects after cleanup', async renderMethod => {
        await engine.init({renderMethod, frame: 1});
        const destroy = jest.fn();
        const error = new Error('step failed');
        engine.entityManager.register({
            fixedUpdate: () => {
                throw error;
            },
            destroy,
        });
        const run = engine.run();
        tick(20);
        await expect(run).rejects.toBe(error);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(pending).toBeUndefined();
    });

    test.each([
        [0, 1e-310, 60, 0],
        [1, 24, 60, 2],
        [2, 24, 60, 5],
        [30, 30000 / 1001, 60, 60],
        [24, 24, 59.94, 59],
        [11, 29.97, 29.97, 11],
        [1001, 60, 60000 / 1001, 1000],
        [30, 30, 240, 240],
    ])('offline frame %s at %s fps and %s Hz fast-forwards %s steps without rounding the artwork time', async (frame, framerate, fixedRate, expected) => {
        await engine.init({renderMethod: 'offline', frame, framerate, fixedRate, maxFixedSteps: 1, samples: 2});
        const steps: number[] = [];
        const samples: number[][] = [];
        engine.entityManager.register({
            fixedUpdate: ({step}) => steps.push(step),
            execute: ({sample, deltaTime, elapsedTime}) => samples.push([steps.length, sample, deltaTime, elapsedTime]),
        });
        const run = engine.run();
        tick();
        tick();
        await run;
        const time = frame === 0 ? 0 : (1000 / framerate) * frame;
        expect(steps).toEqual(Array.from({length: expected}, (_, i) => i + 1));
        expect(samples).toEqual([
            [expected, 1, 0, time],
            [expected, 2, 0, time],
        ]);
    });

    test.each([
        [1, 0],
        [64, 0],
        [64, 2],
        [Infinity, 5],
    ])('seeded state is independent of sample count %s and work per step %s ms', async (samples, cost) => {
        await engine.init({renderMethod: 'offline', frame: 30, framerate: 30, maxFixedSteps: 1, seed: 'fixed', samples});
        const random = new Random({seed: engine.state.seed});
        const reference = new Random({seed: 'fixed'});
        let value = 0;
        let expected = 0;
        for (let i = 0; i < 60; i++) expected = expected * 0.9 + reference.dec();
        const results: number[] = [];
        const count = samples === Infinity ? 3 : samples;
        engine.entityManager.register({
            fixedUpdate: () => {
                value = value * 0.9 + random.dec();
                now += cost;
            },
            execute: ({sample}) => {
                results.push(value);
                if (samples === Infinity && sample === count) engine.finishAndExport();
            },
        });
        const run = engine.run();
        for (let i = 0; pending && i < 60 + count; i++) tick();
        expect(pending).toBeUndefined();
        await run;
        expect(results).toEqual(Array(count).fill(expected));
    });

    test('fast-forward batches report progress without producing samples, repeated resize or extra phase callbacks', async () => {
        await engine.init({renderMethod: 'offline', frame: 2, framerate: 30, samples: 2});
        const events: string[] = [];
        engine.reporter = {
            onFastForwardProgress: ({frame, step, steps, durationMs}) => events.push(`frame ${frame}: ${step}/${steps} at ${durationMs}`),
            onTickEnd: info => {
                if (info.renderMethod === 'offline') events.push('sample ' + info.sample);
            },
        };
        engine.entityManager.register({
            resize: () => events.push('resize'),
            fixedUpdate: ({step}) => {
                now += 3;
                events.push('step ' + step);
            },
            update: () => events.push('update'),
            lateUpdate: () => events.push('late'),
            execute: () => events.push('draw'),
            finish: () => events.push('finish'),
        });
        const run = engine.run();
        tick();
        expect(events).toEqual(['resize', 'step 1', 'step 2', 'frame 2: 2/4 at 6']);
        events.length = 0;
        tick();
        tick();
        await run;
        expect(events).toEqual([
            'step 3',
            'step 4',
            'frame 2: 4/4 at 12',
            'update',
            'late',
            'draw',
            'finish',
            'sample 1',
            'update',
            'late',
            'draw',
            'finish',
            'sample 2',
        ]);
    });

    test('yielding between fast-forward batches does not repeat held commands before the first sample', async () => {
        await engine.init({renderMethod: 'offline', frame: 2});
        const execute = jest.fn();
        engine.inputsHandler.bind({input: 'KeyA', keyAction: 'hold', command: {execute}});
        engine.entityManager.register({
            fixedUpdate() {
                now += 10;
            },
        });
        const run = engine.run();
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyA'}));
        for (let i = 0; i < 4; i++) tick();
        await run;
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('a queued removal is independent of fast-forward batch boundaries', async () => {
        await engine.init({renderMethod: 'offline', frame: 2, samples: 2});
        const calls: string[] = [];
        const entity = {
            fixedUpdate() {
                now += 10;
                calls.push('step');
                engine.entityManager.queueDestroy(entity);
            },
            execute: () => calls.push('draw'),
            destroy: () => calls.push('destroy'),
        };
        engine.entityManager.register(entity);
        const run = engine.run();
        for (let i = 0; pending && i < 6; i++) tick();
        expect(pending).toBeUndefined();
        await run;
        expect(calls).toEqual(['step', 'step', 'step', 'step', 'draw', 'destroy']);
    });

    test('shutdown between fast-forward batches cancels before any draw or export', async () => {
        await engine.init({renderMethod: 'offline', frame: 1000});
        const skip = jest.fn();
        const fixedUpdate = jest.fn(() => {
            now += 10;
        });
        engine.entityManager.register({fixedUpdate, execute: skip});
        engine.export = skip;
        const run = engine.run();
        tick();
        engine.shutdown();
        await run;
        expect(fixedUpdate).toHaveBeenCalledTimes(1);
        expect(skip).not.toHaveBeenCalled();
        expect(pending).toBeUndefined();
    });

    test.each(['inside', 'between'])('finish requested %s fast-forward batches waits for the target and one complete sample', async timing => {
        await engine.init({renderMethod: 'offline', frame: 2, samples: Infinity});
        const events: string[] = [];
        engine.entityManager.register({
            fixedUpdate({step}) {
                events.push('step ' + step);
                now += 10;
                if (step === 1 && timing === 'inside') engine.finishAndExport();
            },
            execute: ({sample}) => events.push('draw ' + sample),
        });
        engine.export = async () => {
            events.push('export');
        };
        const run = engine.run();
        tick();
        if (timing === 'between') engine.finishAndExport();
        tick();
        tick();
        tick();
        await run;
        expect(events).toEqual(['step 1', 'step 2', 'step 3', 'step 4', 'draw 1', 'export']);
        expect(pending).toBeUndefined();
    });

    test.each([
        [-1, /nonnegative frame/],
        [Number.MAX_SAFE_INTEGER, /safe integer range/],
    ] as const)('offline frame %s fails only with an active fixed hook', async (frame, error) => {
        for (const isActive of [false, true]) {
            engine = new Engine();
            await engine.init({renderMethod: 'offline', frame});
            const fixedUpdate = jest.fn(() => {
                throw new Error('Unexpected fast-forward');
            });
            const draw = jest.fn();
            engine.entityManager.register({isActive, fixedUpdate});
            engine.entityManager.register({execute: draw});
            const run = engine.run();
            tick();
            if (isActive) await expect(run).rejects.toThrow(error);
            else await run;
            expect(fixedUpdate).not.toHaveBeenCalled();
            expect(draw).toHaveBeenCalledTimes(isActive ? 0 : 1);
        }
    });

    test.each(['shutdown', 'throw'])('fast-forward progress can %s before the first sample', async action => {
        await engine.init({renderMethod: 'offline', frame: 1});
        const skip = jest.fn();
        const destroy = jest.fn();
        engine.export = skip;
        engine.reporter = {
            onFastForwardProgress() {
                if (action === 'throw') throw new Error('progress failed');
                engine.shutdown();
            },
            onTickEnd: skip,
        };
        engine.entityManager.register({fixedUpdate() {}, update: skip, execute: skip, destroy});
        const run = engine.run();
        tick();
        if (action === 'throw') await expect(run).rejects.toThrow('progress failed');
        else await run;
        expect(skip).not.toHaveBeenCalled();
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(pending).toBeUndefined();
    });

    test('the preset labels fast-forward progress separately from samples', async () => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        await engine.init({renderMethod: 'offline', frame: 1});
        engine.reporter = consoleReporter;
        engine.entityManager.register({fixedUpdate() {}});
        const run = engine.run();
        tick();
        await run;
        expect(log.mock.calls).toEqual([
            ['Offline | Frame 1 | Step 2/2 | 00:00:00'],
            ['Offline | Frame 1 | Sample 1/1 (100%) | 00:00:00'],
            ['Completed | Total time: 00:00:00'],
        ]);
    });
});
