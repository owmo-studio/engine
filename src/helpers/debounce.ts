export function debounce<T extends (...args: any[]) => void>(callback: T, delayMs: number): T & {cancel: () => void} {
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    const debounced = function (this: any, ...args: Parameters<T>) {
        if (timeoutHandle !== null) clearTimeout(timeoutHandle);

        timeoutHandle = setTimeout(() => {
            timeoutHandle = null;
            callback.apply(this, args);
        }, delayMs);
    } as T;

    return Object.assign(debounced, {
        cancel() {
            if (timeoutHandle !== null) clearTimeout(timeoutHandle);
            timeoutHandle = null;
        },
    });
}
