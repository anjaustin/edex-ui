# Contributing to eDEX-UI

Use [`main`](https://github.com/anjaustin/edex-ui/tree/main) as the base for changes to this fork. Follow [Starting from source](README.md#starting-from-source) for the checkout, Node version and native prerequisites. The original project’s wiki and screenshots describe earlier releases.

## Reporting a problem

For a suspected vulnerability, follow the [security policy](SECURITY.md) and keep details private.

GitHub Issues and Discussions are currently disabled on this fork. Use the [bug report template](.github/ISSUE_TEMPLATE/issue_template.md) to record a reproduction. If you have a fix, include the reproduction in a pull request targeting **`anjaustin/edex-ui:main`**. The [archived upstream issues](https://github.com/GitSquared/edex-ui/issues) are useful for historical context.

Include the OS and architecture, command, shortest steps to reproduce, and expected and observed behavior. Include `git rev-parse HEAD` and describe local changes. For a packaged build, include the `source` and `targets` fields from [its build record](docs/packaging.md#identifying-a-build). The version string alone can refer to several builds.

If the problem involves your profile, try a [separate profile](docs/usage.md#finding-your-profile) first. Share only the relevant, redacted settings. Check screenshots for terminal text, usernames, file paths, process names and IP addresses.

## Running the tests

Run these from the repository root after `npm ci`:

```sh
npm test
npm run smoke -- --video --cancel-reload --invalid-profile
```

- `npm test` runs [the regression suite](audit.test.cjs) and [additional platform and integrity tests](test-support/remediation.test.cjs) with Node’s test runner. Add new regression cases to these files or include the new suite in the `test` script.
- `npm run smoke` bundles the renderer and runs [Electron checks](test-support/smoke.cjs) with an isolated profile and a real shell. It calls `start()` directly so the test can observe startup, count native terminals and control shutdown. Use a graphical session.
- On macOS and Linux, also run `node test-support/packaged.cjs --source` after bundling. This launches `electron .` through the normal application entry point and checks a cursor-position reply and clean exit. It uses `/bin/bash` with startup files disabled.

On headless Linux, run GUI commands under Xvfb as a regular user with a working Chromium sandbox. For example:

```sh
xvfb-run -a npm run smoke -- --video --cancel-reload --invalid-profile
xvfb-run -a node test-support/packaged.cjs --source
```

### Focused Electron checks

Run `npm run bundle` after editing renderer code, then use `node test-support/run-smoke.cjs` with the relevant flags. For example:

```sh
node test-support/run-smoke.cjs --intro
node test-support/run-smoke.cjs --themes --video
node test-support/run-smoke.cjs --failed-exit
```

| Flag | What it checks |
| --- | --- |
| `--intro` | Startup with the boot animation |
| `--themes` | Loading every bundled theme and rebuilding every keyboard |
| `--video` | Recording a local test pattern, decoding, playback, fullscreen and invalid input |
| `--disable-webgl` or `--require-webgl` | Canvas 2D fallback or required WebGL for the globe |
| `--invalid-profile` | Recovery from a missing executable and invalid working directories |
| `--cancel-reload` | Preserving edits through a blocked refresh and both answers to the window close prompt |

The following scenarios exit after their own assertions. **Run each separately.**

| Flag | What it checks |
| --- | --- |
| `--immediate-exit` | Clean shell exit during startup |
| `--failed-exit` | Status 23, disposal of the terminal and rejection of another start |
| `--crash` or `--replace-document` | Releasing the PTY on forced renderer loss or full navigation |
| `--ignore-hup` | Terminating a Unix shell that ignores hangup |
| `--dash` | Passing an empty argument array to `/bin/dash` where installed |
| `--audit` | [Password feedback, Dvorak dispatch, conflicting settings writes and live refresh](test-support/ui-regressions.cjs) |

The audit deliberately attempts a conflicting save and a second terminal start. Expect rejection messages in the log. Check the exit status and final shutdown line. For a slow startup, set `EDEX_SMOKE_TIMINGS=1` to log milestones; `EDEX_SMOKE_DEADLINE` sets the test deadline in milliseconds.

## Where the code lives

| Area | Start here |
| --- | --- |
| Startup | [main.js](src/main.js) takes the single-instance lock. [_boot.js](src/_boot.js) loads the profile, creates the window, serves `edex://ui` and checks the sending frame for IPC. |
| Renderer | [preload.js](src/preload.js) exposes named operations as `window.edex`. [browser.js](src/browser.js) initializes [controls](src/controls.js) and [the UI](src/_renderer.js). Keep Node access in the main process or worker. |
| Terminal | [Terminal](src/classes/terminal.class.js) owns xterm. [TerminalSession](src/terminal-session.js) owns the native pseudoterminal (PTY). The view subscribes, fits and focuses before requesting the shell. Parsing receipts let the PTY resume after bursts of output. |
| Input | [Keyboard](src/classes/keyboard.class.js) handles layouts and virtual input. [Modal](src/classes/modal.class.js) owns focus while a dialog is open. [Filesystem](src/classes/filesystem.class.js) separates browsing from explicit terminal input. |
| Local data | [Profile](src/profile.js) validates settings and tracks revisions. [Files](src/files.js) handles directory selections, editors and media streams. [File exchange](src/file-exchange.js) provides platform-specific replacement and metadata handling. |
| Dashboard | [Monitor](src/monitor.js) validates requests and shares in-flight samples from [the worker](src/_multithread.js). [Network](src/network.js) handles local address lookups and optional external probes. [World View](src/classes/locationGlobe.class.js) displays the results. |

Keep a single PTY bound to the live terminal view. Appearance changes update that view in place. A replacement document must never inherit the old shell. For changes to input, exercise a foreground program waiting for input as well as the shell prompt. For changes to saving, test a competing writer and an edit made during a pending save.

## Generated files

- Edit the sources under `src/`. [The bundler](prebuild-minify.js) recreates `src/dist/`, including PDF resources and dependency notices. Check that any file excluded from packaging as a renderer input actually contributes to the bundle and is unnecessary to the main process and worker.
- Ordinary builds use the checked-in file icons. To change them, edit [the generator](file-icons-generator.js) or its [pinned inputs](.gitmodules) and run `npm run update-file-icons`. This initializes the submodules. Review `src/assets/icons/` and `src/assets/misc/file-icons-match.js` together, including the notices. Rerun the generator to check for unexpected differences.
- Keep `package-lock.json` in sync with dependency changes. Check `npm ls --all`, `npm audit` and `npm audit --omit=dev`. For changes affecting distribution, follow [Packaging](docs/packaging.md).

## Submitting a change

Target `main` and describe the behavior, its reproduction and the checks you ran. Mention the platform, architecture, rendering path or shell when relevant. Distinguish checks on a physical machine from virtualized or translated runs. Keep generated builds, personal profiles and diagnostic archives out of the change.

For performance claims, give the baseline and changed revisions, workload, units and measurement limits. The [macOS graphics study](test-support/graphics.md) and [process sampling follow-up](test-support/sampling.md) are examples tied to specific builds.

The [build workflow](.github/workflows/build-binaries.yaml) runs platform-specific checks and packages test builds. [CodeQL](.github/workflows/codeql-analysis.yml) covers pushes and pull requests on `main` and `master` and runs on a schedule.
