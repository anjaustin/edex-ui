# Graphics measurements on Apple M4

The [follow-up measurements](sampling.md) cover process sampling, Metal
command buffers, software WebGL and visible-window timing.

The default configuration in `fe22836645721939fc7646813b4212702372986d`
used WebGL 1 for the globe (now FLYNNCOMM Globe) and WebGL 2 for xterm.
Both reported ANGLE Metal on Apple M4. Chromium reported hardware
compositing, accelerated Canvas 2D and GPU rasterization. Keep those
defaults and the fallback renderers.

## Results

CPU percentages use one logical CPU core as 100%. Each rate is the sum of
process CPU time divided by the sum of elapsed time across four workloads.
It includes Electron processes, live Bash and completed child processes.

| Configuration | CPU | Live process instructions, millions/s |
| :-- | --: | --: |
| Default | 25.85% | 604.29 |
| Default with extra compositor hints | 27.10% | 607.78 |
| CPU rasterization with WebGL on Metal | 27.00% | 657.95 |
| Canvas globe and DOM terminal, acceleration on | 25.94% | 828.94 |
| Canvas globe and DOM terminal, acceleration off | 43.85% | 2,765.15 |

The last two configurations held both application renderers constant.
Enabling Chromium hardware acceleration reduced CPU use by 40.84%, with
lower CPU in all 16 matched intervals. The current default already uses
acceleration. Switching from WebGL to the fallback also changes the globe
and reduces terminal width from 108 to 102 columns at the tested size.

Adding `will-change: transform` to four chart canvases and the process
dialog lowered CPU in only eight of 16 pairs. In a separate 96.006-second
test we toggled only the dialog hint and replayed identical updates to 670
synthetic rows. CPU rose from 25.31% to 26.50% of one core, with lower CPU
in three of eight pairs. The hint changed 156,027 of 1,783,136 pixels in
the visible table crop. Removing the hint restored the original hash.
The chart hints alone preserved that crop. Leave the extra hints out.

## Method and limits

Electron 45.8.2, macOS 26.7.3 arm64, Tron, 1440 × 900 CSS pixels at 2×.
Twenty isolated launches captured 80 ten-second intervals (800.058 seconds,
880 kernel snapshots). Each block ran all five configurations in a common
workload order: dashboard, process dialog, emulated terminal focus and
terminal traffic, with positions rotated across blocks. Two pairs of
blocks reversed configuration order. All 1,760 scripted replies matched.

The native windows were hidden and Chromium reported visible documents.
Host CPU activity varied from 19.09% to 100%. The four intervals within a
launch share processes. Treat the figures as observations on this host.
In this study, device GPU counters included other applications, xterm's
render callback preceded any physical display check, and the SwiftShader
probe fell back to Canvas and DOM. These data cannot establish exclusive
GPU utilization, input-to-photon latency or software execution of the
same WebGL scene.

Completed children consumed 34.27% of default CPU time. Check the cost and
accuracy of process sampling separately from the compositor.

## Local evidence

The ignored archive `dist/edex-ui-fe22836-graphics.zip` contains the raw
records, failed trials, tools, offline reader and full report. Its SHA-256
is `e0599839f8d2f89df7d8db3e62e17dac92ce79d390096d44ea447e8a9753a0ac`.
The tested arm64 ASAR's SHA-256 is
`67fb72229ef4c75fe4a54f9a0e04d97fef96a7630db1f1039928e41cc266c2db`.
With the archive available, extract it and run these offline checks in
`graphics/` using Python 3.9.6 and Node.js 22.24.0:

```sh
shasum -a 256 -c SHA256SUMS
python3 -B analysis.py --check
node verify.cjs
python3 -B report.py --check
python3 -B reader.py --check
```
