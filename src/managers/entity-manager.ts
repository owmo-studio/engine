import {Entity, Resolution, FrameData} from '../core/engine.interface';

export class EntityManager {
    constructor(private readonly canProcess: () => boolean = () => true) {}

    private destroyed = false;

    private entities: Array<Entity> = [];

    register(entity: Entity): boolean {
        if (this.destroyed || this.entities.includes(entity)) {
            return false;
        }

        if (!Object.hasOwn(entity, 'isActive')) {
            entity.isActive = true;
        }

        this.entities.push(entity);
        return true;
    }

    delist(entity: Entity): boolean {
        if (this.entities.includes(entity)) {
            const index = this.entities.indexOf(entity);
            this.entities.splice(index, 1);
            return true;
        }
        return false;
    }

    private *activeEntities() {
        for (const entity of this.entities) {
            if (!this.canProcess()) return;
            if (entity.isActive) yield entity;
        }
    }

    start() {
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
        this.destroyed = true;
        const entities = this.entities.splice(0).reverse();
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
