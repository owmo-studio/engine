export function generateUniqueLabel(isTaken: (label: string) => boolean): string {
    let label: string;
    do {
        const [word] = crypto.getRandomValues(new Uint32Array(1));
        label = word.toString(16).padStart(8, '0');
    } while (isTaken(label));
    return label;
}
