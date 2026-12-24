# Seeded randomness

After initialization, use the resolved seed, including any URL override:

```js
import {Random} from '@owmo/engine';

const random = new Random({seed: engine.state.seed});
const layout = random.int(0, 2);
const hue = random.num(0, 360);
```

A seed is a string or a finite JavaScript number. Keep the exact value and type: `42`, `'42'` and `'0042'` are different inputs. Keep any `0x` prefix. Use strings for large identifiers that would be rounded as numbers. To replay a generated seed later, record `engine.state.seed` or call `Random.generateHashSeed()` and store its result before constructing the generator. A fresh `new Random({})` generates a new seed.

## Moving from 1.0.0 to 1.1.0

**The same seed produces a different sequence in 1.1.0.** This applies to long hash strings as well as numbers. The constructor and draw methods are unchanged. The old generator discarded the low bit and related the other state words by rotation. This made even/odd seed pairs identical and biased early draws for nearby seeds.

- **Existing work:** pin the exact package and [archive the project](releases.md#archiving-a-project) before upgrading. To use newer engine features while preserving an existing edition, keep that edition's original generator in the artwork, including string conversion, seed splitting and draw order. Engine has no compatibility switch.
- **New work:** use the default `Random`. Record the engine version, original seed, any derived seeds and overrides, and representative draws or parameters with the project. Different seeds can still make the same individual choice.

## Replaying the sequence outside Engine

1. Prefix a string with `s:` or a number's JavaScript string representation with `n:` (zero and negative zero are equivalent). Encode the resulting UTF-16 code units in little-endian order, without a byte-order mark.
2. Hash the entire input four times with [MurmurHash3 x86_32](https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp), using initial values 0, 1, 2 and 3 in that order.
3. Use the four unsigned words as the state of [xoshiro128\*\* 1.1](https://prng.di.unimi.it/xoshiro128starstar.c). No draws are discarded. For `dec()`, divide the next unsigned word by 2³²; for `inc()`, divide by 2³² − 1.

For numeric seed `42` the first three words are `2878377704`, `3274284803` and `2923700852`. This generator is for artwork and simulation, not security.
