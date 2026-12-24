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

export const validMouseEvents = new Set<string>([MOUSE_EVENT_CLICK, MOUSE_EVENT_DOUBLE_CLICK]);

export const pointerInputs = ['pointerdown', 'pointerup', 'pointermove', 'pointerenter', 'pointerleave', 'pointercancel'] as const;
