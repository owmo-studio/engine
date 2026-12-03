export const KEY_ACTION_DOWN = 'down';
export const KEY_ACTION_UP = 'up';
export const KEY_ACTION_HOLD = 'hold';

export type KeyAction = typeof KEY_ACTION_DOWN | typeof KEY_ACTION_UP | typeof KEY_ACTION_HOLD;
export const validKeyActions = new Set<KeyAction>([KEY_ACTION_DOWN, KEY_ACTION_UP, KEY_ACTION_HOLD]);

export const MODIFIER_CODE_ALT = 'Alt';
export const MODIFIER_CODE_CONTROL = 'Control';
export const MODIFIER_CODE_META = 'Meta';
export const MODIFIER_CODE_SHIFT = 'Shift';

export const unsidedModifierCodes = new Set<string>([MODIFIER_CODE_ALT, MODIFIER_CODE_CONTROL, MODIFIER_CODE_META, MODIFIER_CODE_SHIFT]);

export const MOUSE_EVENT_CLICK = 'click';
export const MOUSE_EVENT_DOUBLE_CLICK = 'dblclick';
export const MOUSE_EVENT_DOWN = 'mousedown';
export const MOUSE_EVENT_UP = 'mouseup';
export const MOUSE_EVENT_MOVE = 'mousemove';
export const MOUSE_EVENT_ENTER = 'mouseenter';
export const MOUSE_EVENT_LEAVE = 'mouseleave';
export const MOUSE_EVENT_OVER = 'mouseover';
export const MOUSE_EVENT_OUT = 'mouseout';
export const MOUSE_EVENT_CONTEXT_MENU = 'contextmenu';

export const validMouseEvents = new Set<string>([
    MOUSE_EVENT_CLICK,
    MOUSE_EVENT_DOUBLE_CLICK,
    // Not implemented:
    // MOUSE_EVENT_DOWN,
    // MOUSE_EVENT_UP,
    // MOUSE_EVENT_MOVE,
    // MOUSE_EVENT_ENTER,
    // MOUSE_EVENT_LEAVE,
    // MOUSE_EVENT_OVER,
    // MOUSE_EVENT_OUT,
    // MOUSE_EVENT_CONTEXT_MENU,
]);

export const TOUCH_EVENT_START = 'touchstart';
export const TOUCH_EVENT_END = 'touchend';
export const TOUCH_EVENT_MOVE = 'touchmove';
export const TOUCH_EVENT_CANCEL = 'touchcancel';

export const validTouchEvents = new Set<string>([
    // Not implemented:
    // TOUCH_EVENT_START,
    // TOUCH_EVENT_END,
    // TOUCH_EVENT_MOVE,
    // TOUCH_EVENT_CANCEL,
]);
