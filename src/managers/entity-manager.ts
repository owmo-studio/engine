import type {Entity, FixedStep, FrameData, Resolution} from '../core/engine.interface';

export class EntityManager {
    constructor(private readonly canProcess: () => boolean = () => true) {}

    private hasStarted = false;
    private isDestroyed = false;

    private readonly entities = new Set<Entity>();
    private readonly destroyQueue = new Set<Entity>();

    register(entity: Entity): boolean {
        if (this.isDestroyed || this.entities.has(entity)) {
            return false;
        }

        if (!Object.hasOwn(entity, 'isActive')) {
            entity.isActive = true;
        }

        this.entities.add(entity);
        return true;
    }

    queueDestroy(entity: Entity): boolean {
        if (this.isDestroyed || !this.entities.has(entity) || this.destroyQueue.has(entity)) return false;
        if (this.hasStarted) this.destroyQueue.add(entity);
        else this.destroyEntities([entity]);
        return true;
    }

    destroyQueuedEntities() {
        if (this.destroyQueue.size === 0) return;

        const entitiesToDestroyThisTick = [...this.destroyQueue];
        for (const entity of entitiesToDestroyThisTick) {
            if (!this.canProcess()) break;
            if (this.destroyQueue.delete(entity)) this.destroyEntities([entity]);
        }
    }

    private *activeEntities() {
        for (const entity of this.entities) {
            if (!this.canProcess()) return;
            if (entity.isActive) yield entity;
        }
    }

    start() {
        this.hasStarted = true;
        for (const entity of this.activeEntities()) {
            entity.start?.();
        }
    }

    resize(resolution: Resolution) {
        for (const entity of this.activeEntities()) {
            entity.resize?.(resolution);
        }
    }

    hasFixedUpdate() {
        for (const entity of this.activeEntities()) {
            if (entity.fixedUpdate) return true;
        }
        return false;
    }

    fixedUpdate(step: FixedStep) {
        for (const entity of this.activeEntities()) {
            entity.fixedUpdate?.(step);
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
        if (this.isDestroyed) return;
        this.isDestroyed = true;
        this.destroyQueue.clear();
        this.destroyEntities([...this.entities].reverse());
    }

    private destroyEntities(entitiesToDestroy: Entity[]) {
        for (const entity of entitiesToDestroy) this.entities.delete(entity);
        const errors: unknown[] = [];
        for (const entity of entitiesToDestroy) {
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
