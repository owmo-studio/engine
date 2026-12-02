type Seed = string | number;
type FitMode = 'fill' | 'aspect' | 'exact';
type RenderMethod = 'realtime' | 'offline';
interface Configuration {
    seed?: Seed;
    css?: string;
    canvas?: HTMLCanvasElement;
    canToggleFullscreen?: boolean;
    keepCanvasOnDestroy?: boolean;
    debounceResizeMs?: number;
    logRenderInfo?: boolean;
    fitMode?: FitMode;
    width?: number;
    height?: number;
    aspectRatio?: number;
    devicePixelRatio?: number;
    canvasPadding?: number;
    renderMethod?: RenderMethod;
    frame?: number;
    samples?: number;
    framerate?: number;
}
interface Resolution {
    width: number;
    height: number;
    aspectRatio: number;
    devicePixelRatio: number;
}
interface FrameData {
    deltaTime: number;
    elapsedTime: number;
    resolution: Resolution;
    sample: number;
    frame: number;
    fps: number;
}
interface Entity {
    isActive?: boolean;
    start?: () => void;
    resize?: (resolution: Resolution) => void;
    update?: (frameData: FrameData) => void;
    lateUpdate?: (frameData: FrameData) => void;
    execute?: (frameData: FrameData) => void;
    finish?: () => void;
    destroy?: () => void;
}
interface Command {
    execute: () => void;
}
interface Bind {
    input: string;
    keyAction?: string;
    command: Command;
    state?: true | null;
}
type Callback = (params?: {
    [key: string]: any;
}) => any;

type Target = Window | Document | HTMLCanvasElement | HTMLElement;
declare class InputsHandler implements Entity {
    private readonly canProcess;
    private target;
    private blurWindow?;
    private lock;
    private binds;
    private deferredStateChanges;
    private commandsToExecute;
    private eventListeners;
    constructor({ target }: {
        target: Target;
    }, canProcess?: () => boolean);
    private setState;
    private handleKeyDown;
    private handleKeyUp;
    private releaseHeldKeys;
    private handleClick;
    private handleDblClick;
    private listen;
    isBound(input: string): boolean;
    bind(bind: Bind): void;
    unbind(input: string): void;
    update(): void;
    lateUpdate(): void;
    destroy(): void;
}

type PRNG_TYPE = 'sfc32' | 'sfc64' | 'sfc128';
interface PRNG {
    nextNumber: () => number;
    nextNumberInclusive: () => number;
}

interface RandomParams {
    seed?: Seed;
    prng?: PRNG_TYPE;
}
declare class Random {
    private prng;
    constructor(params: RandomParams);
    static generateSeed(digits?: number): number;
    static generateHashSeed(): string;
    dec(): number;
    inc(): number;
    num(a: number, b: number): number;
    adj(a: number, b: number): number;
    int(a: number, b: number): number;
    bool(p: number): boolean;
    pick<T>(arr: T[]): T;
}

interface NodeParams {
    label?: string;
    parents?: Array<Node>;
    children?: Array<Node>;
    callback: Callback;
}
declare class Node {
    #private;
    label: string;
    private callback;
    get parents(): Node[];
    get children(): Node[];
    get hasExecuted(): boolean;
    get output(): object;
    constructor({ label, callback, parents, children }: NodeParams);
    isChildOf(node: Node): boolean;
    isParentOf(node: Node): boolean;
    private checkForSelfLinking;
    private hasParentToChildConnection;
    linkParent(node: Node): void;
    unlinkParent(node: Node): void;
    private hasChildToParentConnection;
    linkChild(node: Node): void;
    unlinkChild(node: Node): void;
    reset(): void;
    execute(globals: object): void;
    destroy(): void;
}

interface PipelieneParams {
    label?: string;
    nodes: Array<Node>;
    globals?: {
        [key: string]: any;
    };
}
declare class Pipeline {
    #private;
    get label(): string;
    get nodes(): Node[];
    get hasExecuted(): boolean;
    get outputs(): {
        [key: string]: object;
    };
    get globals(): object;
    private execNodes;
    constructor({ label, nodes, globals }: PipelieneParams);
    private validate;
    reset(): void;
    execute(frameData?: FrameData): void;
    destroy(): void;
}

declare class Bucket {
    size: number;
    pixelBounds: {
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
    };
    uvBounds: {
        umin: number;
        umax: number;
        vmin: number;
        vmax: number;
    };
    [key: string]: any;
    constructor(size: number, pixelBounds: {
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
    }, uvBounds: {
        umin: number;
        umax: number;
        vmin: number;
        vmax: number;
    });
    uvOffset(): number[];
    uvScale(): number[];
}
interface RenderBucketsParams {
    bucketSize: number;
    resolution: Resolution;
}
declare class RenderBuckets {
    #private;
    get buckets(): Bucket[];
    constructor(params: RenderBucketsParams);
    forEachBucket(fn: (bucket: Bucket) => void): void;
}

declare class ConfigManager implements Configuration {
    seed?: Seed;
    css: string;
    canvas: HTMLCanvasElement;
    canToggleFullscreen: boolean;
    keepCanvasOnDestroy: boolean;
    debounceResizeMs: number;
    logRenderInfo: boolean;
    fitMode: FitMode;
    width: number;
    height: number;
    aspectRatio: number;
    devicePixelRatio: number;
    canvasPadding: number;
    renderMethod: RenderMethod;
    frame: number;
    samples: number;
    framerate: number;
    userConfig: {
        [key: string]: any;
    };
    constructor(params: Configuration);
}

declare class EntityManager {
    private readonly canProcess;
    constructor(canProcess?: () => boolean);
    private destroyed;
    private entities;
    register(entity: Entity): boolean;
    delist(entity: Entity): boolean;
    private activeEntities;
    start(): void;
    resize(resolution: Resolution): void;
    update(frameData: FrameData): void;
    lateUpdate(frameData: FrameData): void;
    execute(frameData: FrameData): void;
    finish(): void;
    destroy(): void;
}

declare class Engine {
    #private;
    constructor();
    get canvas(): HTMLCanvasElement;
    get resolution(): Resolution;
    entityManager: EntityManager;
    inputsHandler: InputsHandler;
    get config(): ConfigManager;
    get seed(): Seed | undefined;
    private readonly calculateFPS;
    private clock;
    private timer;
    private frameData;
    private phase;
    private requested?;
    private frameRequest?;
    private hasCompletedFrame;
    private needsResize;
    private style?;
    private handleResize?;
    private completion?;
    private canProcess;
    init(params?: Configuration): Promise<void>;
    private initialize;
    export: () => Promise<void>;
    run(): Promise<void>;
    /** Cancel queued work. A callback already on the stack can return before teardown. */
    shutdown(): void;
    /** Finish the current frame, or export the last completed frame when waiting between frames. Await run() for the result. */
    finishAndExport(): void;
    private advance;
    private tick;
    private cancelFrame;
    private exportFrame;
    private resize;
    isFullscreen(): boolean;
    toggleFullscreen(): void;
    private update;
    private lateUpdate;
    private finalize;
}

declare class Clock {
    #private;
    constructor();
    private handleVisibilityChange;
    static now: () => number;
    get isActive(): boolean;
    get delta(): number;
    get elapsed(): number;
    setInitialElapsedTime(ms: number): void;
    start(): void;
    stop(): void;
    reset(): void;
    tick(): void;
    destroy(): void;
}

declare class Registrar {
    #private;
    protected constructor();
    get records(): any[];
    register(record: any): boolean;
    delist(record: any): boolean;
}

export { type Bind, Bucket, type Callback, Clock, type Command, type Configuration, Engine, type Entity, EntityManager, type FitMode, type FrameData, InputsHandler, Node, type NodeParams, type PRNG, type PRNG_TYPE, type PipelieneParams, Pipeline, Random, type RandomParams, Registrar, RenderBuckets, type RenderBucketsParams, type RenderMethod, type Resolution, type Seed, type Target };
