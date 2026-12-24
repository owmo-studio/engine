import {InputsHandler} from '../src/interaction/inputs-handler';
import type {Bind} from '../src/core/engine.interface';

describe('input target registration', () => {
    test.each([
        ['window', window],
        ['document', document],
        ['canvas', document.createElement('canvas')],
        ['div', document.createElement('div')],
    ] as const)('only one handler can own a %s target until destroy', (_name, target) => {
        const handler = new InputsHandler({target});
        expect(() => new InputsHandler({target})).toThrow('Target has already been registered');
        handler.destroy();
        const replacement = new InputsHandler({target});
        expect(() => handler.destroy()).toThrow('InputsHandler has already been destroyed');
        expect(() => new InputsHandler({target})).toThrow('Target has already been registered');
        replacement.destroy();
    });

    test.each(['hold', 'down'] as const)('a reused %s binding waits for fresh input after handler destruction', keyAction => {
        const target = document.createElement('div');
        const handler = new InputsHandler({target});
        const execute = jest.fn();
        const bind: Bind = {input: 'Space', keyAction, command: {execute}};
        handler.bind(bind);
        target.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space'}));
        if (keyAction === 'hold') handler.update();
        expect(bind.state).toBe(true);
        handler.destroy();
        execute.mockClear();

        const replacement = new InputsHandler({target});
        try {
            replacement.bind(bind);
            replacement.update();
            expect(execute).not.toHaveBeenCalled();
            target.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space'}));
            replacement.update();
            expect(execute).toHaveBeenCalledTimes(1);
        } finally {
            replacement.destroy();
        }
    });

    test('a destroyed handler cannot add listeners after its replacement binds Space', () => {
        const target = document.createElement('canvas');
        const original = new InputsHandler({target});
        original.destroy();
        const replacement = new InputsHandler({target});
        const execute = jest.fn();
        replacement.bind({input: 'Space', keyAction: 'down', command: {execute}});

        const addListener = jest.spyOn(target, 'addEventListener');
        try {
            expect(() => original.bind({input: 'Space', keyAction: 'down', command: {execute}})).toThrow('InputsHandler has already been destroyed');
            expect(addListener).not.toHaveBeenCalled();
            target.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space', key: ' '}));
            replacement.update();
            expect(execute).toHaveBeenCalledTimes(1);
        } finally {
            addListener.mockRestore();
            replacement.destroy();
        }
    });
});

test('a MouseEvent click runs the click binding once on the next update', () => {
    const target = document.createElement('button');
    const handler = new InputsHandler({target});
    const execute = jest.fn();
    try {
        handler.bind({input: 'click', command: {execute}});
        target.dispatchEvent(new MouseEvent('click'));
        expect(execute).not.toHaveBeenCalled();
        handler.update();
        handler.update();
        expect(execute).toHaveBeenCalledTimes(1);
        handler.unbind('click');
        target.click();
        handler.update();
        expect(execute).toHaveBeenCalledTimes(1);
    } finally {
        handler.destroy();
    }
});

describe('keyboard bindings', () => {
    let target: HTMLElement;
    let handler: InputsHandler;
    function key(type: string, code: string, init: KeyboardEventInit = {}) {
        target.dispatchEvent(new KeyboardEvent(type, {...init, code}));
    }
    function tick() {
        handler.update();
        handler.lateUpdate();
    }

    beforeEach(() => {
        target = document.createElement('div');
        handler = new InputsHandler({target});
    });

    afterEach(() => handler.destroy());

    test('rejects a duplicate hold binding without attaching listeners or replacing the original command', () => {
        const execute = jest.fn();
        handler.bind({input: 'Space', keyAction: 'down', command: {execute}});
        const listen = jest.spyOn(target, 'addEventListener');

        expect(() => handler.bind({input: 'Space', keyAction: 'hold', command: {execute: jest.fn()}})).toThrow('Bind input Space is already bound');
        expect(listen).not.toHaveBeenCalled();
        key('keydown', 'Space');
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test.each(['Shift', 'Alt', 'Control', 'Meta'])('requires a side for %s before registering listeners', modifier => {
        const listen = jest.spyOn(target, 'addEventListener');
        const command = {execute: jest.fn()};
        expect(() => handler.bind({input: modifier, keyAction: 'down', command})).toThrow(`${modifier}Left or ${modifier}Right`);
        expect(handler.isBound(modifier)).toBe(false);
        expect(listen).not.toHaveBeenCalled();
    });

    test('a physical modifier and letter fire independently across shifted and unshifted presses', () => {
        const shift = jest.fn();
        const letter = jest.fn();
        handler.bind({input: 'ShiftLeft', keyAction: 'hold', command: {execute: shift}});
        handler.bind({input: 'KeyA', keyAction: 'down', command: {execute: letter}});
        key('keydown', 'ShiftRight', {key: 'Shift', shiftKey: true});
        tick();
        expect(shift).not.toHaveBeenCalled();
        key('keyup', 'ShiftRight', {key: 'Shift'});
        key('keydown', 'ShiftLeft', {key: 'Shift', shiftKey: true});
        key('keydown', 'KeyA', {key: 'A', shiftKey: true});
        tick();
        expect(shift).toHaveBeenCalledTimes(1);
        expect(letter).toHaveBeenCalledTimes(1);
        key('keyup', 'KeyA', {key: 'A', shiftKey: true});
        key('keyup', 'ShiftLeft', {key: 'Shift'});
        key('keydown', 'KeyA', {key: 'a'});
        tick();
        expect(shift).toHaveBeenCalledTimes(1);
        expect(letter).toHaveBeenCalledTimes(2);
    });

    test('a Space down binding fires once per press and ignores repeat events', () => {
        const execute = jest.fn();
        handler.bind({input: 'Space', keyAction: 'down', command: {execute}});
        key('keydown', 'Space', {key: ' '});
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
        key('keydown', 'Space', {key: ' ', repeat: true});
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
        key('keyup', 'Space', {key: ' '});
        key('keydown', 'Space', {key: ' '});
        tick();
        expect(execute).toHaveBeenCalledTimes(2);
    });

    test.each(['down', 'up'] as const)('queues every %s across complete taps between ticks', keyAction => {
        const execute = jest.fn();
        const space: Bind = {input: 'Space', keyAction, command: {execute}};
        handler.bind(space);
        for (let i = 0; i < 3; i++) {
            key('keydown', 'Space');
            key('keydown', 'Space', {repeat: true});
            key('keyup', 'Space');
        }
        expect(space.state).toBe(true);
        expect(execute).not.toHaveBeenCalled();
        tick();
        expect(space.state).toBeNull();
        expect(execute).toHaveBeenCalledTimes(3);
        tick();
        expect(execute).toHaveBeenCalledTimes(3);
    });

    test('orders presses and releases by arrival, then runs each held key once in binding order', () => {
        const calls: string[] = [];
        const log = (name: string) => ({execute: () => calls.push(name)});
        handler.bind({input: 'KeyA', keyAction: 'down', command: log('A')});
        handler.bind({input: 'KeyB', keyAction: 'down', command: log('B')});
        handler.bind({input: 'KeyC', keyAction: 'up', command: log('C')});
        handler.bind({input: 'ShiftLeft', keyAction: 'hold', command: log('shift')});
        handler.bind({input: 'Space', keyAction: 'hold', command: log('space')});
        key('keydown', 'Space');
        key('keydown', 'ShiftLeft');
        key('keydown', 'KeyA');
        key('keyup', 'KeyC');
        key('keydown', 'KeyB');
        key('keyup', 'KeyA');
        key('keydown', 'KeyA');
        tick();
        expect(calls).toEqual(['A', 'C', 'B', 'A', 'shift', 'space']);
        calls.length = 0;
        tick();
        expect(calls).toEqual(['shift', 'space']);
    });

    test.each(['down', 'up', 'hold'] as const)('unbinding and reusing a %s binding invalidates pending work even during dispatch', keyAction => {
        const execute = jest.fn();
        const space: Bind = {input: 'Space', keyAction, command: {execute}};
        const press = () => key(keyAction === 'up' ? 'keyup' : 'keydown', 'Space');
        const rebind = () => {
            handler.unbind('Space');
            handler.bind(space);
        };
        handler.bind(space);
        handler.bind({input: 'KeyB', keyAction: 'down', command: {execute: rebind}});
        press();
        rebind();
        tick();
        expect(execute).not.toHaveBeenCalled();
        key('keydown', 'KeyB');
        press();
        tick();
        tick();
        expect(execute).not.toHaveBeenCalled();
        press();
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('input sent from a command waits for the next tick, including nested updates', () => {
        const calls: string[] = [];
        handler.bind({input: 'KeyA', keyAction: 'down', command: {execute: () => calls.push('A')}});
        handler.bind({input: 'KeyB', keyAction: 'hold', command: {execute: () => calls.push('B')}});
        handler.bind({
            input: 'Space',
            keyAction: 'down',
            command: {
                execute() {
                    key('keydown', 'KeyB');
                    key('keydown', 'KeyA');
                    key('keyup', 'KeyA');
                    key('keydown', 'KeyA');
                    handler.update();
                },
            },
        });
        key('keydown', 'Space');
        tick();
        expect(calls).toEqual([]);
        tick();
        expect(calls).toEqual(['A', 'A', 'B']);
        tick();
        expect(calls).toEqual(['A', 'A', 'B', 'B']);
    });

    test('repeat events cannot restart a hold after focus loss', () => {
        const execute = jest.fn();
        handler.bind({input: 'Space', keyAction: 'hold', command: {execute}});
        key('keydown', 'Space');
        key('keydown', 'Space', {repeat: true});
        tick();
        window.dispatchEvent(new Event('blur'));
        key('keydown', 'Space', {repeat: true});
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('standalone updates apply a hold triggered by a command on the next tick', () => {
        const execute = jest.fn();
        handler.bind({input: 'Space', keyAction: 'hold', command: {execute}});
        handler.bind({input: 'KeyA', keyAction: 'down', command: {execute: () => key('keydown', 'Space')}});
        key('keydown', 'KeyA');
        handler.update();
        expect(execute).not.toHaveBeenCalled();
        handler.update();
        expect(execute).toHaveBeenCalledTimes(1);
        key('keyup', 'Space');
        handler.update();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('a key press after a command throws is ready for the next update', () => {
        const failure = new Error('command failed');
        const execute = jest.fn().mockImplementationOnce(() => {
            throw failure;
        });
        handler.bind({input: 'Space', keyAction: 'down', command: {execute}});
        key('keydown', 'Space');
        expect(() => handler.update()).toThrow(failure);

        key('keydown', 'Space');
        handler.update();
        expect(execute).toHaveBeenCalledTimes(2);
    });

    test('a Semicolon hold binding releases even if Shift changes the character', () => {
        const execute = jest.fn();
        handler.bind({input: 'Semicolon', keyAction: 'hold', command: {execute}});
        key('keydown', 'Semicolon', {key: ':', shiftKey: true});
        tick();
        tick();
        expect(execute).toHaveBeenCalledTimes(2);
        key('keyup', 'Semicolon', {key: ';'});
        tick();
        expect(execute).toHaveBeenCalledTimes(2);
        key('keydown', 'Semicolon', {key: ';'});
        tick();
        expect(execute).toHaveBeenCalledTimes(3);
    });

    test('rebinding a held Space after release waits for a fresh press', () => {
        const execute = jest.fn();
        const space: Bind = {input: 'Space', keyAction: 'hold', command: {execute}};
        handler.bind(space);
        key('keydown', 'Space');
        tick();
        expect(execute).toHaveBeenCalledTimes(1);

        handler.unbind('Space');
        key('keyup', 'Space');
        handler.bind(space);
        tick();
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
        key('keydown', 'Space');
        tick();
        expect(execute).toHaveBeenCalledTimes(2);
    });

    test('rebinding Space discards a keydown deferred during command execution', () => {
        const execute = jest.fn();
        const space: Bind = {input: 'Space', keyAction: 'hold', command: {execute}};
        handler.bind(space);
        handler.bind({input: 'KeyA', keyAction: 'down', command: {execute: () => key('keydown', 'Space')}});
        key('keydown', 'KeyA');
        handler.update();

        handler.unbind('Space');
        key('keyup', 'Space');
        handler.bind(space);
        handler.lateUpdate();
        tick();
        expect(execute).not.toHaveBeenCalled();
        key('keydown', 'Space');
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test('a NumpadEnter up binding distinguishes the two Enter keys', () => {
        const execute = jest.fn();
        handler.bind({input: 'NumpadEnter', keyAction: 'up', command: {execute}});
        key('keyup', 'Enter', {key: 'Enter'});
        tick();
        expect(execute).not.toHaveBeenCalled();
        key('keyup', 'NumpadEnter', {key: 'Enter'});
        tick();
        expect(execute).toHaveBeenCalledTimes(1);
    });

    test.each(['target', 'window'])('%s blur releases held keys and preserves a pending down command', source => {
        const held = jest.fn();
        const down = jest.fn();
        handler.bind({input: 'KeyA', keyAction: 'hold', command: {execute: held}});
        handler.bind({input: 'KeyB', keyAction: 'down', command: {execute: down}});
        key('keydown', 'KeyA');
        tick();
        key('keydown', 'KeyB');
        (source === 'target' ? target : window).dispatchEvent(new Event('blur'));
        tick();
        expect(held).toHaveBeenCalledTimes(1);
        expect(down).toHaveBeenCalledTimes(1);
    });

    test.each(['keyup', 'blur'])('a %s during command execution wins over an earlier keydown', release => {
        const held = jest.fn();
        handler.bind({input: 'KeyA', keyAction: 'hold', command: {execute: held}});
        handler.bind({
            input: 'KeyB',
            keyAction: 'down',
            command: {
                execute: () => {
                    key('keydown', 'KeyA');
                    if (release === 'keyup') key('keyup', 'KeyA');
                    else window.dispatchEvent(new Event('blur'));
                },
            },
        });
        key('keydown', 'KeyB');
        tick();
        tick();
        expect(held).not.toHaveBeenCalled();
    });
});
