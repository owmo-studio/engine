interface FullscreenDocument extends Document {
    mozFullScreenElement?: Element | null;
    webkitFullscreenElement?: Element | null;
    msFullscreenElement?: Element | null;
    msExitFullscreen?: () => void;
    mozCancelFullScreen?: () => void;
    webkitExitFullscreen?: () => void;
}

interface FullscreenElement extends HTMLElement {
    msRequestFullscreen?: () => void;
    mozRequestFullScreen?: () => void;
    webkitRequestFullscreen?: () => void;
}

export function readFullscreenState() {
    if (typeof document === 'undefined') return false;
    const doc = document as FullscreenDocument;
    return Boolean(doc.fullscreenElement || doc.mozFullScreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
}

export function toggleDocumentFullscreen() {
    const doc = document as FullscreenDocument;
    if (readFullscreenState()) {
        const exit = doc.exitFullscreen ?? doc.msExitFullscreen ?? doc.mozCancelFullScreen ?? doc.webkitExitFullscreen;
        exit?.call(doc);
    } else {
        const root = doc.documentElement as FullscreenElement;
        const request = root.requestFullscreen ?? root.msRequestFullscreen ?? root.mozRequestFullScreen ?? root.webkitRequestFullscreen;
        request?.call(root);
    }
}

const retainedStylesheets = new Map<HTMLCanvasElement, HTMLStyleElement>();
let canvasRemovalObserver: MutationObserver | undefined;

export function releaseRenderStylesheet(canvas: HTMLCanvasElement) {
    const stylesheet = retainedStylesheets.get(canvas);
    if (!stylesheet) return;
    stylesheet.remove();
    retainedStylesheets.delete(canvas);
    if (retainedStylesheets.size === 0) {
        canvasRemovalObserver?.disconnect();
        canvasRemovalObserver = undefined;
    }
}

export function retainRenderStylesheet(canvas: HTMLCanvasElement, stylesheet: HTMLStyleElement) {
    if (!document.contains(canvas)) {
        stylesheet.remove();
        return;
    }
    retainedStylesheets.set(canvas, stylesheet);
    if (canvasRemovalObserver) return;
    canvasRemovalObserver = new MutationObserver(records => {
        if (!records.some(record => record.removedNodes.length > 0)) return;
        for (const canvas of retainedStylesheets.keys()) {
            if (!document.contains(canvas)) releaseRenderStylesheet(canvas);
        }
    });
    canvasRemovalObserver.observe(document, {childList: true, subtree: true});
}
