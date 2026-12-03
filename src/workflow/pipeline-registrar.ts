import {Registrar} from '../helpers/registrar';
import {generateUniqueLabel} from '../helpers/label';
import type {Node} from './node';
import type {Pipeline} from './pipeline';

class PipelineRegistrar extends Registrar<Pipeline> {
    readonly #ownedNodes = new WeakSet<Node>();

    constructor() {
        super();
    }

    generateLabel(): string {
        return generateUniqueLabel(candidate => this.records.some(pipeline => pipeline.label === candidate));
    }

    ownsNode(node: Node) {
        return this.#ownedNodes.has(node);
    }

    register(pipeline: Pipeline) {
        if (!super.register(pipeline)) return false;
        for (const node of pipeline.nodes) this.#ownedNodes.add(node);
        return true;
    }

    delist(pipeline: Pipeline) {
        if (!super.delist(pipeline)) return false;
        for (const node of pipeline.nodes) this.#ownedNodes.delete(node);
        return true;
    }
}

export const pipelineRegistrar = new PipelineRegistrar();
