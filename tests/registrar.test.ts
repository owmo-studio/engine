import {Registrar} from '../src/helpers/registrar';

class NumberRegistrar extends Registrar<number> {
    constructor() {
        super();
    }
}

test('delist removes NaN without disturbing neighboring records', () => {
    const registrar = new NumberRegistrar();
    registrar.register(1);
    registrar.register(NaN);
    registrar.register(5);

    expect(registrar.register(NaN)).toBe(false);
    expect(registrar.delist(NaN)).toBe(true);
    expect(registrar.records).toEqual([1, 5]);
    expect(registrar.delist(NaN)).toBe(false);
    expect(registrar.register(NaN)).toBe(true);
});

test('register and delist both treat signed zeros as the same record', () => {
    const registrar = new NumberRegistrar();
    registrar.register(-0);
    expect(registrar.register(0)).toBe(false);
    expect(registrar.delist(0)).toBe(true);
    expect(registrar.records).toEqual([]);
});
