# Engine release planning

## 1.1.0 adoption checks

- The release includes [seeded randomness](docs/random.md) and [fixed simulation steps](docs/interactive-rendering.md#fixed-simulation-steps). For offline simulation, check that additional samples do not advance the simulation beyond the selected frame.
- For existing editions, verify the archived seed against the project's frozen generator, including any independent composition, style and jitter streams.
- For projects adopting the new sequence, verify seeded parameters and refresh pixel references on the target renderer. After publication, replace local Engine links with the exact registry version, refresh lockfiles and verify clean builds.
- Do not change the 1.0.0 artifacts. The [migration notes](docs/random.md) apply to string hashes as well as numbers.

## 1.0 release planning

### Verify the final 1.0.0 package

Repeat the isolated 256 × 256 Entropy render on `0-ALPHA` with seed `0x6c0827efe6858a70bd1fcdbafc489156ebf3f1129de0e66d40373821387047c9`. Check the final pixels against the baseline using the versioned tarball.

### Downstream follow-up after v1

- **Entropy**. Update `splitHash` to remove a leading `0x` only when present before splitting the composition and style seeds, including the `A` and `B` URL overrides. Pass the original seed verbatim to the jitter generator. Apply the change to the variants that share this code, including `0-ALPHA` and the portrait branches. Replay the archived prefixed seed against its baseline and check that a new 64-digit seed splits into two 32-digit halves.
- **Orthomaps and Path Marcher**. Initialize the engine with `samples: Infinity` and pass the application’s finite samples-per-pixel target directly to the renderer. Remove `logRenderInfo` and the adapter's config writes and restores. Keep tile progress in Path Marcher's `onProgress`, select `consoleReporter.onExportComplete` for total duration, and call `finishAndExport()` when the final GPU fence signals. Check one tiled render through export when upgrading.
- **Entropy Portraits** (`genart-entropy`, including `EXP-PORTRAITS`, `PORTRAITS`, and `22-portraits`). Replace reads of `engine.config.userConfig` and update saved portrait URLs. Move `imageKey`, `imageDir`, `sequencePad`, `blackPoint`, `middleGrey`, `whitePoint`, and `toneCurve` into ordinary query parameters where used. Preserve strings for image identifiers and paths, and parse the numeric controls in the application. Compare one migrated preset with its baseline render.
- **Explorer** (`owmo-explorer`). Emit JSON numbers for `width`, `height`, and `devicePixelRatio`. Merge the viewer’s overrides with existing engine settings when building the iframe URL, and preserve the application’s query parameters.
- **Orchestrator** (`owmo-orchestrator`). Its URL builder already preserves ordinary query parameters. Remove the extra `decodeURIComponent` on the `config` value returned by `URLSearchParams.get()`, then verify a migrated portrait URL through a render job.
