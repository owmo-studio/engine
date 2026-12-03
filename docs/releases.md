# Packages, releases, and artwork archives

Install released versions from npm. Each new [GitHub Release](https://github.com/owmo-studio/engine/releases) should record the source tag, describe changes that affect artwork, and carry the built npm package and its SHA-256 checksum. The attached `.tgz` contains the JavaScript bundles, declarations, source, guides, and license. GitHub’s automatically generated source archives package the tagged checkout.

## Test an engine change locally

In the engine checkout, run `npm ci` and `npm run build`. From the artwork project, run `npm install ../owmo-engine` to use the local checkout. Use `npm run dev` in the engine checkout to rebuild while editing. To try a particular Git commit, build it in a separate checkout or worktree and install from that path.

To test what an npm consumer will receive, run `npm pack` in the built engine checkout and install the resulting tarball in an isolated copy of the artwork. This also tests the package’s file list and entry points.

## Cut a release

1. Review the source and guides. Choose the version, update the changelog with any migration or seeded-output changes, and update the manifest and lockfile with `npm version <version> --no-git-tag-version`. Commit the reviewed release files.
2. From a clean checkout of that commit, install dependencies, build, and pack once. These commands create a package and a portable checksum alongside it.

    ```sh
    npm ci
    npm run build
    mkdir -p release
    npm pack --pack-destination release
    version=$(node -p "require('./package.json').version")
    archive="owmo-engine-$version.tgz"
    (cd release && shasum -a 256 "$archive" > "$archive.sha256")
    tar -tzf "release/$archive"
    ```

3. Install that file in a clean consumer and check CommonJS, ESM, and TypeScript imports. For renderer changes, render a representative artwork with the tarball at a recorded seed, frame, and resolution. Compare the final pixels with the baseline, and describe any intended differences in the release notes.
4. Once approved, push the release commit and create an annotated tag on that exact commit. For example, from the verified checkout run `git tag -a "v$version" -m "Release $version"`, then `git push origin "v$version"`. Keep published tags fixed.
5. Draft a GitHub Release for the existing tag. Attach the tested tarball and checksum. In the notes, summarize the changes for artwork authors, link the version’s changelog, and identify the archive download.
6. Publish the tested file with `npm publish "./release/$archive" --access public`, then publish the GitHub Release. In a fresh directory, download the registry copy with `npm pack "@owmo/engine@$version"`. Verify it with the checksum downloaded from the release. Use the same procedure for patch, minor, and major releases.

## Archive an artwork

Download the versioned tarball and its `.sha256` file from the release into a `vendor/` directory in the artwork. For example, if the chosen release is 1.0.0, run the following from the artwork root:

```sh
(cd vendor && shasum -a 256 -c owmo-engine-1.0.0.tgz.sha256)
npm install ./vendor/owmo-engine-1.0.0.tgz
```

Keep both files, the resulting `file:vendor/owmo-engine-1.0.0.tgz` dependency, and the updated artwork lockfile in the archive. This preserves the engine locally. Archive the artwork’s other dependencies and assets as needed, along with the seed, dimensions, frame, and render settings used for the final output.

## Downstream follow-up after v1

- **Orthomaps and Path Marcher**. Initialize the engine with `samples: Infinity` and pass the artwork's finite samples-per-pixel target directly to the renderer. Remove `logRenderInfo` and the adapter's config writes and restores. Keep tile progress in Path Marcher's `onProgress`, select `consoleReporter.onExportComplete` for total duration, and call `finishAndExport()` when the final GPU fence signals. Check one tiled render through export when upgrading.
- **Entropy Portraits** (`genart-entropy`, including `EXP-PORTRAITS`, `PORTRAITS`, and `22-portraits`). Replace reads of `engine.config.userConfig` and update saved portrait URLs. Move `imageKey`, `imageDir`, `sequencePad`, `blackPoint`, `middleGrey`, `whitePoint`, and `toneCurve` into ordinary query parameters where used. Preserve strings for image identifiers and paths, and parse the numeric controls in the artwork. Compare one migrated preset with its baseline render.
- **Explorer** (`owmo-explorer`). Emit JSON numbers for `width`, `height`, and `devicePixelRatio`. Merge the viewer’s overrides with existing engine settings when building the iframe URL, and preserve the artwork query parameters.
- **Orchestrator** (`owmo-orchestrator`). Its URL builder already preserves ordinary query parameters. Remove the extra `decodeURIComponent` on the `config` value returned by `URLSearchParams.get()`, then verify a migrated portrait URL through a render job.
