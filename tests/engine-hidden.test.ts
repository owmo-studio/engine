import {Clock, Engine, type Configuration} from '../src';

class FakePort {
    onmessage: ((event: {data: number}) => void) | null = null;
    close = jest.fn();
}

class FakeWorker {
    static instances: FakeWorker[] = [];
    onmessage: ((event: {data: number}) => void) | null = null;
    onerror: ((event: {preventDefault(): void}) => void) | null = null;
    posted: {request: number; delayMs: number}[] = [];
    terminate = jest.fn();
    constructor() {
        FakeWorker.instances.push(this);
    }
    postMessage(message: {request: number; delayMs: number}) {
        this.posted.push(message);
    }
}

describe('Hidden tabs', () => {
    let engine: Engine;
    let now: number;
    let isHidden: boolean;
    let frame: FrameRequestCallback | undefined;
    let ports: FakePort[];
    let messages: number[];

    beforeEach(() => {
        engine = new Engine();
        now = 0;
        isHidden = false;
        frame = undefined;
        ports = [];
        messages = [];
        FakeWorker.instances = [];
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        jest.spyOn(performance, 'now').mockImplementation(() => now);
        jest.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
        jest.spyOn(document, 'hidden', 'get').mockImplementation(() => isHidden);
        jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (isHidden ? 'hidden' : 'visible'));
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            if (frame) throw new Error('Already waiting for a frame');
            frame = callback;
            return 1;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
            frame = undefined;
        });
        Object.assign(globalThis, {
            MessageChannel: class {
                port1 = new FakePort();
                port2 = {postMessage: (request: number) => messages.push(request)};
                constructor() {
                    ports.push(this.port1);
                }
            },
            Worker: FakeWorker,
        });
        URL.createObjectURL = jest.fn(() => 'blob:timer');
        URL.revokeObjectURL = jest.fn();
    });

    afterEach(() => {
        engine.shutdown();
        jest.useRealTimers();
        jest.restoreAllMocks();
        for (const name of ['MessageChannel', 'Worker']) Reflect.deleteProperty(globalThis, name);
        for (const name of ['createObjectURL', 'revokeObjectURL']) Reflect.deleteProperty(URL, name);
    });

    function setHidden(value: boolean) {
        isHidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
    }

    function runFrame(time = now) {
        const callback = frame;
        if (!callback) throw new Error('No frame scheduled');
        frame = undefined;
        now = time;
        callback(time);
    }

    function runMessage() {
        ports[0].onmessage!({data: messages.shift()!});
    }

    function runTimer(time: number) {
        const worker = FakeWorker.instances[0];
        now = time;
        worker.onmessage!({data: worker.posted.at(-1)!.request});
    }

    async function start(config: Configuration) {
        await engine.init(config);
        const execute = jest.fn();
        const fixedUpdate = jest.fn();
        engine.entityManager.register({execute, fixedUpdate});
        engine.export = jest.fn(async () => {});
        return {run: engine.run(), execute, fixedUpdate};
    }

    test.each(['offline', 'realtime'] as const)('%s runs wait for an animation frame by default', async renderMethod => {
        const {execute} = await start({renderMethod, samples: 5});
        expect(engine.config.runWhenHidden).toBe(false);
        runFrame(10);
        setHidden(true);
        expect(frame).toBeDefined();
        expect(messages).toEqual([]);
        expect(FakeWorker.instances).toEqual([]);
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('an offline run fast-forwards, draws every sample once and exports across visibility changes', async () => {
        const {run, execute, fixedUpdate} = await start({renderMethod: 'offline', samples: 4, frame: 30, runWhenHidden: true});
        setHidden(true);
        expect(frame).toBeUndefined();
        runMessage();
        expect(fixedUpdate).toHaveBeenCalledTimes(60);
        expect(execute).toHaveBeenCalledTimes(1);

        setHidden(false);
        runMessage();
        expect(execute).toHaveBeenCalledTimes(1);
        runFrame();

        setHidden(true);
        setHidden(false);
        setHidden(true);
        while (messages.length) runMessage();
        await run;
        expect(execute.mock.calls.map(([{sample, deltaTime}]) => [sample, deltaTime])).toEqual([
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
        ]);
        expect(engine.export).toHaveBeenCalledTimes(1);
        expect(ports[0].close).toHaveBeenCalledTimes(1);
        expect(frame).toBeUndefined();
    });

    test('a realtime run is paced while hidden and its clock and fixed steps keep going', async () => {
        const {run, execute, fixedUpdate} = await start({runWhenHidden: true});
        runFrame(10);
        now = 15;
        setHidden(true);
        const worker = FakeWorker.instances[0];
        expect(worker.posted.at(-1)!.delayMs).toBeCloseTo(10 + 1000 / 60 - 15);

        runTimer(30);
        runTimer(50);
        now = 55;
        setHidden(false);
        worker.onmessage!({data: worker.posted.at(-1)!.request});
        expect(execute).toHaveBeenCalledTimes(3);
        runFrame(60);

        expect(execute.mock.calls.map(([{deltaTime, elapsedTime}]) => [deltaTime, elapsedTime])).toEqual([
            [10, 10],
            [20, 30],
            [20, 50],
            [10, 60],
        ]);
        expect(fixedUpdate).toHaveBeenCalledTimes(3);
        engine.shutdown();
        await run;
        expect(worker.terminate).toHaveBeenCalledTimes(1);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:timer');
    });

    test.each(['throws', 'reports an error'])('realtime falls back to page timers when the worker %s', async failure => {
        jest.useFakeTimers({doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance']});
        if (failure === 'throws') {
            Object.assign(globalThis, {
                Worker: class {
                    constructor() {
                        throw new Error('Blocked');
                    }
                },
            });
        }
        const {execute} = await start({runWhenHidden: true});
        setHidden(true);
        FakeWorker.instances[0]?.onerror!({preventDefault() {}});
        jest.advanceTimersByTime(1);
        expect(execute).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(17);
        expect(execute).toHaveBeenCalledTimes(2);
        engine.shutdown();
        jest.advanceTimersByTime(100);
        expect(execute).toHaveBeenCalledTimes(2);
    });

    test('shutting down while hidden ignores a tick that was already on its way', async () => {
        const {run, execute} = await start({renderMethod: 'offline', samples: 5, runWhenHidden: true});
        setHidden(true);
        engine.shutdown();
        await run;
        runMessage();
        expect(execute).not.toHaveBeenCalled();
        setHidden(false);
        expect(frame).toBeUndefined();
    });

    test('rejects a value that is not a boolean', async () => {
        await expect(engine.init({runWhenHidden: 'yes'} as unknown as Configuration)).rejects.toThrow('Invalid runWhenHidden "yes"');
    });
});
