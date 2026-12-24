import {Random, type ShuffleBag} from '../src';

const items = Object.freeze(['a', 'b', 'c', 'd', 'e']);
const entries = Object.freeze(items.map((value, weight) => Object.freeze({value, weight})));
const colors = [
    {value: 'r', count: 7},
    {value: 'b', count: 2},
    {value: 'g', count: 1},
] as const;

function draws<T>(bag: ShuffleBag<T>, count: number) {
    return Array.from({length: count}, () => bag.draw());
}

describe('Random selection', () => {
    test('pins selection order and the following draw', () => {
        const {selection} = new Random({seed: 42});
        expect(selection.weightedPick(entries)).toBe('e');
        expect(selection.shuffle(items)).toEqual(['a', 'e', 'b', 'c', 'd']);
        expect(selection.sample(items, 3)).toEqual(['e', 'c', 'a']);
        expect(selection.weightedSample(entries, 4)).toEqual(['c', 'e', 'd', 'b']);
        expect(selection.pick(items)).toBe('d');
    });

    test('keeps arrays and object references intact, selecting positions rather than deduplicating values', () => {
        const {selection} = new Random({seed: 'same'});
        const a = Object.freeze({id: 0});
        const b = Object.freeze({id: 1});
        const values = Object.freeze([a, b, a]);
        const weighted = values.map(value => Object.freeze({value, weight: 3}));
        for (const sample of [selection.shuffle(values), selection.sample(values, 3), selection.weightedSample(weighted, 3)]) {
            expect(sample).not.toBe(values);
            expect(sample.filter(item => item === a)).toHaveLength(2);
            expect(sample.filter(item => item === b)).toHaveLength(1);
        }
        expect(selection.weightedPick([{value: b, weight: 1}])).toBe(b);
    });

    test('uses relative weights and skips zeros even on a cumulative boundary', () => {
        const random = new Random({seed: 12});
        const draw = jest.spyOn(random, 'dec');
        const weighted = [
            {value: 'skip', weight: 0},
            {value: 'red', weight: 80},
            {value: 'skip', weight: 0},
            {value: 'blue', weight: 15},
            {value: 'gold', weight: 5},
            {value: 'skip', weight: 0},
        ];
        draw.mockReturnValue(0);
        expect(random.selection.weightedPick(weighted)).toBe('red');
        draw.mockReturnValue(0.8);
        expect(random.selection.weightedPick(weighted)).toBe('blue');
        draw.mockReturnValue(0.95);
        expect(random.selection.weightedPick(weighted)).toBe('gold');
        draw.mockReturnValueOnce(0).mockReturnValueOnce(0.75);
        expect(random.selection.weightedSample(weighted, 3)).toEqual(['red', 'gold', 'blue']);
        draw.mockReturnValueOnce(0).mockReturnValueOnce(0.749);
        expect(random.selection.weightedSample(weighted, 2)).toEqual(['red', 'blue']);
    });

    test('recomputes the total after removal even with extreme finite weights', () => {
        const random = new Random({seed: 100});
        jest.spyOn(random, 'dec').mockReturnValue(0.25);
        const weighted = [
            {value: 'heavy', weight: Number.MAX_VALUE},
            {value: 'large', weight: Number.MAX_VALUE},
            {value: 'light', weight: Number.MIN_VALUE},
        ];
        expect(random.selection.weightedSample(weighted, 3)).toEqual(['heavy', 'large', 'light']);
    });

    test('repeated calls start with the full input and each method advances only its allotted draws', () => {
        const random = new Random({seed: 1});
        const draw = jest.spyOn(random, 'dec').mockReturnValue(0);
        const selection = random.selection;
        expect(selection.shuffle([])).toEqual([]);
        expect(selection.shuffle(['a'])).toEqual(['a']);
        expect(selection.sample([], 0)).toEqual([]);
        expect(selection.sample(['a'], 1)).toEqual(['a']);
        expect(selection.weightedSample([], 0)).toEqual([]);
        expect(selection.weightedSample([{value: 'a', weight: 0}], 0)).toEqual([]);
        expect(draw).not.toHaveBeenCalled();
        expect(selection.sample(items, 1)).toEqual(['a']);
        expect(selection.sample(items, 2)).toEqual(['a', 'b']);
        expect(draw).toHaveBeenCalledTimes(3);
        selection.shuffle(items);
        selection.sample(items, items.length);
        expect(draw).toHaveBeenCalledTimes(11);
        expect(selection.weightedPick(entries)).toBe('b');
        expect(selection.weightedPick(entries)).toBe('b');
        expect(selection.weightedSample(entries, 1)).toEqual(['b']);
        expect(draw).toHaveBeenCalledTimes(14);
    });

    test('validates the whole request before advancing the stream', () => {
        const random = new Random({seed: 72});
        const {selection} = random;
        expect(() => selection.pick([])).toThrow();
        expect(() => selection.weightedPick([])).toThrow();
        expect(() => selection.weightedPick([{value: 'zero', weight: 0}])).toThrow();
        expect(() => selection.weightedSample(entries, 5)).toThrow();
        for (const count of [NaN, Infinity, -1, 0.5, 6]) {
            expect(() => selection.sample(items, count)).toThrow();
            expect(() => selection.weightedSample(entries, count)).toThrow();
        }
        for (const weight of [NaN, Infinity, -Infinity, -0.01]) {
            const bad = [...entries, {value: 'bad', weight}];
            expect(() => selection.weightedPick(bad)).toThrow();
            expect(() => selection.weightedSample(bad, 2)).toThrow();
        }
        expect(random.uniform()).toBe(new Random({seed: 72}).uniform());
    });
});

describe('Shuffle bags', () => {
    test('pins independent sequences across refills and interleaved draws', () => {
        const root = new Random({seed: 42});
        const shapes = root.fork('shape').selection.bag(['a', 'b', 'c']);
        const palette = root.fork('colors').selection.weightedBag(colors);
        let shapeSequence = '',
            colorSequence = '';
        for (let i = 0; i < 30; i++) {
            if (i < 12) shapeSequence += shapes.draw();
            root.distribution.normal(1, 1);
            colorSequence += palette.draw();
        }
        expect(shapeSequence).toBe('cbabaccbabca');
        expect(colorSequence).toBe('rgbrrrrbrrrbrrgbrrrrrrrrrgrbbr');
    });

    test('every complete cycle has exact counts, even with a partial read in the middle', () => {
        const {selection} = new Random({seed: 'palette'});
        const ordinary = selection.bag(['x', 'x', 'y']);
        const weighted = selection.weightedBag([...colors, {value: 'never', count: 0}]);
        for (let i = 0; i < 100; i++) {
            expect(draws(ordinary, 3).sort()).toEqual(['x', 'x', 'y']);
            const first = draws(weighted, 4);
            const rest = draws(weighted, 6);
            expect([...first, ...rest].sort().join('')).toBe('bbgrrrrrrr');
        }
    });

    test('captures original entries and counts, not later edits, without cloning the values', () => {
        const {selection} = new Random({seed: 1});
        const a = {id: 1},
            b = {id: 2};
        const source = [a, b];
        const weighted = [
            {value: a, count: 2},
            {value: b, count: 1},
        ];
        const bag = selection.bag(source);
        const pair = selection.weightedBag(weighted);
        source.length = 0;
        weighted[0].value = b;
        weighted[1].count = 0;
        for (let cycle = 0; cycle < 3; cycle++) {
            expect(draws(bag, 2).filter(v => v === a)).toHaveLength(1);
            expect(draws(pair, 3).filter(v => v === a)).toHaveLength(2);
        }
    });

    test('bag creation is lazy and refill boundaries are not repeat suppression', () => {
        const random = new Random({seed: 'shapes'});
        const draw = jest.spyOn(random, 'dec').mockReturnValueOnce(0).mockReturnValueOnce(0.9).mockReturnValue(0);
        const first = random.selection.bag(['a', 'b']);
        const second = random.selection.bag(['a', 'b']);
        const weighted = random.selection.weightedBag(colors);
        expect(draw).not.toHaveBeenCalled();
        expect(first.draw()).toBe('b');
        expect(second.draw()).toBe('a');
        expect(first.draw()).toBe('a');
        expect(second.draw()).toBe('b');
        expect(draw).toHaveBeenCalledTimes(2);
        expect(second.draw()).toBe('b');
        expect(draw).toHaveBeenCalledTimes(3);
        draws(weighted, 11);
        expect(draw).toHaveBeenCalledTimes(14);
    });

    test('supports singleton bags and large counts without expanding them', () => {
        const {selection} = new Random({seed: 3});
        expect(draws(selection.bag(['only']), 4)).toEqual(Array(4).fill('only'));
        expect(draws(selection.weightedBag([{value: 'only', count: 1}]), 4)).toEqual(Array(4).fill('only'));
        expect(selection.weightedBag([{value: 'many', count: Number.MAX_SAFE_INTEGER}]).draw()).toBe('many');
    });

    test('rejects invalid bags without consuming any draws', () => {
        const random = new Random({seed: 1});
        const {selection} = random;
        expect(() => selection.bag([])).toThrow();
        expect(() => selection.weightedBag([])).toThrow();
        for (const count of [-1, 0, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
            expect(() => selection.weightedBag([{value: 1, count}])).toThrow();
        }
        expect(() =>
            selection.weightedBag([
                {value: 1, count: Number.MAX_SAFE_INTEGER},
                {value: 2, count: 1},
            ]),
        ).toThrow();
        expect(random.uniform()).toBe(new Random({seed: 1}).uniform());
    });
});
