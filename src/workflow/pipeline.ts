import {Node} from './node';
import {pipelineRegistrar} from './pipeline-registrar';
import {FrameData} from '../core/engine.interface';
import type {PipelineParams} from './workflow.types';

export type {PipelineParams};

export class Pipeline {
    #label: string;
    get label() {
        return this.#label;
    }

    #nodes: ReadonlyArray<Node>;
    get nodes() {
        return this.#nodes;
    }

    #hasExecuted: boolean = false;
    get hasExecuted() {
        return this.#hasExecuted;
    }

    #outputs: {[key: string]: object} = {};
    get outputs() {
        return this.#outputs;
    }

    #globals: object;
    get globals() {
        return this.#globals;
    }

    private rootNodes: Array<Node> = [];

    constructor({label, nodes = [], globals}: PipelineParams) {
        this.#globals = globals ?? {};
        this.#nodes = Object.freeze([...nodes]);
        this.validate();

        this.#label = label ?? pipelineRegistrar.generateLabel();
        pipelineRegistrar.register(this);
    }

    private validate() {
        // Zero nodes
        if (this.#nodes.length === 0) throw Error('At least one Node required');

        const pipelineNodes = new Set(this.#nodes);
        for (const node of pipelineNodes) {
            if (node.isDestroyed) throw Error(`Cannot add destroyed node ${node.label} to a pipeline`);
            if (pipelineRegistrar.ownsNode(node)) throw Error('Nodes can only belong to a single Pipeline');
        }

        if (pipelineNodes.size !== this.#nodes.length) throw Error('No duplicate Nodes allowed');

        // No orphans (children != parents) or links outside the pipeline's nodes
        for (const node of this.#nodes) {
            for (const parent of node.parents) {
                if (!parent.children.includes(node)) throw Error(`Nodes ${node.label} and ${parent.label} have a broken Parent/Child connection`);
                if (!pipelineNodes.has(parent)) throw Error(`Node ${parent.label} was not provided to the Pipeline to execute`);
            }

            for (const child of node.children) {
                if (!child.parents.includes(node)) throw Error(`Nodes ${node.label} and ${child.label} have a broken Child/Parent connection`);
                if (!pipelineNodes.has(child)) throw Error(`Node ${child.label} was not provided to the Pipeline to execute`);
            }
        }

        for (const node of this.#nodes) {
            if (node.parents.length === 0) this.rootNodes.push(node);
        }
        if (this.rootNodes.length === 0) throw Error('A pipeline requires at least one root node');

        this.checkForCycles();
    }

    private checkForCycles() {
        const visiting = new Set<Node>();
        const visited = new Set<Node>();
        const visit = (node: Node): void => {
            if (visited.has(node)) return;
            if (visiting.has(node)) throw Error('Loop detected in Nodes');

            visiting.add(node);
            for (const child of node.children) visit(child);
            visiting.delete(node);
            visited.add(node);
        };
        for (const node of this.#nodes) visit(node);
    }

    reset() {
        if (this.#nodes.length === 0) return;

        for (const node of this.#nodes) {
            node.reset();
        }
        this.#hasExecuted = false;
        this.#outputs = {};
    }

    execute(frameData?: FrameData) {
        if (this.#hasExecuted) return;

        for (const node of this.rootNodes) {
            node.execute({...this.#globals, ...frameData});
        }

        for (const node of this.#nodes) {
            this.#outputs[node.label] = node.output;
        }

        this.#hasExecuted = this.#nodes.length > 0;
    }

    destroy() {
        if (this.#nodes.length === 0) return;

        this.#outputs = {};
        pipelineRegistrar.delist(this);
        for (const node of this.#nodes) {
            node.destroy();
        }
        this.#nodes = Object.freeze([]);
        this.rootNodes.length = 0;
        this.#hasExecuted = false;
    }
}
