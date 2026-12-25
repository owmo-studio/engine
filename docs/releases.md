# Packages, releases, and project archives

Install released versions with `npm install @owmo/engine`. Each GitHub Release also carries the installable npm package and its SHA-256 checksum for project archives.

## Archiving a Project

1. Find the engine version your project uses on [GitHub Releases](https://github.com/owmo-studio/engine/releases). Download the attached `owmo-engine-<version>.tgz` and matching `.tgz.sha256` into your project’s `vendor/` directory. The named package contains the built JavaScript, declarations, source, guides, and license. GitHub’s “Source code” downloads contain the tagged repository snapshot.
2. From the project root, verify the download and install it locally. This example uses version 1.0.0.

    ```sh
    (cd vendor && shasum -a 256 -c owmo-engine-1.0.0.tgz.sha256) &&
      npm install ./vendor/owmo-engine-1.0.0.tgz
    ```

3. Archive both files, `package.json` with its `file:vendor/owmo-engine-1.0.0.tgz` dependency, and the updated lockfile. Include the project’s other dependencies and assets as needed, along with the seed, dimensions, frame, and render settings.

## Publish a release

Use this checklist for major, minor, and patch releases. Run the commands from the engine repository root in the same shell. Keep the tarball and checksum from step 2 throughout publication.

1. **Prepare the release commit.** Update the changelog with the version, date, migration steps, and any changes to seeded output. Set the version in the manifest and lockfile with `npm version <version> --no-git-tag-version`. Review and commit the release files on `main`.

2. **Build and pack once.** Start from a clean checkout of that release commit on `main`. `npm pack` runs the tests and rebuilds the bundles and declarations through `prepack`. Keep lifecycle scripts enabled. Only the two JavaScript bundles, their maps and the two declarations ship from `dist/`. Builds preserve tarballs and checksums under `dist/release-*/`.

    ```sh
    version=$(node -p "require('./package.json').version")
    tag="v$version"
    archive="owmo-engine-$version.tgz"
    npm ci
    mkdir -p dist
    release_dir=$(mktemp -d "$PWD/dist/release-$version.XXXXXX")
    npm pack --pack-destination "$release_dir" &&
      (cd "$release_dir" && shasum -a 256 "$archive" > "$archive.sha256") &&
      tar -tzf "$release_dir/$archive"
    ```

3. **Test the package.** From a clean consumer project, run `npm install "$release_dir/$archive"` and check CommonJS, ESM, and TypeScript imports. For renderer changes, install the same file in an isolated application and compare the final pixels at a recorded seed, frame, and resolution with the baseline.

4. **Push the verified commit and tag.** From the same release checkout, create an annotated tag on the commit you tested and push it with `main`.

    ```sh
    git tag -a "$tag" -m "Release $version"
    git push --atomic origin main "refs/tags/$tag"
    ```

5. **Draft the GitHub Release.** On [GitHub Releases](https://github.com/owmo-studio/engine/releases), select the tag you just pushed. Attach `$archive` and `$archive.sha256` from `$release_dir`. In the notes, name the installable tarball, summarize changes for existing applications, and link to the changelog at that tag. Save the draft.

6. **Publish and verify the npm copy.** Publish the tested file. Fetch that exact package version into a fresh directory and check it against the original checksum. Continue when `shasum` reports `OK`.

    ```sh
    npm publish "$release_dir/$archive" --access public
    npm_copy=$(mktemp -d)
    npm pack "@owmo/engine@$version" --pack-destination "$npm_copy" --prefer-online
    (cd "$npm_copy" && shasum -a 256 -c "$release_dir/$archive.sha256")
    ```

7. **Publish and verify the GitHub copy.** Publish the draft. Download the two release assets into another fresh directory. The first check compares the downloaded checksum file with the original. The second checks the downloaded tarball using the same command someone archiving a project will run.

    ```sh
    github_copy=$(mktemp -d)
    gh release download "$tag" --pattern "$archive" --pattern "$archive.sha256" --dir "$github_copy"
    cmp "$release_dir/$archive.sha256" "$github_copy/$archive.sha256" &&
      (cd "$github_copy" && shasum -a 256 -c "$archive.sha256")
    ```

If publication is interrupted after npm accepts the version, resume with the npm checksum check and the existing GitHub draft and assets. A published npm name and version can only be used once.

## Test an engine change locally

In the engine checkout, run `npm ci` and `npm run build`. From your project directory, run `npm install ../owmo-engine` to use the local checkout. Use `npm run dev` in the engine checkout to rebuild while editing. To try a particular Git commit, build it in a separate checkout or worktree and install from that path.

To test what an npm consumer will receive, run `npm pack` after `npm ci` in the engine checkout and install the resulting tarball in an isolated copy of your project. This also tests the package’s file list and entry points.
