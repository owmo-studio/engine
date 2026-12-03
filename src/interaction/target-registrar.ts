import {Registrar} from '../helpers/registrar';
import type {Target} from './inputs-handler';

class TargetRegistrar extends Registrar<Target> {
    constructor() {
        super();
    }
}

export const targetRegistrar = new TargetRegistrar();
