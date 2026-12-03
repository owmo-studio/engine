import {Registrar} from '../helpers/registrar';
import {Bind, Entity, Command} from '../core/engine.interface';
import {sidedModifiers, validActions, validMouseEvents, validTouchEvents} from './inputs-handler.constants';

export type Target = Window | Document | HTMLCanvasElement | HTMLElement;

class TargetRegistrar extends Registrar {
    static #instance: TargetRegistrar;
    private constructor() {
        super();
    }
    static get instance(): TargetRegistrar {
        if (!TargetRegistrar.#instance) {
            TargetRegistrar.#instance = new TargetRegistrar();
        }
        return TargetRegistrar.#instance;
    }
}

export class InputsHandler implements Entity {
    private target: Target;
    private destroyed = false;

    private blurWindow?: Window | null;
    private lock: boolean = false;

    private binds: {[key: string]: Bind} = {};
    private deferredStateChanges = new Map<Bind, true | null>();
    private commandsToExecute: Array<Command> = [];

    private eventListeners: {[key: string]: (e: Event | KeyboardEvent | MouseEvent | PointerEvent | TouchEvent) => void} = {};

    constructor(
        {target}: {target: Target},
        private readonly canProcess: () => boolean = () => true,
    ) {
        if (!TargetRegistrar.instance.register(target)) {
            throw new Error('Target has already been registered');
        }
        this.target = target;
    }

    private setState(bind: Bind, state: true | null) {
        if (this.lock || this.deferredStateChanges.has(bind)) this.deferredStateChanges.set(bind, state);
        else bind.state = state;
    }

    private handleKeyDown = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.binds[e.code];
        if (bind?.keyAction === 'hold' || (bind?.keyAction === 'down' && !e.repeat)) this.setState(bind, true);
    };

    private handleKeyUp = (e: Event): void => {
        if (!(e instanceof KeyboardEvent)) return;
        const bind = this.binds[e.code];
        if (bind?.keyAction === 'hold') this.setState(bind, null);
        if (bind?.keyAction === 'up') this.setState(bind, true);
    };

    private releaseHeldKeys = () => {
        for (const bind of Object.values(this.binds)) {
            if (bind.keyAction === 'hold') this.setState(bind, null);
        }
    };

    private handleClick = (e: Event): void => {
        if (e instanceof PointerEvent && this.isBound('click')) this.setState(this.binds.click, true);
    };

    private handleDblClick = (e: Event): void => {
        if (e instanceof MouseEvent && this.isBound('dblclick')) this.setState(this.binds.dblclick, true);
    };

    private listen(event: string, handler: (e: Event) => void) {
        if (this.eventListeners[event]) return;
        this.target.addEventListener(event, handler);
        this.eventListeners[event] = handler;
    }

    isBound(input: string) {
        return Object.keys(this.binds).includes(input);
    }

    bind(bind: Bind) {
        if (this.destroyed) throw new Error('InputsHandler has already been destroyed');
        const {input, keyAction, command} = bind;

        if (!command) {
            throw new Error(`A valid Command must be provided`);
        }

        if (validMouseEvents.has(input)) {
            this.listen(input, input === 'dblclick' ? this.handleDblClick : this.handleClick);
        } else if (validTouchEvents.has(input)) {
            // Touch
        } else {
            if (sidedModifiers.has(input)) {
                throw new Error(`Use ${input}Left or ${input}Right to bind a physical modifier key`);
            }
            if (typeof input !== 'string' || !/^[A-Z][A-Za-z0-9]+$/.test(input)) {
                throw new Error('Keyboard bindings require a KeyboardEvent.code such as KeyA or Space');
            }
            if (!keyAction) throw new Error(`You must provide a keyAction for keyboard inputs: ['down', 'up', 'hold']`);

            if (!validActions.has(keyAction)) {
                throw new Error(`Action ${keyAction} is not a valid Key keyAction`);
            }

            if (keyAction === 'up' || keyAction === 'hold') this.listen('keyup', this.handleKeyUp);
            if (keyAction === 'down' || keyAction === 'hold') this.listen('keydown', this.handleKeyDown);
            if (keyAction === 'hold' && !this.eventListeners.blur) {
                this.listen('blur', this.releaseHeldKeys);
                if ('defaultView' in this.target) this.blurWindow = this.target.defaultView;
                else if ('ownerDocument' in this.target) this.blurWindow = this.target.ownerDocument.defaultView;
                this.blurWindow?.addEventListener('blur', this.releaseHeldKeys);
            }
        }

        if (this.isBound(input)) {
            throw new Error(`Bind input ${input} is already bound`);
        }

        this.binds[input] = bind;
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
        this.lock = true;

        for (const key of Object.keys(this.binds)) {
            const bind = this.binds[key];
            if (bind.state) {
                this.commandsToExecute.push(bind.command);
                if (bind.keyAction !== 'hold') {
                    bind.state = null;
                }
            }
        }

        while (this.commandsToExecute.length > 0 && this.canProcess()) {
            const command = this.commandsToExecute.pop();
            command?.execute();
        }

        this.lock = false;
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
        TargetRegistrar.instance.delist(this.target);
        for (const key of Object.keys(this.eventListeners)) {
            this.target.removeEventListener(key, this.eventListeners[key]);
        }
        this.blurWindow?.removeEventListener('blur', this.releaseHeldKeys);
        this.eventListeners = {};
        this.binds = {};
        this.commandsToExecute.length = 0;
        this.deferredStateChanges.clear();
    }
}
