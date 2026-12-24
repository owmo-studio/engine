import {Clock, Engine, InputsHandler, type PointerInput, type PointerState} from '../src';

const events = ['pointerenter', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave'] as const;

function send(
    target: EventTarget,
    type: PointerInput | 'lostpointercapture',
    id: number,
    clientX: number,
    clientY: number,
    pointerType = 'touch',
    pressure = 0.5,
) {
    const event = new MouseEvent(type, {clientX, clientY, bubbles: !['pointerenter', 'pointerleave'].includes(type)});
    target.dispatchEvent(Object.assign(event, {pointerId: id, pointerType, pressure}));
}

function bounds(canvas: HTMLCanvasElement, left = 50, top = 25, width = 400, height = 200) {
    return jest.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({left, top, width, height} as DOMRect);
}

function observe(inputs: InputsHandler) {
    const delivered: [PointerInput, PointerState][] = [];
    for (const input of events) {
        inputs.bind({input, command: {execute: pointer => delivered.push([input, pointer])}});
    }
    return delivered;
}

describe('Canvas pointers', () => {
    let canvas: HTMLCanvasElement;
    let inputs: InputsHandler;

    beforeEach(() => {
        canvas = document.body.appendChild(document.createElement('canvas'));
        canvas.width = 1000;
        canvas.height = 400;
        bounds(canvas);
        inputs = new InputsHandler({target: canvas});
    });

    afterEach(() => {
        inputs.destroy();
        canvas.remove();
        jest.restoreAllMocks();
    });

    test.each(['mouse', 'touch', 'pen'])('tracks a %s without any bindings and measures net movement once per tick', device => {
        expect(inputs.pointer).toBeUndefined();
        send(canvas, 'pointerenter', 5, 250, 125, device);
        send(canvas, 'pointerdown', 5, 250, 125, device, 0.75);
        inputs.update();
        const first = inputs.pointer;
        const firstList = inputs.pointers;
        expect(first).toEqual({id: 5, pointerType: device, x: 500, y: 200, u: 0.5, v: 0.5, deltaX: 0, deltaY: 0, pressure: 0.75, isDown: true, isInside: true});
        expect(firstList).toEqual([first]);
        expect(Object.isFrozen(first)).toBe(true);
        expect(Object.isFrozen(firstList)).toBe(true);
        send(canvas, 'pointermove', 5, 100, 60, device);
        send(canvas, 'pointermove', 5, 350, 75, device);
        inputs.update();
        expect(inputs.pointer).toMatchObject({x: 750, y: 100, deltaX: 250, deltaY: -100, isDown: true});
        expect(firstList[0]).toBe(first);
        expect(first).toMatchObject({x: 500, y: 200});
        inputs.update();
        expect(inputs.pointer).toMatchObject({deltaX: 0, deltaY: 0});
        send(canvas, 'pointerup', 5, 350, 75, device);
        inputs.update();
        if (device === 'touch') expect(inputs.pointer).toBeUndefined();
        else expect(inputs.pointer).toMatchObject({isDown: false, pressure: 0, isInside: true});
        send(canvas, 'pointerleave', 5, 460, 130, device);
        inputs.update();
        expect(inputs.pointers).toEqual([]);
    });

    test('keeps independent contacts, promotes a remaining touch, and prefers pressed contacts over hover', () => {
        send(canvas, 'pointermove', 1, 50, 25, 'mouse', 0);
        send(canvas, 'pointerdown', 7, 100, 50);
        send(canvas, 'pointerdown', 2, 150, 75);
        inputs.update();
        expect(inputs.pointer?.id).toBe(7);
        expect(inputs.pointers.map(p => p.id)).toEqual([1, 7, 2]);
        send(canvas, 'pointermove', 2, 350, 175);
        send(canvas, 'pointerup', 7, 100, 50);
        send(canvas, 'pointerleave', 7, 100, 50);
        inputs.update();
        expect(inputs.pointer).toMatchObject({id: 2, isDown: true, deltaX: 500, deltaY: 200});
        send(canvas, 'pointerdown', 7, 400, 50);
        send(canvas, 'pointercancel', 2, 350, 175);
        inputs.update();
        expect(inputs.pointer).toMatchObject({id: 7, deltaX: 0, deltaY: 0});
        send(canvas, 'pointerup', 7, 400, 50);
        inputs.update();
        expect(inputs.pointer).toMatchObject({id: 1, isDown: false});
    });

    test('delivers snapshots of a complete tap, even when no touch survives until the first tick', () => {
        const delivered = observe(inputs);
        send(canvas, 'pointerenter', 3, 50, 25);
        send(canvas, 'pointerdown', 3, 150, 75);
        send(canvas, 'pointermove', 3, 250, 125);
        send(canvas, 'pointerup', 3, 350, 175);
        send(canvas, 'pointerleave', 3, 350, 175);
        expect(delivered).toEqual([]);
        inputs.update();
        expect(inputs.pointers).toEqual([]);
        expect(delivered.map(([type, p]) => [type, p.id, p.x, p.y, p.isDown, p.isInside])).toEqual([
            ['pointerenter', 3, 0, 0, false, true],
            ['pointerdown', 3, 250, 100, true, true],
            ['pointermove', 3, 500, 200, true, true],
            ['pointerup', 3, 750, 300, false, true],
            ['pointerleave', 3, 750, 300, false, false],
        ]);
        expect(delivered.every(([, p]) => Object.isFrozen(p))).toBe(true);
        inputs.update();
        expect(delivered).toHaveLength(5);
    });

    test('preserves a burst of 10 interleaved fingers over 100 cycles, including ID reuse and cancellations', () => {
        const received = observe(inputs);
        const expected: unknown[] = [];
        function emit(type: PointerInput, id: number, x: number, y: number) {
            send(canvas, type, id, x + 50, y + 25);
            expected.push([type, id, (x / 400) * 1000, (y / 200) * 400, type === 'pointerdown' || type === 'pointermove']);
        }
        for (let cycle = 0; cycle < 100; cycle++) {
            for (let id = 1; id <= 10; id++) emit('pointerdown', id, cycle, id);
            for (let m = 0; m < 5; m++) {
                for (let id = 10; id >= 1; id--) emit('pointermove', id, cycle + m + 1, id * 10 + m);
            }
            for (let id = 1; id <= 10; id++) emit(id % 3 === 0 ? 'pointercancel' : 'pointerup', id, cycle + 6, id * 10);
        }
        expect(received).toHaveLength(0);
        inputs.update();
        inputs.lateUpdate();
        inputs.update();
        expect(inputs.pointers).toEqual([]);
        expect(received).toHaveLength(7000);
        expect(received.map(([type, p]) => [type, p.id, p.x, p.y, p.isDown])).toEqual(expected);
    });

    test('uses event-time geometry for commands and current geometry for state, even without another move', () => {
        const received = observe(inputs);
        send(canvas, 'pointerdown', 6, 250, 125);
        canvas.width = 640;
        canvas.height = 360;
        bounds(canvas, 150, 25, 400, 400);
        inputs.update();
        expect(received[0][1]).toMatchObject({x: 500, y: 200, u: 0.5, v: 0.5});
        expect(inputs.pointer).toMatchObject({x: 160, y: 90, u: 0.25, v: 0.25});
        bounds(canvas, 50, 25, 400, 200);
        inputs.update();
        expect(inputs.pointer).toMatchObject({x: 320, y: 180, deltaX: 0, deltaY: 0});
        bounds(canvas, 0, 0, 0, 0);
        inputs.update();
        expect(inputs.pointer).toMatchObject({isInside: false, x: 0, y: 0, deltaX: 0, deltaY: 0});
    });

    test('ignores unrelated controls but follows a canvas drag and release outside, even when capture fails', () => {
        const received = observe(inputs);
        const button = document.body.appendChild(document.createElement('button'));
        canvas.setPointerCapture = jest.fn(() => {
            throw new DOMException('Not active', 'NotFoundError');
        });
        try {
            send(button, 'pointerdown', 9, 500, 40);
            send(button, 'pointermove', 9, 501, 45);
            send(button, 'pointerup', 9, 502, 50);
            send(canvas, 'pointerdown', 1, 250, 125);
            send(canvas, 'pointerleave', 1, 450, 125);
            send(button, 'pointermove', 1, 550, 150);
            inputs.update();
            expect(inputs.pointer).toMatchObject({isDown: true, isInside: false, x: 1250, u: 1.25});
            send(window, 'pointerup', 1, 650, 175);
            send(window, 'pointermove', 1, 780, 175);
            inputs.update();
            expect(inputs.pointer).toBeUndefined();
            expect(received.map(([type, p]) => [type, p.id])).toEqual([
                ['pointerdown', 1],
                ['pointerleave', 1],
                ['pointermove', 1],
                ['pointerup', 1],
            ]);
            expect(received[3][1]).toMatchObject({isDown: false, isInside: false, x: 1500, deltaX: 250});
        } finally {
            button.remove();
        }
    });

    test.each(['blur', 'visibilitychange'])('%s cancels each remaining press once without discarding earlier events', reason => {
        const received = observe(inputs);
        send(canvas, 'pointermove', 10, 120, 40, 'mouse');
        send(canvas, 'pointerdown', 1, 150, 75);
        send(canvas, 'pointerdown', 4, 250, 125);
        if (reason === 'visibilitychange') {
            jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
            document.dispatchEvent(new Event(reason));
        }
        window.dispatchEvent(new Event('blur'));
        send(canvas, 'lostpointercapture', 1, 0, 0);
        inputs.update();
        expect(inputs.pointers).toEqual([]);
        expect(received.map(([type, p]) => [type, p.id])).toEqual([
            ['pointermove', 10],
            ['pointerdown', 1],
            ['pointerdown', 4],
            ['pointercancel', 1],
            ['pointercancel', 4],
        ]);
        expect(received[3][1]).toMatchObject({x: 250, y: 100, isDown: false, isInside: false, pressure: 0});
    });

    test('leaving and reentering while pressed does not drop a drag or start a new contact', () => {
        const received = observe(inputs);
        send(canvas, 'pointerdown', 3, 250, 125, 'pen');
        inputs.update();
        send(canvas, 'pointerleave', 3, 250, 125, 'pen');
        inputs.update();
        expect(inputs.pointer).toMatchObject({id: 3, isDown: true, isInside: false});
        send(canvas, 'pointerenter', 3, 150, 75, 'pen');
        inputs.update();
        expect(inputs.pointer).toMatchObject({id: 3, isDown: true, isInside: true, deltaX: -250, deltaY: -100});
        expect(received.map(([type]) => type)).toEqual(['pointerdown', 'pointerleave', 'pointerenter']);
    });

    test('a key command dispatching a tap into an empty queue waits for the next tick', () => {
        const received = observe(inputs);
        inputs.bind({
            input: 'Space',
            keyAction: 'down',
            command: {
                execute() {
                    send(canvas, 'pointerdown', 1, 100, 50);
                    send(canvas, 'pointerup', 1, 110, 50);
                },
            },
        });
        canvas.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space'}));
        inputs.update();
        expect(received).toHaveLength(0);
        inputs.lateUpdate();
        inputs.update();
        expect(received.map(([type]) => type)).toEqual(['pointerdown', 'pointerup']);
    });

    test('lost capture cancels only the affected press, not a released pointer or a sibling', () => {
        const received = observe(inputs);
        send(canvas, 'pointerdown', 1, 60, 60);
        send(canvas, 'pointerdown', 2, 160, 60);
        send(canvas, 'lostpointercapture', 1, 0, 0);
        inputs.update();
        expect(inputs.pointer?.id).toBe(2);
        send(canvas, 'pointerup', 2, 200, 60);
        send(canvas, 'lostpointercapture', 2, 0, 0);
        inputs.update();
        expect(received.map(([type, p]) => [type, p.id])).toEqual([
            ['pointerdown', 1],
            ['pointerdown', 2],
            ['pointercancel', 1],
            ['pointerup', 2],
        ]);
    });

    test('holds a consistent frame snapshot and defers events dispatched inside a command to the next tick', () => {
        const delivered: string[] = [];
        inputs.bind({
            input: 'pointerdown',
            command: {
                execute(p) {
                    delivered.push('down');
                    send(canvas, 'pointerup', p.id, 200, 50);
                    inputs.update();
                    expect(inputs.pointer).toMatchObject({isDown: true});
                },
            },
        });
        inputs.bind({
            input: 'pointerup',
            command: {
                execute() {
                    delivered.push('up');
                },
            },
        });
        send(canvas, 'pointerdown', 2, 100, 50);
        inputs.update();
        expect(delivered).toEqual(['down']);
        expect(inputs.pointer?.id).toBe(2);
        inputs.update();
        expect(delivered).toEqual(['down', 'up']);
        expect(inputs.pointer).toBeUndefined();
    });

    test('unbinding and rebinding never transfers previously queued events, even in the middle of a batch', () => {
        const execute = jest.fn();
        const bind = {input: 'pointerup', command: {execute}} as const;
        inputs.bind(bind);
        expect(() => inputs.bind(bind)).toThrow('already bound');
        send(canvas, 'pointerup', 1, 60, 30);
        inputs.unbind('pointerup');
        inputs.bind(bind);
        inputs.update();
        expect(execute).not.toHaveBeenCalled();
        inputs.bind({
            input: 'pointerdown',
            command: {
                execute() {
                    inputs.unbind('pointerup');
                    inputs.bind(bind);
                },
            },
        });
        send(canvas, 'pointerdown', 1, 60, 30);
        send(canvas, 'pointerup', 1, 65, 30);
        inputs.update();
        expect(execute).not.toHaveBeenCalled();
        send(canvas, 'pointerup', 1, 80, 30);
        inputs.update();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('dispatches interleaved keyboard, pointer and native click events in arrival order', () => {
        const received: string[] = [];
        inputs.bind({input: 'KeyA', keyAction: 'down', command: {execute: () => received.push('A')}});
        inputs.bind({input: 'Space', keyAction: 'up', command: {execute: () => received.push('space')}});
        inputs.bind({input: 'pointerdown', command: {execute: pointer => received.push('down ' + pointer.id)}});
        inputs.bind({input: 'pointerup', command: {execute: pointer => received.push('up ' + pointer.id)}});
        inputs.bind({input: 'click', command: {execute: () => received.push('click')}});
        send(canvas, 'pointerdown', 7, 100, 50);
        canvas.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyA'}));
        send(canvas, 'pointerup', 7, 100, 50);
        canvas.click();
        canvas.dispatchEvent(new KeyboardEvent('keyup', {code: 'Space'}));
        inputs.update();
        expect(received).toEqual(['down 7', 'A', 'up 7', 'click', 'space']);
    });

    test('keeps native clicks, double clicks and pointer commands in arrival order with no synthesized clicks', () => {
        const received: string[] = [];
        for (const input of ['click', 'dblclick', 'pointerdown', 'pointerup']) {
            inputs.bind({
                input,
                command: {
                    execute() {
                        received.push(input);
                    },
                },
            });
        }
        for (let i = 0; i < 2; i++) {
            send(canvas, 'pointerdown', 1, 60, 30, 'mouse');
            send(canvas, 'pointerup', 1, 60, 30, 'mouse');
            canvas.dispatchEvent(new MouseEvent('click'));
        }
        canvas.dispatchEvent(new MouseEvent('dblclick'));
        inputs.update();
        inputs.update();
        expect(received).toEqual(['pointerdown', 'pointerup', 'click', 'pointerdown', 'pointerup', 'click', 'dblclick']);
    });
});

test('native MouseEvent fallback preserves repeated click and dblclick events between updates', () => {
    const target = document.createElement('button');
    const handler = new InputsHandler({target});
    const clicks = jest.fn();
    const doubles = jest.fn();
    try {
        handler.bind({input: 'click', command: {execute: clicks}});
        handler.bind({input: 'dblclick', command: {execute: doubles}});
        target.click();
        target.click();
        target.dispatchEvent(new MouseEvent('dblclick'));
        target.dispatchEvent(new MouseEvent('dblclick'));
        handler.update();
        handler.update();
        expect(clicks.mock.calls).toEqual([[], []]);
        expect(doubles.mock.calls).toEqual([[], []]);
    } finally {
        handler.destroy();
    }
});

describe('Engine pointer lifecycle', () => {
    let engine: Engine;
    let canvas: HTMLCanvasElement;
    let now: number;
    let pending: FrameRequestCallback;

    beforeEach(() => {
        engine = new Engine();
        canvas = document.createElement('canvas');
        bounds(canvas);
        now = 0;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            pending = callback;
            return 1;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
        jest.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
    });

    afterEach(() => {
        engine.shutdown();
        canvas.remove();
        jest.restoreAllMocks();
        window.history.replaceState(null, '', '/');
    });

    function tick(time: number) {
        now = time;
        pending(now);
    }

    test('the input batch runs once before all fixed steps, with canvas padding and DPR accounted for', async () => {
        await engine.init({canvas, devicePixelRatio: 2, canvasPadding: 0.25, fixedRate: 60});
        const inputs = engine.inputsHandler;
        const calls: string[] = [];
        const movement: number[] = [];
        inputs.bind({
            input: 'pointerdown',
            command: {
                execute(p) {
                    calls.push('down ' + p.id);
                },
            },
        });
        inputs.bind({
            input: 'pointerup',
            command: {
                execute(p) {
                    calls.push('up ' + p.id);
                },
            },
        });
        engine.entityManager.register({
            fixedUpdate() {
                calls.push('step');
                movement.push(inputs.pointer!.deltaX);
            },
            update() {
                calls.push('update');
            },
            execute() {
                calls.push('draw');
            },
        });
        const run = engine.run();
        send(canvas, 'pointerdown', 8, 150, 125);
        send(canvas, 'pointerdown', 9, 160, 125);
        send(canvas, 'pointerup', 9, 160, 125);
        send(canvas, 'pointermove', 8, 250, 125);
        expect(calls).toEqual([]);
        tick(50);
        expect(calls).toEqual(['down 8', 'down 9', 'up 9', 'step', 'step', 'step', 'update', 'draw']);
        expect(inputs.pointer).toMatchObject({id: 8, x: canvas.width / 2, y: canvas.height / 2, u: 0.5, v: 0.5});
        expect(movement).toEqual(Array(3).fill(canvas.width / 4));
        calls.length = 0;
        tick(100);
        expect(calls).toEqual(['step', 'step', 'step', 'update', 'draw']);
        expect(movement.slice(3)).toEqual([0, 0, 0]);
        engine.shutdown();
        await run;
    });

    test.each(['explicit', 'url'])('%s offline mode installs no pointer listeners and executes no pointer commands', async source => {
        const addCanvas = jest.spyOn(canvas, 'addEventListener');
        const addWindow = jest.spyOn(window, 'addEventListener');
        if (source === 'url') window.history.replaceState(null, '', '/?config=' + encodeURIComponent(JSON.stringify({renderMethod: 'offline'})));
        await engine.init({canvas, renderMethod: source === 'explicit' ? 'offline' : 'realtime'});
        const inputs = engine.inputsHandler;
        const received = observe(inputs);
        expect(engine.state.renderMethod).toBe('offline');
        expect(canvas.style.touchAction).not.toBe('none');
        expect([...addCanvas.mock.calls, ...addWindow.mock.calls].map(([key]) => key).filter(key => key.includes('pointer'))).toEqual([]);
        const run = engine.run();
        send(canvas, 'pointerdown', 1, 250, 125);
        send(canvas, 'pointermove', 1, 200, 130);
        let read = false;
        engine.entityManager.register({
            update() {
                read = true;
                expect(inputs.pointers).toEqual([]);
                expect(inputs.pointer).toBeUndefined();
            },
        });
        tick(10);
        await run;
        expect(read).toBe(true);
        expect(received).toEqual([]);
    });

    test('shutdown inside an input command drops the rest of the batch, skips drawing and releases capture', async () => {
        canvas.setPointerCapture = jest.fn();
        canvas.hasPointerCapture = jest.fn(() => true);
        canvas.releasePointerCapture = jest.fn();
        const previous = canvas.style.touchAction;
        await engine.init({canvas, keepCanvasOnDestroy: true});
        const inputs = engine.inputsHandler;
        const execute = jest.fn(() => engine.shutdown());
        const draw = jest.fn();
        inputs.bind({input: 'pointerdown', command: {execute}});
        engine.entityManager.register({execute: draw});
        const run = engine.run();
        send(canvas, 'pointerdown', 5, 150, 45);
        send(canvas, 'pointerdown', 6, 200, 55);
        tick(10);
        await run;
        expect(execute).toHaveBeenCalledTimes(1);
        expect(draw).not.toHaveBeenCalled();
        expect(inputs.pointers).toEqual([]);
        expect(canvas.setPointerCapture).toHaveBeenCalledWith(5);
        expect(canvas.releasePointerCapture).toHaveBeenCalledWith(5);
        expect(canvas.releasePointerCapture).toHaveBeenCalledWith(6);
        expect(canvas.style.touchAction).toBe(previous);
        canvas.remove();
    });

    test('teardown drops pending input and removes canvas, window and document listeners without overriding custom touch action', async () => {
        canvas.style.touchAction = 'pan-y';
        const add = jest.spyOn(canvas, 'addEventListener');
        const remove = jest.spyOn(canvas, 'removeEventListener');
        const removeWindow = jest.spyOn(window, 'removeEventListener');
        const removeDocument = jest.spyOn(document, 'removeEventListener');
        await engine.init({canvas});
        const inputs = engine.inputsHandler;
        const received = observe(inputs);
        expect(canvas.style.touchAction).toBe('pan-y');
        send(canvas, 'pointerdown', 2, 100, 50);
        engine.shutdown();
        for (const [input, listener] of add.mock.calls) expect(remove).toHaveBeenCalledWith(input, listener);
        for (const input of ['pointermove', 'pointerup', 'pointercancel']) expect(removeWindow).toHaveBeenCalledWith(input, expect.any(Function), true);
        expect(removeWindow).toHaveBeenCalledWith('blur', expect.any(Function));
        expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
        send(canvas, 'pointerup', 2, 130, 40);
        inputs.update();
        expect(received).toEqual([]);
        expect(inputs.pointer).toBeUndefined();
        expect(canvas.style.touchAction).toBe('pan-y');
    });
});
