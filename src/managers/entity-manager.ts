import {Entity, Resolution, FrameData} from '../core/engine.interface';

export class EntityManager {
    constructor(private readonly canProcess: () => boolean = () => true) {}

    private started = false;
    private destroyed = false;

    private readonly entities = new Set<Entity>();
    private readonly pendingRemovals = new Set<Entity>();

    register(entity: Entity): boolean {
        if (this.destroyed || this.entities.has(entity)) {
            return false;
        }

        if (!Object.hasOwn(entity, 'isActive')) {
            entity.isActive = true;
        }

        this.entities.add(entity);
        return true;
    }

    remove(entity: Entity): boolean {
        if (this.destroyed || !this.entities.has(entity) || this.pendingRemovals.has(entity)) return false;
        if (this.started) this.pendingRemovals.add(entity);
        else this.destroyEntities([entity]);
        return true;
    }

    processRemovals() {
        if (this.pendingRemovals.size === 0) return;
        // Requests made by a destroy hook belong to the following tick.
        for (const entity of [...this.pendingRemovals]) {
            if (!this.canProcess()) break;
            if (this.pendingRemovals.delete(entity)) this.destroyEntities([entity]);
        }
    }

    private *activeEntities() {
        for (const entity of this.entities) {
            if (!this.canProcess()) return;
            if (entity.isActive) yield entity;
        }
    }

    start() {
        this.started = true;
        for (const entity of this.activeEntities()) {
            entity.start?.();
        }
    }

    resize(resolution: Resolution) {
        for (const entity of this.activeEntities()) {
            entity.resize?.(resolution);
        }
    }

    update(frameData: FrameData) {
        for (const entity of this.activeEntities()) {
            entity.update?.(frameData);
        }
    }

    lateUpdate(frameData: FrameData) {
        for (const entity of this.activeEntities()) {
            entity.lateUpdate?.(frameData);
        }
    }

    execute(frameData: FrameData) {
        for (const entity of this.activeEntities()) {
            entity.execute?.(frameData);
        }
    }

    finish() {
        for (const entity of this.activeEntities()) {
            entity.finish?.();
        }
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.pendingRemovals.clear();
        this.destroyEntities([...this.entities].reverse());
    }

    private destroyEntities(entities: Entity[]) {
        for (const entity of entities) this.entities.delete(entity);
        const errors: unknown[] = [];
        for (const entity of entities) {
            try {
                entity.isActive = false;
            } catch (error) {
                errors.push(error);
            }
            try {
                entity.destroy?.();
            } catch (error) {
                errors.push(error);
            }
        }
        if (errors.length === 1) throw errors[0];
        if (errors.length > 1) throw new AggregateError(errors, 'Entity destruction failed', {cause: errors[0]});
    }
}
