# Building and checking eDEX-UI packages

These commands produce **local test builds**. Publishing is disabled. A verified build records which inputs and outputs were checked. It does not establish publisher identity, release signing or notarization.

## Build for your machine

Work from the root of a [Git checkout](../README.md#starting-from-source) with `npm ci` complete. Use a machine with the target OS and architecture for native tests. Linux compiles `node-pty` during installation. The macOS [postinstall script](../scripts/prepare-pty.js) makes its spawn helpers executable.

For a quick check of an unpacked application:

```sh
npm run build -- --dir
node test-support/verify-package.cjs
node test-support/run-smoke.cjs --packaged --intro
```

On macOS and Linux, follow with:

```sh
node test-support/packaged.cjs
```

The last two tests need a graphical session. [Use Xvfb](../CONTRIBUTING.md#running-the-tests) on headless Linux.

| Check | What actually runs |
| --- | --- |
| `verify-package.cjs` | Node reads `app.asar` and its unpacked native files. It checks the application files, dependencies, licenses, architecture and native bytes against the checkout and installed dependencies. |
| `run-smoke.cjs --packaged --intro` | The development Electron runtime loads the built archive with a temporary profile and exercises the UI. |
| `packaged.cjs` | The built executable starts a real shell. Bash requests a cursor-position report, reads xterm’s reply and exits. |

Run these checks together. `npm start`, `npm run bundle` and `npm run smoke` regenerate `src/dist/` and remove its build identity file. Use `node test-support/run-smoke.cjs --packaged` directly when testing an existing build.

## Build installers

`npm run build` uses the host target. The [CI matrix](../.github/workflows/build-binaries.yaml) selects one platform and architecture per job. Use the matching command for a specific target:

| Target | Command | Output |
| --- | --- | --- |
| Linux x64 | `npm run build -- --linux --x64` | AppImage |
| Linux ARM64 | `npm run build -- --linux --arm64` | AppImage |
| macOS x64 | `npm run build -- --mac --x64` | DMG |
| macOS ARM64 | `npm run build -- --mac --arm64` | DMG |
| Windows x64 | `npm run build -- --win --x64` | NSIS installer |

The shortcuts are `npm run build-linux`, `npm run build-darwin` (both Mac architectures) and `npm run build-windows`. Building both Mac architectures selects the same build directory for both. To check the Intel archive explicitly, use `node test-support/verify-package.cjs darwin x64`. Running `node test-support/packaged.cjs x64` on Apple silicon requires translation support.

## Identifying a build

1. [The builder](../scripts/build.js) creates a unique directory under `dist/builds/` and writes `src/dist/source.json` into the application. [Source identity](../scripts/source.js) includes the Git commit, a `dirty` flag for the build inputs and their SHA-256 digest. The digest covers working files including the lockfile and assets. It excludes generated `src/dist/`.
2. After verification, the builder prints **Verified build:** and the directory. Its `verified.json` contains `source`, `directory`, `targets` and hashes for the archives, executables, native binaries, installers and blockmaps that were built.
3. `dist/verified-<platform>-<arch>.json` selects the most recent verified build for that target. Platform names are `linux`, `darwin` and `win32`. Checks using this default selection compare both records, the current source identity and every listed digest before using the build.

If a check says **Build inputs changed**, rebuild from the intended checkout. Even a new commit with unchanged application bytes changes the recorded identity. For **Build output changed**, keep the suspect files separate, investigate the difference and build again in a fresh directory. Never pick an installer by filename or modification time alone. A failed build can leave a partial directory and the previous selection in place.

CI uploads installers and the build record. Extract each CI artifact into its own directory. From the checkout, run `node scripts/check-installers.js <directory>` with the directory containing `verified.json`. This checks the exact installer names for the recorded targets and compares their SHA-256 digests. It works without the unpacked build tree or installed npm dependencies. Use a trusted copy of the record: matching hashes alone cannot authenticate the publisher.

## Checking the installer

**Linux:** start with a verified single-architecture build. From the repository root, set `BUILD` to the exact directory printed by that build. Check that `squashfs-root` does not already exist. For x64, run the following; on ARM64, replace both occurrences of `x64` with `arm64`.

```sh
"$BUILD"/*.AppImage --appimage-extract
node test-support/verify-package.cjs linux x64 squashfs-root/resources/app.asar
grep -Fx 'StartupWMClass=com.edex.ui' squashfs-root/com.edex.ui.desktop
EDEX_TEST_ARCHIVE=squashfs-root/resources/app.asar node test-support/run-smoke.cjs --intro
node test-support/packaged.cjs x64 "$BUILD"/*.AppImage
```

The last command uses `--appimage-extract-and-run` without FUSE. Temporary storage must allow execution. Explicit archive and executable paths bypass the default build selection, so check the selected build and its digests first.

**macOS:** use `hdiutil verify` on the selected DMG. The executable check above launches the unpacked app. Check the mounted copy separately when investigating disk image or installation issues.

**Windows:** the archive check and packaged UI smoke test run before CI uploads the NSIS installer. To test installation itself, use a disposable Windows environment. Check launch, the PowerShell prompt, browsing a drive through **Disks**, clean exit and uninstall. The installer is configured to keep app data on uninstall.

## Packaging details worth preserving

- Keep `package.json` in each platform’s `files` list in [the build configuration](../package.json). An exclusion-only list can make electron-builder include unrelated files.
- Keep the native PTY and Koffi binaries unpacked. The [package verifier](../test-support/verify-package.cjs) checks the target-specific files and rejects duplicate copies of bundled renderer inputs.
- The pinned static AppImage runtime permits extraction on systems with only the versioned zlib library. The `temp` override applies to the Squirrel build dependency, which needs callback-based cleanup of literal filenames.
