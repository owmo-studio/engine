import type {KeyAction, pointerInputs} from '../interaction/inputs-handler.constants';

export type Seed = string | number;

export type FitMode = 'fill' | 'aspect' | 'exact';
export type RenderMethod = 'realtime' | 'offline';

export interface ExportInfo {
    durationMs: number;
    exported: boolean;
}

export type TickInfo = {state: EngineState; frame: number; durationMs: number} & (
    | {renderMethod: 'realtime'; fps: number}
    | {renderMethod: 'offline'; sample: number; samples: number}
);

export interface FastForwardProgress {
    state: EngineState;
    frame: number;
    step: number;
    steps: number;
    durationMs: number;
}

export interface Reporter {
    onFastForwardProgress?: (info: FastForwardProgress) => void;
    onTickEnd?: (info: TickInfo) => void;
    onExportComplete?: (info: ExportInfo) => void;
}

export interface EngineState {
    readonly isHeadless: boolean;
    readonly isFullscreen: boolean;
    readonly phase: 'new' | 'ready' | 'running' | 'destroyed';
    readonly renderMethod: RenderMethod | undefined;
    readonly seed: Seed | undefined;
    readonly resolution: Resolution | undefined;
}

export interface Configuration {
    seed?: Seed;

    css?: string;
    canvas?: HTMLCanvasElement;
    canToggleFullscreen?: boolean;
    keepCanvasOnDestroy?: boolean;
    debounceResizeMs?: number;

    fitMode?: FitMode;

    width?: number;
    height?: number;
    aspectRatio?: number;
    devicePixelRatio?: number;
    canvasPadding?: number;

    renderMethod?: RenderMethod;
    runWhenHidden?: boolean;

    frame?: number;
    samples?: number;
    framerate?: number;
    fixedRate?: number;
    maxFixedSteps?: number;
}

export interface Resolution {
    readonly width: number;
    readonly height: number;
    readonly aspectRatio: number;
    readonly devicePixelRatio: number;
}

export interface FrameData {
    readonly deltaTime: number;
    readonly elapsedTime: number;
    readonly resolution: Resolution;
    readonly sample: number;
    readonly frame: number;
    readonly fps: number;
}

export interface FixedStep {
    readonly step: number;
    readonly deltaTime: number;
    readonly elapsedTime: number;
    readonly resolution: Resolution;
}

export interface Entity {
    isActive?: boolean;
    start?: () => void;
    resize?: (resolution: Resolution) => void;
    fixedUpdate?: (step: FixedStep) => void;
    update?: (frameData: FrameData) => void;
    lateUpdate?: (frameData: FrameData) => void;
    execute?: (frameData: FrameData) => void;
    finish?: () => void;
    destroy?: () => void;
}

export interface Command {
    execute: () => void;
}

export interface Bind {
    input: string;
    keyAction?: KeyAction;
    command: Command;
    state?: true | null;
}

export type PointerInput = (typeof pointerInputs)[number];

export interface PointerState {
    readonly id: number;
    readonly pointerType: string;
    readonly x: number;
    readonly y: number;
    readonly u: number;
    readonly v: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly pressure: number;
    readonly isDown: boolean;
    readonly isInside: boolean;
}

export interface PointerBind {
    input: PointerInput;
    command: {execute: (pointer: PointerState) => void};
}

export type Callback = (params: {[key: string]: any}) => any;
