import {targetRegistrar} from './target-registrar';
import type {Bind, Entity, PointerBind, PointerState} from '../core/engine.interface';
import {noPointers, PointerTracker} from './pointer-tracker';
import {
    KEY_ACTION_DOWN,
    KEY_ACTION_UP,
    KEY_ACTION_HOLD,
    MOUSE_EVENT_DOUBLE_CLICK,
    unsidedModifierCodes,
    validKeyActions,
    validMouseEvents,
    pointerInputs,
} from './inputs-handler.constants';

export type Target = Window | Document | HTMLCanvasElement | HTMLElement;

interface InputBinding {
    key?: Bind;
    execute: (pointer?: PointerState) => void;
}

function isPointerBind(bind: Bind | PointerBind): bind is PointerBind {
    return pointerInputs.some(input => input === bind.input);
}

export class InputsHandler implements Entity {
    private target: Target;
    private destroyed = false;

    private blurWindow?: Window | null;
    private isUpdating = false;

    private readonly tracker?: PointerTracker;
    private readonly bindings = new Map<string, InputBinding>();
    private readonly deferredStateChanges = new Map<Bind, true | null>();
    private pendingEvents: {input: string; binding: InputBinding; pointer?: PointerState}[] = [];

    private eventListeners: {[key: string]: (e: Event) => void} = {};

    constructor(
        {target, canvas = target instanceof HTMLCanvasElement ? target : undefined}: {target: Target; canvas?: HTMLCanvasElement},
        private readonly canProcess: () => boolean = () => true,
    ) {
        if (!targetRegistrar.register(target)) {
            throw new Error('Target has already been registered');
        }
        this.target = target;
        if (canvas) this.tracker = new PointerTracker(canvas, this.queueEvent);
    }

    get pointer(): PointerState | undefined {
        return this.tracker?.pointer;
    }

    get pointers(): readonly PointerState[] {
        return this.tracker?.pointers ?? noPointers;
    }

    private setBindState(bind: Bind, state: true | null) {
        if (this.isUpdating || this.deferredStateChanges.has(bind)) this.deferredStateChanges.set(bind, state);
        else bind.state = state;
    }

    private handleKey = (event: Event) => {
        if (!(event instanceof KeyboardEvent)) return;
        const pressed = event.type === 'keydown';
        if (pressed && event.repeat) return;
        const bind = this.bindings.get(event.code)?.key;
        if (!bind) return;
        if (bind.keyAction === KEY_ACTION_HOLD) {
            this.setBindState(bind, pressed ? true : null);
        } else if (bind.keyAction === (pressed ? KEY_ACTION_DOWN : KEY_ACTION_UP)) {
            this.setBindState(bind, true);
            this.queueEvent(event.code);
        }
    };

    private releaseHeldKeys = () => {
        for (const {key} of this.bindings.values()) {
            if (key?.keyAction === KEY_ACTION_HOLD) this.setBindState(key, null);
        }
    };

    private queueEvent = (input: string, pointer?: PointerState) => {
        const binding = this.bindings.get(input);
        if (binding) this.pendingEvents.push({input, binding, pointer});
    };

    private handleClick = (event: Event) => {
        if (event.type !== MOUSE_EVENT_DOUBLE_CLICK || event instanceof MouseEvent) this.queueEvent(event.type);
    };

    private listen(event: string, handler: (e: Event) => void) {
        if (this.eventListeners[event]) return;
        this.target.addEventListener(event, handler);
        this.eventListeners[event] = handler;
    }

    isBound(input: string) {
        return this.bindings.has(input);
    }

    bind(bind: PointerBind): void;
    bind(bind: Bind): void;
    bind(bind: Bind | PointerBind) {
        if (this.destroyed) throw new Error('InputsHandler has already been destroyed');
        const {input, command} = bind;

        if (!command) {
            throw new Error(`A valid Command must be provided`);
        }

        if (this.isBound(input)) {
            throw new Error(`Bind input ${input} is already bound`);
        }

        if (isPointerBind(bind)) {
            this.bindings.set(input, {
                execute: pointer => {
                    if (pointer) bind.command.execute(pointer);
                },
            });
        } else if (validMouseEvents.has(input)) {
            this.listen(input, this.handleClick);
            this.bindings.set(input, {execute: () => bind.command.execute()});
        } else {
            this.setupKeyboardBinding(bind);
            this.bindings.set(input, {key: bind, execute: () => bind.command.execute()});
        }
    }

    private setupKeyboardBinding({input, keyAction}: Bind) {
        if (unsidedModifierCodes.has(input)) {
            throw new Error(`Use ${input}Left or ${input}Right to bind a physical modifier key`);
        }
        if (typeof input !== 'string' || !/^[A-Z][A-Za-z0-9]+$/.test(input)) {
            throw new Error('Keyboard bindings require a KeyboardEvent.code such as KeyA or Space');
        }
        if (!keyAction || !validKeyActions.has(keyAction)) {
            const expected = Array.from(validKeyActions).join(', ');
            if (keyAction === undefined) throw new Error(`Keyboard bindings require a keyAction. Expected: ${expected}.`);
            throw new Error(`Invalid keyAction "${String(keyAction)}". Expected: ${expected}.`);
        }

        if (keyAction === KEY_ACTION_UP || keyAction === KEY_ACTION_HOLD) this.listen('keyup', this.handleKey);
        if (keyAction === KEY_ACTION_DOWN || keyAction === KEY_ACTION_HOLD) this.listen('keydown', this.handleKey);
        if (keyAction === KEY_ACTION_HOLD && !this.eventListeners.blur) {
            this.listen('blur', this.releaseHeldKeys);
            if ('defaultView' in this.target) this.blurWindow = this.target.defaultView;
            else if ('ownerDocument' in this.target) this.blurWindow = this.target.ownerDocument.defaultView;
            this.blurWindow?.addEventListener('blur', this.releaseHeldKeys);
        }
    }

    unbind(input: string) {
        const binding = this.bindings.get(input);
        if (!binding) {
            console.warn(`Bind input ${input} was not bound`);
            return;
        }
        this.bindings.delete(input);
        if (binding.key) {
            binding.key.state = null;
            this.deferredStateChanges.delete(binding.key);
        }
    }

    update() {
        if (this.isUpdating || this.destroyed) return;
        this.isUpdating = true;

        try {
            if (this.deferredStateChanges.size) this.lateUpdate();
            this.tracker?.update();
            const events = this.pendingEvents;
            this.pendingEvents = [];
            for (const [input, binding] of this.bindings) {
                const {key} = binding;
                if (!key?.state) continue;
                if (key.keyAction === KEY_ACTION_HOLD) events.push({input, binding});
                else key.state = null;
            }

            for (const {input, binding, pointer} of events) {
                if (this.destroyed || !this.canProcess()) break;
                if (this.bindings.get(input) === binding) binding.execute(pointer);
            }
        } finally {
            this.isUpdating = false;
        }
    }

    lateUpdate() {
        for (const [bind, state] of this.deferredStateChanges) bind.state = state;
        this.deferredStateChanges.clear();
    }

    destroy() {
        if (this.destroyed) {
            throw new Error('InputsHandler has already been destroyed');
        }
        this.destroyed = true;
        targetRegistrar.delist(this.target);
        this.tracker?.destroy();
        for (const {key} of this.bindings.values()) {
            if (key?.state) key.state = null;
        }
        this.bindings.clear();
        this.pendingEvents.length = 0;
        for (const key of Object.keys(this.eventListeners)) {
            this.target.removeEventListener(key, this.eventListeners[key]);
        }
        this.blurWindow?.removeEventListener('blur', this.releaseHeldKeys);
        this.eventListeners = {};
        this.deferredStateChanges.clear();
    }
}
