import type {Callback} from '../core/engine.interface';
import {nodeRegistrar} from './node-registrar';
import {pipelineRegistrar} from './pipeline-registrar';
import type {NodeParams} from './workflow.types';

export type {NodeParams};

export class Node {
    readonly #label: string;
    get label() {
        return this.#label;
    }

    private callback: Callback;
    #isDestroyed = false;
    get isDestroyed() {
        return this.#isDestroyed;
    }

    #parents: Array<Node> = [];
    get parents() {
        return Object.freeze([...this.#parents]);
    }

    #children: Array<Node> = [];
    get children() {
        return Object.freeze([...this.#children]);
    }

    #hasExecuted: boolean = false;
    get hasExecuted() {
        return this.#hasExecuted;
    }

    #output: object = {};
    get output() {
        return this.#output;
    }

    constructor({label, callback, parents = [], children = []}: NodeParams) {
        if (new Set(parents).size !== parents.length) {
            throw new Error('A node cannot list the same parent twice');
        }
        if (new Set(children).size !== children.length) {
            throw new Error('A node cannot list the same child twice');
        }

        for (const parent of parents) this.checkCanLink(parent);
        for (const child of children) this.checkCanLink(child);

        this.#label = nodeRegistrar.registerLabel(label);

        for (const parent of parents) this.linkParent(parent);
        for (const child of children) this.linkChild(child);
        this.callback = callback;
    }

    isChildOf(node: Node) {
        return node.#children.includes(this);
    }

    isParentOf(node: Node) {
        return node.#parents.includes(this);
    }

    private checkLinkChange(node: Node) {
        if (node === this) throw Error('Nodes cannot be linked to themselves');
        if (pipelineRegistrar.ownsNode(this) || pipelineRegistrar.ownsNode(node)) throw Error('Cannot change links on a node owned by a pipeline');
    }

    private checkCanLink(node: Node) {
        if (this.#isDestroyed || node.#isDestroyed) throw Error('Cannot link a destroyed node');
        this.checkLinkChange(node);
    }

    private hasParentLink(parent: Node) {
        return this.isChildOf(parent) && parent.isParentOf(this);
    }

    linkParent(parent: Node) {
        this.checkCanLink(parent);
        if (this.hasParentLink(parent)) throw Error(`Linking Parent node ${parent.label} has failed`);

        this.#parents.push(parent);
        parent.#children.push(this);
    }

    unlinkParent(parent: Node) {
        this.checkLinkChange(parent);
        if (!this.hasParentLink(parent)) throw Error(`Unlinking Parent node ${parent.label} has failed`);

        this.#parents.splice(this.#parents.indexOf(parent), 1);
        parent.#children.splice(parent.#children.indexOf(this), 1);
    }

    private hasChildLink(child: Node) {
        return this.isParentOf(child) && child.isChildOf(this);
    }

    linkChild(child: Node) {
        this.checkCanLink(child);
        if (this.hasChildLink(child)) throw Error(`Linking Child node ${child.label} has failed`);

        this.#children.push(child);
        child.#parents.push(this);
    }

    unlinkChild(child: Node) {
        this.checkLinkChange(child);
        if (!this.hasChildLink(child)) throw Error(`Unlinking Child node ${child.label} has failed`);

        this.#children.splice(this.#children.indexOf(child), 1);
        child.#parents.splice(child.#parents.indexOf(this), 1);
    }

    reset(): void {
        this.#hasExecuted = false;
        this.#output = {};
    }

    execute(globals: object): void {
        if (this.hasExecuted || this.#parents.some(parent => !parent.hasExecuted)) return;

        const inputs = Object.create(null);
        for (const parent of this.#parents) {
            Object.assign(inputs, parent.output);
        }

        this.#output = this.callback({...globals, ...inputs}) ?? {};

        this.#hasExecuted = true;

        for (const child of this.#children) {
            child.execute({...globals});
        }
    }

    destroy() {
        if (pipelineRegistrar.ownsNode(this)) throw Error('Cannot destroy a node owned by a pipeline; destroy the pipeline instead');
        if (this.#isDestroyed) return;
        this.#isDestroyed = true;
        nodeRegistrar.delist(this.#label);
        for (const parent of [...this.#parents]) this.unlinkParent(parent);
        for (const child of [...this.#children]) this.unlinkChild(child);
        this.callback = () => {
            return {};
        };
        this.#hasExecuted = false;
        this.#output = {};
    }
}
