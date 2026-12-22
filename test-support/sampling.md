# macOS process sampling and graphics checks

The [first study](graphics.md) measured the CPU spent on completed child
processes. To measure process sampling separately, we compared the packaged
worker in `fe22836` with the worker in `af0154d` using `src/darwin-processes.js`. The
documentation commit `1a43f5c` has the same production files as `fe22836`.

## What changed

On macOS the worker calls `/bin/ps` directly. It requests PID, CPU, memory
and executable name for the top five. The dialog adds owner, elapsed time
and state. Both reads cover all processes so the task count still comes
from the same sample. Grouping, ranking and the one- and two-second polling
intervals are unchanged.

The process label is the final path component of `comm`. This can change
labels where the previous parser included arguments or interpreted part
of an executable name as an argument. The shorter `ucomm` can truncate
long names. Missing data, malformed output and command failures cause
the worker to fall back to the prior systeminformation provider for that
request. Linux and Windows continue using that provider.

## Sampling measurements

Apple M4, macOS 26.7.3, native arm64 Electron 45.8.2. Two packaged
workers ran one request at a time in alternating order. After eight warmup
requests, each view received 24 pairs. CPU per request is worker-thread
time plus completed child CPU. The relative changes compare the totals.

| View | Median CPU before | Median CPU after | Total reduction | Lower CPU |
| :-- | --: | --: | --: | --: |
| Dashboard | 74.86 ms | 39.34 ms | 47.57% | 24/24 |
| Process dialog | 74.70 ms | 51.49 ms | 31.41% | 24/24 |

Across eight frozen snapshots, the old parser and the new reader
agreed on 5,393 rows when given the same executable names and clock.
Process counts, CPU and memory readings, users, states, start times
and top-five rankings matched. Comparing the actual live commands
changed 213 labels in 5,390 shared PID observations. The former label
began with the new one plus a space and more text in 120 cases.

Eight owner differences in the live reads could not be traced back to
individual processes because the recording kept only counts. A second
experiment tracked the samplers in memory. All 11 differences in 8,123
concurrent observations belonged to our own `ps` commands, which run
setuid root on this Mac. All 8,083 sequential observations agreed on owner.

In eight application launches, each build ran the dashboard, dialog,
focused idle and terminal traffic four times each. The windows were
hidden, with emulated focus for the last two workloads. The two builds
answered all 704 numbered terminal requests. Median process-query
latency fell from 43.94 ms to 29.94 ms across 100 requests per build.
The median was lower in all 16 matched intervals.

Total application CPU, including completed children, went from 20.14%
to 19.96% of one core. It was lower in 10 of 16 intervals. Omitting
one block at a time gave changes from a 5.55% decrease to a 2.37%
increase. The evidence supports faster, less expensive process
queries. A repeatable reduction in whole-application CPU remains
unproven.

## Hardware and software WebGL

Stock development Electron failed to initialize SwiftShader on this Mac.
Adding a verified Vulkan loader to a disposable copy enabled both software
WebGL contexts. All eight comparison launches used that copy and the
original `fe22836` application. Both backends used WebGL 1 for the globe
(now FLYNNCOMM Globe) and WebGL 2 for xterm on a 108 × 24 terminal grid.
Metal is already the default.

Across 16 matched intervals per backend, Metal used 23.06% of one
core and SwiftShader used 221.56%. Throughput differed: Metal rendered
240/240 terminal replies inside the traffic windows; SwiftShader rendered
124/240 before the windows ended and finished the rest afterward. All
659 animation callback gaps over 25 ms occurred under SwiftShader. Host
activity reached 100%. These are rates for the whole configuration.
They cannot quantify CPU saved per identical frame.

The terminal, process dialog and sorted dialog crops matched. The top
panel and all 13 globe hashes differed at matched camera positions.
Keep Metal and the existing fallbacks. No loader, experimental switches
or additional compositor hints ship with this change.

## Limits of the GPU counters

The system task counter stayed at zero during 108.364 ms of confirmed
Metal work. For a separate diagnostic we moved Chromium GPU work into
the browser process and timed its Metal command buffers. All 144 control
intervals across six launches matched synchronous timestamps. In the
four instrumented runs, 23,024 positive-duration spans covered 8.436 of
96.061 seconds (8.78%) after accounting for overlap. The stock separate
GPU process was outside that observer's reach. This measures elapsed time
with observed work in flight. Exclusive device utilization under the
shipping process model and GPU energy remain unknown.

## Visible window timing

Four visible 1200 × 750 windows received 60 synthetic keys each through
Chromium, with focus emulated inside the page. All 240 trusted keydowns
produced the expected numbered Bash reply, a WebGL draw and a Chromium
presentation timestamp for a text marker inserted in xterm's render
callback. The time starts at the page's keydown handler.

| Event | Median | p95 | Maximum |
| :-- | --: | --: | --: |
| Exact reply parsed | 0.50 ms | 1.20 ms | 2.30 ms |
| First terminal draw after parsing | 9.60 ms | 16.80 ms | 18.30 ms |
| Chromium marker presentation | 41.25 ms | 58.70 ms | 288.10 ms |

Both samples over 100 ms were the first keys in their respective baseline
launches. Both are included. The marker timestamp has 4 ms granularity.
It cannot establish when a physical terminal pixel changed, or how long
a hardware key took to reach the page. There were two launches per build,
with varying host load. No latency improvement is claimed.

An earlier trial aborted during immediate Electron teardown in a native
PTY callback. Another captured all 60 draws but only 59 marker timestamps.
The archive retains both. The reported series waited for each marker
before dispatching the next key and for the shell to exit before teardown.

## How to check the change

Run `npm test` for parser, selection, fallback, ranking and polling tests,
including a live `/bin/ps` read on macOS. The test command names the
regression suite so archived diagnostic launchers under `dist/` stay out
of test discovery. `npm run smoke -- --require-webgl` exercises the
dashboard, the complete process table, its PID sort and return to the
dashboard alongside the native terminal and WebGL checks.

## Local evidence

The local archive `dist/edex-ui-sampling-graphics.zip` contains the raw
measurements, failed attempts, acquisition log, scripts and offline reader.
SHA-256: `46734d5a634c81e4e5672109429d0dc8bcbb701207c9483c0094d48cd1001172`.
The measurements used the `af0154d` macOS arm64 ASAR with SHA-256
`b5be409e044ff3fd087c79303e87bffdcc3b1e3fd26f8fb990ae7217ebf9791e`.
Later shutdown and packaging changes are outside the performance comparison.

After extraction, open `followup/index.html` or run these checks from
`followup/` with Python 3.9.6 and Node.js 22.24.0:

```sh
shasum -a 256 -c SHA256SUMS
python3 -B analysis.py --check
node verify.cjs
python3 -B report.py --check
python3 -B reader.py --check
```
