// Keep page-level CSS in its original cascade position while its rendered canvas is on display.
const styles = new Map<HTMLCanvasElement, HTMLStyleElement>();
let observer: MutationObserver | undefined;

export function releaseCanvasStyle(canvas: HTMLCanvasElement) {
    const style = styles.get(canvas);
    if (!style) return;
    style.remove();
    styles.delete(canvas);
    if (styles.size === 0) {
        observer?.disconnect();
        observer = undefined;
    }
}

export function retainCanvasStyle(canvas: HTMLCanvasElement, style: HTMLStyleElement) {
    if (!document.contains(canvas)) {
        style.remove();
        return;
    }
    styles.set(canvas, style);
    if (observer) return;
    observer = new MutationObserver(records => {
        if (!records.some(record => record.removedNodes.length > 0)) return;
        for (const canvas of styles.keys()) {
            if (!document.contains(canvas)) releaseCanvasStyle(canvas);
        }
    });
    observer.observe(document, {childList: true, subtree: true});
}
