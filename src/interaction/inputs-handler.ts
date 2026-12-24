import {targetRegistrar} from './target-registrar';
import type {Bind, Entity, Command, PointerBind, PointerState} from '../core/engine.interface';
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

type EventCommand = (pointer?: PointerState) => void;

function isPointerBind(bind: Bind | PointerBind): bind is PointerBind {
    return pointerInputs.some(input => input === bind.input);
}

export class InputsHandler implements Entity {
    private target: Target;
    private destroyed = false;

    private blurWindow?: Window | null;
    private isUpdating = false;

    private keyBindings: {[key: string]: Bind} = {};
    private deferredStateChanges = new Map<Bind, true | null>();
    private keyCommands: Array<Command> = [];

    private readonly tracker?: PointerTracker;
    private readonly eventBindings = new Map<string, EventCommand>();
    private pendingEvents: {input: string; command: EventCommand; pointer?: PointerState}[] = [];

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

    private handleKeyDown = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.keyBindings[e.code];
        if (bind?.keyAction === KEY_ACTION_HOLD || (bind?.keyAction === KEY_ACTION_DOWN && !e.repeat)) this.setBindState(bind, true);
    };

    private handleKeyUp = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.keyBindings[e.code];
        if (bind?.keyAction === KEY_ACTION_HOLD) this.setBindState(bind, null);
        if (bind?.keyAction === KEY_ACTION_UP) this.setBindState(bind, true);
    };

    private releaseHeldKeys = () => {
        for (const bind of Object.values(this.keyBindings)) {
            if (bind.keyAction === KEY_ACTION_HOLD) this.setBindState(bind, null);
        }
    };

    private queueEvent = (input: string, pointer?: PointerState) => {
        const command = this.eventBindings.get(input);
        if (command) this.pendingEvents.push({input, command, pointer});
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
        return Object.hasOwn(this.keyBindings, input) || this.eventBindings.has(input);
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
            this.eventBindings.set(input, pointer => {
                if (pointer) bind.command.execute(pointer);
            });
        } else if (validMouseEvents.has(input)) {
            this.listen(input, this.handleClick);
            this.eventBindings.set(input, () => bind.command.execute());
        } else {
            this.setupKeyboardBinding(bind);
            this.keyBindings[input] = bind;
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

        if (keyAction === KEY_ACTION_UP || keyAction === KEY_ACTION_HOLD) this.listen('keyup', this.handleKeyUp);
        if (keyAction === KEY_ACTION_DOWN || keyAction === KEY_ACTION_HOLD) this.listen('keydown', this.handleKeyDown);
        if (keyAction === KEY_ACTION_HOLD && !this.eventListeners.blur) {
            this.listen('blur', this.releaseHeldKeys);
            if ('defaultView' in this.target) this.blurWindow = this.target.defaultView;
            else if ('ownerDocument' in this.target) this.blurWindow = this.target.ownerDocument.defaultView;
            this.blurWindow?.addEventListener('blur', this.releaseHeldKeys);
        }
    }

    unbind(input: string) {
        if (this.eventBindings.delete(input)) return;
        if (this.isBound(input)) {
            const bind = this.keyBindings[input];
            bind.state = null;
            this.deferredStateChanges.delete(bind);
            delete this.keyBindings[input];
        } else {
            console.warn(`Bind input ${input} was not bound`);
        }
    }

    update() {
        if (this.isUpdating || this.destroyed) return;
        this.isUpdating = true;

        try {
            this.tracker?.update();
            const events = this.pendingEvents;
            this.pendingEvents = [];
            for (const key of Object.keys(this.keyBindings)) {
                const bind = this.keyBindings[key];
                if (bind.state) {
                    this.keyCommands.push(bind.command);
                    if (bind.keyAction !== KEY_ACTION_HOLD) {
                        bind.state = null;
                    }
                }
            }

            while (this.keyCommands.length > 0 && this.canProcess()) {
                const command = this.keyCommands.pop();
                command?.execute();
            }
            for (const {input, command, pointer} of events) {
                if (this.destroyed || !this.canProcess()) break;
                if (this.eventBindings.get(input) === command) command(pointer);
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
        this.eventBindings.clear();
        this.pendingEvents.length = 0;
        for (const key of Object.keys(this.eventListeners)) {
            this.target.removeEventListener(key, this.eventListeners[key]);
        }
        this.blurWindow?.removeEventListener('blur', this.releaseHeldKeys);
        this.eventListeners = {};
        for (const bind of Object.values(this.keyBindings)) {
            if (bind.state) bind.state = null;
        }
        this.keyBindings = {};
        this.keyCommands.length = 0;
        this.deferredStateChanges.clear();
    }
}
