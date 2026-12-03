import {Registrar} from '../helpers/registrar';
import {generateUniqueLabel} from '../helpers/label';

class NodeRegistrar extends Registrar<string> {
    constructor() {
        super();
    }

    registerLabel(label?: string): string {
        const name = label ?? generateUniqueLabel(candidate => this.records.includes(candidate));
        if (!this.register(name)) throw new Error(`Node ${name} has already been created (must have unique label)`);
        return name;
    }
}

export const nodeRegistrar = new NodeRegistrar();
