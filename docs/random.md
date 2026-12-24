# Seeded randomness

After initialization, use the resolved seed, including any URL override:

```js
import {Random} from '@owmo/engine';

const random = new Random({seed: engine.state.seed});
const layout = random.integer(0, 2);
const hue = random.uniform(360);
```

A seed is a string or a finite JavaScript number. Keep the exact value and type: `42`, `'42'` and `'0042'` are different inputs. Keep any `0x` prefix. Use strings for large identifiers that would be rounded as numbers. To reuse a generated seed later, record `engine.state.seed` or call `Random.generateHashSeed()` and store its result before constructing the generator. A fresh `new Random({})` generates a new seed.

With the same seed, code, Engine version and inputs, each stream produces the same results in the same call order. Keep the seed with the artwork, not its position in an edition. The order in which you render different seeds does not matter. Generating a new seed with `Random.generateSeed()` or `Random.generateHashSeed()` is deliberately not a seeded operation.

## Independent streams

Give decisions that should not affect each other their own named streams:

```js
const composition = random.fork('composition');
const style = random.fork('style');
const palette = style.fork('palette');

const count = composition.integer(20, 80);
const color = palette.pick(['ochre', 'indigo', 'cream']);
const width = style.uniform(1, 4);
```

Forking never consumes a draw. Changing the number of composition draws leaves style and palette untouched. Every call to `random.fork('style')` **starts over** at the same point. Keep the returned instance to continue the sequence. Names are exact, case-sensitive strings. `fork('style/palette')` and `fork('style').fork('palette')` are different paths.

Each fork uses the entire original seed, even if Engine generated it. This does not reproduce an older artwork's manual hash splitting. Keep its original splitting logic to preserve that artwork.

## Basic draws

| Call                           | Result                                                           |
| ------------------------------ | ---------------------------------------------------------------- |
| `random.uniform()`             | A number from 0 inclusive to 1 exclusive                         |
| `random.uniform(max)`          | A number from 0 up to `max`                                      |
| `random.uniform(min, max)`     | A number from `min` up to `max`                                  |
| `random.integer(min, max)`     | An integer with both bounds included; pass ordered safe integers |
| `random.chance(p)`             | True with probability `p` from 0 to 1; defaults to 0.5           |
| `random.jitter(value, amount)` | The value plus a uniform offset from `-amount` up to `amount`    |
| `random.pick(items)`           | One entry from a nonempty array                                  |

By default, `uniform` excludes the upper endpoint. Use `uniform({inclusive: true})`, `uniform(max, {inclusive: true})` or `uniform(min, max, {inclusive: true})` to allow it. As with other floating-point calculations, scaling to a very narrow interval can round to an endpoint.

Each call consumes one generator word, even for `chance(0)`, `chance(1)` or a single available choice. `random.distribution.uniform` and `random.selection.pick` are the same operations as the top-level methods. The categories use the parent stream; only `fork()` creates another stream.

`integer(min, max)` and the older `int(min, max)` use one 32-bit draw. If the range contains more than 2³² integers, some values are unreachable even when both bounds are safe integers. For example, `random.integer(0, 2 ** 33 - 1)` always returns an even number. This limits the range of outcomes, not their repeatability.

## Distributions

| Call                                                  | Use it for                                                                                                  | Words per call |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------: |
| `random.distribution.triangular(min, max, peak)`      | A bounded choice with a preferred value. The peak can be either endpoint.                                   |              1 |
| `random.distribution.normal(mean, standardDeviation)` | A cluster around a mean, allowing outliers on either side.                                                  |              2 |
| `random.distribution.power(min, max, exponent)`       | A bounded choice biased towards the minimum above exponent 1, or the maximum below 1. At 1 this is uniform. |              1 |
| `random.distribution.exponential(mean)`               | Nonnegative intervals with occasional long gaps. The argument is a mean, not a rate.                        |              1 |

Use finite arguments, increasing bounds with finite span, and a peak inside the bounds. Standard deviation, exponent and exponential mean must be positive. Normal and exponential results are not clamped to the canvas.

## Selection

```js
const {selection} = random.fork('materials');
const colors = ['earth', 'ocean', 'gold'];
const weighted = [
    {value: 'earth', weight: 80},
    {value: 'ocean', weight: 15},
    {value: 'gold', weight: 5},
];

const order = selection.shuffle(colors);
const pair = selection.sample(colors, 2);
const background = selection.weightedPick(weighted);
const accents = selection.weightedSample(weighted, 2);
```

`shuffle` returns a shuffled copy. Both sample methods return an array in draw order without replacement. They exclude previously drawn **positions**, not equal values. The original arrays, entries and weights are never modified. Objects are returned by reference.

Weights are relative, finite and nonnegative. Zero-weight entries are never selected. Each weighted pick starts with the full input. Within a weighted sample, if earth is selected first, ocean and gold have relative weights 15:5 for the next draw. Pass an integer sample count between zero and the number of eligible entries. Zero returns an empty array; a request for more entries than are available throws before drawing.

## Shuffle bags

Keep a bag when you need one value at a time with exact counts per cycle:

```js
const shapeBag = random.fork('shape').selection.bag(['circle', 'square', 'line']);
const colorBag = random.fork('colors').selection.weightedBag([
    {value: 'red', count: 7},
    {value: 'blue', count: 2},
    {value: 'gold', count: 1},
]);

const marks = Array.from({length: 100}, () => ({shape: shapeBag.draw(), color: colorBag.draw()}));
```

This gives exactly 70 red, 20 blue and 10 gold marks **within this artwork**. Each ordinary bag cycle visits every input position once. A weighted bag uses nonnegative integer counts with a positive safe integer total. Both capture their contents at creation without drawing. Once a cycle is exhausted, the next draw begins another cycle using the continuing stream. Repeats across a boundary are possible. A partial cycle does not guarantee any particular counts.

Each bag has its own draw position. Bags created on the same stream share that stream's draws; use separate forks as above to isolate them.

## Existing artworks

The following names remain supported without warnings in 1.x. Deprecation, not removal, is planned for 2.0. All substitutions preserve draw order. For integer bounds near the limits of JavaScript precision, `integer()` caps rounding at the upper bound, while `int()` retains the original result even if it rounded past that bound.

| Existing             | Preferred                    |
| -------------------- | ---------------------------- |
| `dec()`              | `uniform()`                  |
| `inc()`              | `uniform({inclusive: true})` |
| `num(a, b)`          | `uniform(a, b)`              |
| `adj(value, amount)` | `jitter(value, amount)`      |
| `int(min, max)`      | `integer(min, max)`          |
| `bool(p)`            | `chance(p)`                  |

## Moving from 1.0.0 to 1.1.0

**The same seed produces a different sequence in 1.1.0.** This applies to long hash strings as well as numbers. The constructor and draw methods are unchanged. The old generator discarded the low bit and related the other state words by rotation. This made even/odd seed pairs identical and biased early draws for nearby seeds.

- **Existing work:** pin the exact package and [archive the project](releases.md#archiving-a-project) before upgrading. To use newer engine features while preserving an existing edition, keep that edition's original generator in the artwork, including string conversion, seed splitting and draw order. Engine has no compatibility switch.
- **New work:** use the default `Random`. Record the engine version, original seed, any derived seeds and overrides, and representative draws or parameters with the project. Different seeds can still make the same individual choice.

## Reproducing the sequence outside Engine

1. For a root, prefix a string with `s:` or a number's JavaScript string representation with `n:` (zero and negative zero are equivalent). For a fork, instead use `'f1:' + JSON.stringify([seed, ...path])` with the original typed seed and the names in order. For example, the input for the nested palette above with seed 42 is `f1:[42,"style","palette"]`, with no additional `s:` prefix. Encode the resulting UTF-16 code units in little-endian order, without a byte-order mark.
2. Hash the entire input four times with [MurmurHash3 x86_32](https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp), using initial values 0, 1, 2 and 3 in that order.
3. Use the four unsigned words as the state of [xoshiro128\*\* 1.1](https://prng.di.unimi.it/xoshiro128starstar.c). No draws are discarded. For `dec()`, divide the next unsigned word by 2³²; for `inc()`, divide by 2³² − 1.

For numeric seed `42` the first three root words are `2878377704`, `3274284803` and `2923700852`. For `fork('style').fork('palette')` they are `4164607608`, `3440477908` and `3251080667`. This generator is for artwork and simulation, not security.

### Draw order

Here `u` and `v` are successive exclusive unit draws. Use the same operation order as the installed package for exact floating-point results.

- Triangular uses the inverse cumulative distribution with a normalized peak. Power scales `u` raised to the exponent to the target range. Exponential uses `-mean * log(1 - u)`. Normal uses the cosine half of Box–Muller with radius `sqrt(-2 * log(1 - u))` and angle `2πv`; it does not cache a spare value. For bitwise reproduction, use the fixed series in [distribution.ts](../src/stochastic/distribution.ts), not platform-specific logarithm, cosine or fractional power functions.
- Shuffle uses descending Fisher–Yates, swapping index `i` with `floor(u * (i + 1))` down to index 1. An ordinary bag shuffles the original entries at the first draw of each cycle and reads the copy from the front. Both use `n - 1` words for `n` nonempty entries.
- A uniform sample swaps each index `i` from the front with `i + floor(u * (n - i))` and returns the requested prefix. It stops before the last forced position. An empty sample or empty shuffle uses no words.
- Weighted draws consume one word per result. Select the first cumulative fraction strictly greater than `u`, in input order. A weighted sample sets the selected weight to zero and recomputes the total. A weighted bag decrements the chosen count by one, restoring the original counts when the next cycle starts. It does not allocate a copy per occurrence.
