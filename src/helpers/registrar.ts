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
        if (!this.#records.includes(record)) return false;
        const index = this.#records.indexOf(record);
        this.#records.splice(index, 1);
        return true;
    }
}
