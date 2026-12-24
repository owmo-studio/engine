import type {PointerInput, PointerState} from '../core/engine.interface';
import {pointerInputs} from './inputs-handler.constants';

interface Contact {
    id: number;
    pointerType: string;
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
    pressure: number;
    isDown: boolean;
    outside: boolean;
}

const outsideEvents = ['pointermove', 'pointerup', 'pointercancel'] as const;
export const noPointers: readonly PointerState[] = Object.freeze([]);

export class PointerTracker {
    private readonly contacts = new Map<number, Contact>();
    private readonly view: Window | null;
    private readonly touchAction: string;
    private current: readonly PointerState[] = noPointers;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly onInput: (input: PointerInput, pointer: PointerState) => void,
    ) {
        this.touchAction = canvas.style.touchAction;
        if (!this.touchAction) canvas.style.touchAction = 'none';
        this.view = canvas.ownerDocument.defaultView;
        for (const input of pointerInputs) canvas.addEventListener(input, this.handlePointer);
        canvas.addEventListener('lostpointercapture', this.handleLostCapture);
        for (const input of outsideEvents) this.view?.addEventListener(input, this.handleOutside, true);
        this.view?.addEventListener('blur', this.cancelAll);
        canvas.ownerDocument.addEventListener('visibilitychange', this.handleVisibility);
    }

    get pointers() {
        return this.current;
    }

    get pointer(): PointerState | undefined {
        return this.current.find(pointer => pointer.isDown) ?? this.current[0];
    }

    private snapshot(contact: Contact, bounds: DOMRect): PointerState {
        const {id, pointerType, clientX, clientY, startX, startY, pressure, isDown} = contact;
        const {width, height} = this.canvas;
        const u = bounds.width ? (clientX - bounds.left) / bounds.width : 0;
        const v = bounds.height ? (clientY - bounds.top) / bounds.height : 0;
        return Object.freeze({
            id,
            pointerType,
            x: u * width,
            y: v * height,
            u,
            v,
            deltaX: bounds.width ? ((clientX - startX) / bounds.width) * width : 0,
            deltaY: bounds.height ? ((clientY - startY) / bounds.height) * height : 0,
            pressure,
            isDown,
            isInside: !contact.outside && bounds.width > 0 && bounds.height > 0 && u >= 0 && u < 1 && v >= 0 && v < 1,
        });
    }

    private handleOutside = (event: PointerEvent) => {
        if (event.target !== this.canvas && this.contacts.get(event.pointerId)?.isDown && !event.composedPath().includes(this.canvas)) {
            this.handlePointer(event);
        }
    };

    private handlePointer = (event: PointerEvent) => {
        const input = event.type as PointerInput;
        const {pointerId: id, pointerType, clientX, clientY} = event;
        const previous = this.contacts.get(id);
        const released = input === 'pointerup' || input === 'pointercancel';
        const isDown = !released && (input === 'pointerdown' || previous?.isDown === true);
        const contact: Contact = {
            id,
            pointerType,
            clientX,
            clientY,
            startX: previous?.startX ?? clientX,
            startY: previous?.startY ?? clientY,
            pressure: released ? 0 : event.pressure,
            isDown,
            outside: input === 'pointerleave' || input === 'pointercancel' || event.target !== this.canvas,
        };
        const pointer = this.snapshot(contact, this.canvas.getBoundingClientRect());
        if (isDown || (pointerType !== 'touch' && pointer.isInside)) this.contacts.set(id, contact);
        else this.contacts.delete(id);

        if (input === 'pointerdown') {
            try {
                this.canvas.setPointerCapture?.(id);
            } catch {
                // Inactive or synthetic pointers cannot be captured. Window listeners still handle outside releases.
            }
        }
        this.onInput(input, pointer);
    };

    private handleLostCapture = (event: PointerEvent) => {
        const contact = this.contacts.get(event.pointerId);
        if (contact?.isDown) this.cancel(contact);
    };

    private cancel(contact: Contact) {
        this.contacts.delete(contact.id);
        if (!contact.isDown) return;
        const pointer = this.snapshot({...contact, isDown: false, pressure: 0, outside: true}, this.canvas.getBoundingClientRect());
        this.onInput('pointercancel', pointer);
        if (this.canvas.hasPointerCapture?.(contact.id)) this.canvas.releasePointerCapture(contact.id);
    }

    private cancelAll = () => {
        for (const contact of this.contacts.values()) this.cancel(contact);
    };

    private handleVisibility = () => {
        if (this.canvas.ownerDocument.hidden) this.cancelAll();
    };

    update() {
        if (!this.contacts.size) {
            this.current = noPointers;
            return;
        }
        const bounds = this.canvas.getBoundingClientRect();
        const pointers: PointerState[] = [];
        for (const contact of this.contacts.values()) {
            pointers.push(this.snapshot(contact, bounds));
            contact.startX = contact.clientX;
            contact.startY = contact.clientY;
        }
        this.current = Object.freeze(pointers);
    }

    destroy() {
        const {canvas} = this;
        for (const input of pointerInputs) canvas.removeEventListener(input, this.handlePointer);
        canvas.removeEventListener('lostpointercapture', this.handleLostCapture);
        for (const input of outsideEvents) this.view?.removeEventListener(input, this.handleOutside, true);
        this.view?.removeEventListener('blur', this.cancelAll);
        canvas.ownerDocument.removeEventListener('visibilitychange', this.handleVisibility);
        if (!this.touchAction && canvas.style.touchAction === 'none') canvas.style.touchAction = this.touchAction;
        for (const id of this.contacts.keys()) {
            if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
        }
        this.contacts.clear();
        this.current = noPointers;
    }
}
