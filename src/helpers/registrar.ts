export class Registrar<T = any> {
    protected constructor() {}

    #records: Array<T> = [];
    get records() {
        return this.#records;
    }

    register(record: T): boolean {
        if (this.#records.includes(record)) return false;
        this.#records.push(record);
        return true;
    }

    delist(record: T): boolean {
        const index = Number.isNaN(record) ? this.#records.findIndex(Number.isNaN) : this.#records.indexOf(record);
        if (index === -1) return false;
        this.#records.splice(index, 1);
        return true;
    }
}
