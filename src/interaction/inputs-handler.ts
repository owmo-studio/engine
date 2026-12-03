import {targetRegistrar} from './target-registrar';
import {Bind, Entity, Command} from '../core/engine.interface';
import {
    KEY_ACTION_DOWN,
    KEY_ACTION_UP,
    KEY_ACTION_HOLD,
    MOUSE_EVENT_CLICK,
    MOUSE_EVENT_DOUBLE_CLICK,
    unsidedModifierCodes,
    validKeyActions,
    validMouseEvents,
    validTouchEvents,
} from './inputs-handler.constants';

export type Target = Window | Document | HTMLCanvasElement | HTMLElement;

export class InputsHandler implements Entity {
    private target: Target;
    private destroyed = false;

    private blurWindow?: Window | null;
    private isUpdating = false;

    private binds: {[key: string]: Bind} = {};
    private deferredStateChanges = new Map<Bind, true | null>();
    private commandsToExecute: Array<Command> = [];

    private eventListeners: {[key: string]: (e: Event) => void} = {};

    constructor(
        {target}: {target: Target},
        private readonly canProcess: () => boolean = () => true,
    ) {
        if (!targetRegistrar.register(target)) {
            throw new Error('Target has already been registered');
        }
        this.target = target;
    }

    private setBindState(bind: Bind, state: true | null) {
        if (this.isUpdating || this.deferredStateChanges.has(bind)) this.deferredStateChanges.set(bind, state);
        else bind.state = state;
    }

    private handleKeyDown = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.binds[e.code];
        if (bind?.keyAction === KEY_ACTION_HOLD || (bind?.keyAction === KEY_ACTION_DOWN && !e.repeat)) this.setBindState(bind, true);
    };

    private handleKeyUp = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.binds[e.code];
        if (bind?.keyAction === KEY_ACTION_HOLD) this.setBindState(bind, null);
        if (bind?.keyAction === KEY_ACTION_UP) this.setBindState(bind, true);
    };

    private releaseHeldKeys = () => {
        for (const bind of Object.values(this.binds)) {
            if (bind.keyAction === KEY_ACTION_HOLD) this.setBindState(bind, null);
        }
    };

    private handleClick = (): void => {
        if (this.isBound(MOUSE_EVENT_CLICK)) this.setBindState(this.binds[MOUSE_EVENT_CLICK], true);
    };

    private handleDblClick = (e: Event): void => {
        if (e instanceof MouseEvent && this.isBound(MOUSE_EVENT_DOUBLE_CLICK)) this.setBindState(this.binds[MOUSE_EVENT_DOUBLE_CLICK], true);
    };

    private listen(event: string, handler: (e: Event) => void) {
        if (this.eventListeners[event]) return;
        this.target.addEventListener(event, handler);
        this.eventListeners[event] = handler;
    }

    isBound(input: string) {
        return Object.hasOwn(this.binds, input);
    }

    bind(bind: Bind) {
        if (this.destroyed) throw new Error('InputsHandler has already been destroyed');
        const {input, command} = bind;

        if (!command) {
            throw new Error(`A valid Command must be provided`);
        }

        if (this.isBound(input)) {
            throw new Error(`Bind input ${input} is already bound`);
        }

        if (validMouseEvents.has(input)) {
            this.setupMouseBinding(bind);
        } else if (validTouchEvents.has(input)) {
            this.setupTouchBinding(bind);
        } else {
            this.setupKeyboardBinding(bind);
        }

        this.binds[input] = bind;
    }

    private setupMouseBinding({input}: Bind) {
        this.listen(input, input === MOUSE_EVENT_DOUBLE_CLICK ? this.handleDblClick : this.handleClick);
    }

    private setupTouchBinding(_bind: Bind) {
        // Touch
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
        if (this.isBound(input)) {
            const bind = this.binds[input];
            bind.state = null;
            this.deferredStateChanges.delete(bind);
            delete this.binds[input];
        } else {
            console.warn(`Bind input ${input} was not bound`);
        }
    }

    update() {
        const wasUpdating = this.isUpdating;
        this.isUpdating = true;

        try {
            for (const key of Object.keys(this.binds)) {
                const bind = this.binds[key];
                if (bind.state) {
                    this.commandsToExecute.push(bind.command);
                    if (bind.keyAction !== KEY_ACTION_HOLD) {
                        bind.state = null;
                    }
                }
            }

            while (this.commandsToExecute.length > 0 && this.canProcess()) {
                const command = this.commandsToExecute.pop();
                command?.execute();
            }
        } finally {
            this.isUpdating = wasUpdating;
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
        for (const key of Object.keys(this.eventListeners)) {
            this.target.removeEventListener(key, this.eventListeners[key]);
        }
        this.blurWindow?.removeEventListener('blur', this.releaseHeldKeys);
        this.eventListeners = {};
        for (const bind of Object.values(this.binds)) {
            if (bind.state) bind.state = null;
        }
        this.binds = {};
        this.commandsToExecute.length = 0;
        this.deferredStateChanges.clear();
    }
}
