<p align="center">
  <br>
  <img alt="Logo" src="media/logo.png">
  <br><br>
  <a href="https://lgtm.com/projects/g/GitSquared/edex-ui/context:javascript"><img alt="undefined" src="https://img.shields.io/lgtm/grade/javascript/g/GitSquared/edex-ui.svg?logo=lgtm&logoWidth=18"/></a>
  <br>
  <a href="https://github.com/GitSquared/edex-ui/releases/latest"><img alt="undefined" src="https://img.shields.io/github/release/GitSquared/edex-ui.svg?style=popout"></a>
  <a href="#featured-in"><img alt="undefined" src="https://img.shields.io/github/downloads/GitSquared/edex-ui/total.svg?style=popout"></a>
  <a href="https://github.com/GitSquared/edex-ui/blob/master/LICENSE"><img alt="undefined" src="https://img.shields.io/github/license/GitSquared/edex-ui.svg?style=popout"></a>
  <br>
  <a href="https://github.com/GitSquared/edex-ui/releases/download/v2.2.8/eDEX-UI-Windows.exe" target="_blank"><img alt="undefined" src="https://badgen.net/badge/Download/Windows/?color=blue&icon=windows&label"></a>
  <a href="https://github.com/GitSquared/edex-ui/releases/download/v2.2.8/eDEX-UI-macOS.dmg" target="_blank"><img alt="undefined" src="https://badgen.net/badge/Download/macOS/?color=grey&icon=apple&label"></a>
  <a href="https://github.com/GitSquared/edex-ui/releases/download/v2.2.8/eDEX-UI-Linux-x86_64.AppImage" target="_blank"><img alt="undefined" src="https://badgen.net/badge/Download/Linux64/?color=orange&icon=terminal&label"></a>
  <a href="https://github.com/GitSquared/edex-ui/releases/download/v2.2.8/eDEX-UI-Linux-arm64-AppImage" target="_blank"><img alt="undefined" src="https://badgen.net/badge/Download/LinuxArm64/?color=orange&icon=terminal&label"></a>
  <a href="https://aur.archlinux.org/packages/edex-ui" target="_blank"><img alt="undefined" src="https://badgen.net/badge/AUR/Package/cyan"></a>
  <br>
  <a href="https://github.com/GitSquared/edex-ui/releases/tag/v2.2.8"><strong><i>(Project archived oct. 18th 2021)</i></strong></a>
  <br><br><br>
</p>

eDEX-UI is a fullscreen, cross-platform terminal emulator and system monitor that looks and feels like a sci-fi computer interface.

**Development build:** The download badges link to the archived upstream release. To use the changes in this checkout, [build from source](#starting-from-source).

---

<a href="https://youtu.be/BGeY1rK19zA">
  <img align="right" width="400" alt="Demo on YouTube" src="media/youtube-demo-teaser.gif">
</a>

Heavily inspired from the [TRON Legacy movie effects](https://web.archive.org/web/20170511000410/http://jtnimoy.com/blogs/projects/14881671) (especially the [Board Room sequence](https://gmunk.com/TRON-Board-Room)), the eDEX-UI project was originally meant to be *"[DEX-UI](https://github.com/seenaburns/dex-ui) with less « art » and more « distributable software »"*.

While keeping a futuristic look and feel, it strives to maintain a certain level of functionality and to be usable in real-life scenarios, with the larger goal of bringing science-fiction UXs to the mainstream.

<br>

It might or might not be a joke taken too seriously.


---

<p align="center">
  <em>Jump to: <br><a href="#features">Features</a> — <a href="#screenshots">Screenshots</a> — <a href="#qa">Questions & Answers</a> — <strong><a href="#how-do-i-get-it">Download</a></strong> — <a href="#featured-in">Featured In</a> — <a href="#useful-commands-for-the-nerds">Contributor Instructions</a> — <a href="#credits">Credits</a></em>
</p>

## Sponsor

**Want to help support my open-source experiments and learn some cool JavaScript tricks at the same time?**

Click the banner below and sign up to **Bytes**, the only newsletter cool enough to be recommended by eDEX-UI.

[![Bytes by UI.dev](media/sponsor-uidev-bytes.jpg)](https://ui.dev/bytes/?r=gabriel)

## Features
- Fully featured terminal emulator with tabs, colors, mouse events, and support for `curses` and `curses`-like applications.
- Real-time system (CPU, RAM, swap, processes) and network (GeoIP, active connections, transfer rates) monitoring.
- Full support for touch-enabled displays, including an on-screen keyboard.
- Directory viewer that follows the CWD (current working directory) of the terminal.
- Advanced customization using themes, on-screen keyboard layouts, CSS injections. See the [wiki](https://github.com/GitSquared/edex-ui/wiki) for more info.
- Optional sound effects made by a talented sound designer for maximum hollywood hacking vibe.

## Screenshots
![Default screenshot](media/screenshot_default.png)

_[neofetch](https://github.com/dylanaraps/neofetch) on eDEX-UI 2.2 with the default "tron" theme & QWERTY keyboard_

![Blade screenshot](media/screenshot_blade.png)

_Checking out available themes in [eDEX's config dir](https://github.com/GitSquared/edex-ui/wiki/userData) with [`ranger`](https://github.com/ranger/ranger) on eDEX-UI 2.2 with the "blade" theme_

![Disrupted screenshot](media/screenshot_disrupted.png)

_[cmatrix](https://github.com/abishekvashok/cmatrix) on eDEX-UI 2.2 with the experimental "tron-disrupted" theme, and the user-contributed DVORAK keyboard_

![Horizon screenshot](media/screenshot_horizon.png)

_Editing eDEX-UI source code with `nvim` on eDEX-UI 2.2 with the custom [`horizon-full`](https://github.com/GitSquared/horizon-edex-theme) theme_

## Q&A
#### How do I get it?
Click on the little badges under the eDEX logo at the top of this page, or go to the [Releases](https://github.com/GitSquared/edex-ui/releases) tab, or download it through [one of the available repositories](https://repology.org/project/edex-ui/versions) (Homebrew, AUR...).

Public release binaries are unsigned ([why](https://gaby.dev/posts/code-signing)). On Linux, you will need to `chmod +x` the AppImage file in order to run it.
#### I have a problem!
The upstream project is archived. Its [issue tracker](https://github.com/GitSquared/edex-ui/issues) remains available for historical troubleshooting. For this checkout, the [source checks](#starting-from-source) use a separate profile so you can test startup without changing your settings.
#### Can you disable the keyboard/the filesystem display?
You can't disable them (yet) but you can hide them. See the `tron-notype` theme.
#### Why does the file browser say "DETACHED"?
On Linux and macOS, eDEX follows the working directory of each shell. On Windows, or when the working directory is unavailable, you can still browse folders independently and use Shift+click to insert paths into the terminal.
#### Can this run on a Raspberry Pi / ARM device?
We provide prebuilt arm64 builds. For other platforms, see [this issue comment](https://github.com/GitSquared/edex-ui/issues/313#issuecomment-443465345), and the thread on issue [#818](https://github.com/GitSquared/edex-ui/issues/818).
#### Is this repo actively maintained?
No, after a 3 years run, this project has been archived. See the [announcement](https://github.com/GitSquared/edex-ui/releases/tag/v2.2.8).
#### How did you make this?
Glad you're interested! See [#272](https://github.com/GitSquared/edex-ui/issues/272).
#### This is so cool.
Thanks! If you feel like it, you can [follow me on Twitter](https://gaby.dev/twitter) to hear about new stuff I'm making.

<img width="220" src="https://78.media.tumblr.com/35d4ef4447e0112f776b629bffd99188/tumblr_mk4gf8zvyC1s567uwo1_500.gif" />


## Featured in...
- [Linux Uprising Blog](https://www.linuxuprising.com/2018/11/edex-ui-fully-functioning-sci-fi.html)
- [My post on r/unixporn](https://www.reddit.com/r/unixporn/comments/9ysbx7/oc_a_little_project_that_ive_been_working_on/)
- [Korben article (in french)](https://korben.info/une-interface-futuriste-pour-vos-ecrans-tactiles.html)
- [Hacker News](https://news.ycombinator.com/item?id=18509828)
- [This tweet that made me smile](https://twitter.com/mikemaccana/status/1065615451940667396)
- [BoingBoing article](https://boingboing.net/2018/11/23/simulacrum-sf.html) - Apparently i'm a "French hacker"
- [OReilly 4 short links](https://www.oreilly.com/ideas/four-short-links-23-november-2018)
- [Hackaday](https://hackaday.com/2018/11/23/look-like-a-movie-hacker/)
- [Developpez.com (another french link)](https://www.developpez.com/actu/234808/Une-application-de-bureau-ressemble-a-une-interface-d-ordinateur-de-science-fiction-inspiree-des-effets-du-film-TRON-Legacy/)
- [GitHub Blog's Release Radar November 2018](https://blog.github.com/2018-12-21-release-radar-november-2018/)
- [opensource.com Productive Tools for 2019](https://opensource.com/article/19/1/productivity-tool-edex-ui)
- [O'Reilly 4 short links (again)](https://www.oreilly.com/radar/four-short-links-7-july-2020/)
- [LinuxLinks](https://www.linuxlinks.com/linux-candy-edex-ui-sci-fi-computer-terminal-emulator-system-monitor/)
- [Linux For Everyone (Youtube)](https://www.youtube.com/watch?v=gbzqCAjm--g)
- [BestOfJS Rising Stars 2020](https://risingstars.js.org/2020/en#edex-ui)
- [The Geek Freaks (Youtube/German)](https://youtu.be/TSjMIeLG0Sk)
- [JSNation Open Source Awards 2021](https://osawards.com/javascript/#nominees) (Nominee - Fun Side Project of the Year)


## Useful commands for the nerds

#### Starting from source

Use Node.js 22.24.0 and npm from the repository root. Linux needs Python 3, `make` and a C++ toolchain to compile `node-pty`. macOS and Windows use its native prebuilds. Keep install scripts enabled. Back up an existing eDEX profile before using this development build.

```sh
npm ci
npm test
npm run smoke
npm start
```

`npm test` runs the regression suite. `npm run smoke` needs a graphical session. It launches a hidden Electron window with a temporary profile and real shell processes, checks the bundled interface and removes the test profile on exit. `npm start` skips the intro and uses the normal profile.

After bundling, these checks can also run individually:

```sh
node test-support/run-smoke.cjs --intro
node test-support/run-smoke.cjs --themes --video
node test-support/run-smoke.cjs --disable-webgl
node test-support/run-smoke.cjs --invalid-profile --cancel-reload
node test-support/run-smoke.cjs --immediate-exit
```

`--themes` loads every bundled theme and keyboard. `--video` records a small local test pattern and checks playback and fullscreen controls. `--disable-webgl` exercises the Canvas 2D globe; `--require-webgl` requires the original WebGL renderer. On headless Linux, use `xvfb-run -a` with a working Chromium sandbox.

`--invalid-profile` checks startup with unavailable shell and directory paths, then retries with corrected settings. `--cancel-reload` tests saving a pending edit and resuming terminal output after cancelling a reload. It also checks both “Keep editing” and “Discard” when closing the window. `--immediate-exit` tests a shell that exits during startup.

See the [macOS graphics measurements](test-support/graphics.md) and [process sampling and display checks](test-support/sampling.md) for the rendering paths, CPU comparisons and measurement limits on Apple silicon.

#### Local settings

Use **Ctrl+Shift+S** for settings and **Ctrl+Shift+K** for shortcuts. Shell arguments are a JSON array of strings; environment variables are a JSON object of strings. Settings that affect shell creation take effect after a restart. Changing themes keeps the shells alive and recreates the terminal views. The old `port` and `experimentalFeatures` settings are ignored.

External probes are off by default. `onlineServices` enables the configured TCP connectivity check, public IP lookup at myexternalip.com and GitHub release check. For local geolocation, supply a licensed `geoIPcache/GeoLite2-City.mmdb` in your profile. The application no longer downloads the database. Profiles retain edited themes, keyboard layouts and fonts across launches.

If a settings file fails validation, eDEX keeps the original and loads defaults. Correct the file in an external editor and reload before saving settings. If the configured shell or working directory no longer exists, correct the path in the profile shown by the startup error.

The editor accepts UTF-8 text up to 8 MiB. It refuses to replace files with multiple hard links, files changed on disk, and edited files with mixed line endings. Use Ctrl+click to open files externally. Shift+click inserts a quoted path.

#### Building

`npm run build` bundles the renderer and builds for the host OS under `dist/`. The target-specific commands are `npm run build-linux`, `npm run build-darwin` (both Mac architectures) and `npm run build-windows`. Publishing is disabled. A local build does not establish release signing or notarization.

After a host build, verify the packaged resources, dependency versions and native binaries, then exercise the packaged code in Electron:

```sh
node test-support/verify-package.cjs
node test-support/run-smoke.cjs --packaged --intro
```

On macOS and Linux, `node test-support/packaged.cjs` separately launches the built executable, checks a terminal cursor-position reply from a real shell and verifies a clean exit. To test a Linux AppImage without FUSE, pass the architecture and image path, for example `node test-support/packaged.cjs x64 dist/eDEX-UI-Linux-x86_64.AppImage`.

To check the contents of the AppImage itself on Linux, from a build directory with a single image and no existing `squashfs-root`:

```sh
dist/*.AppImage --appimage-extract
node test-support/verify-package.cjs linux "$(node -p process.arch)" squashfs-root/resources/app.asar
EDEX_TEST_ARCHIVE=squashfs-root/resources/app.asar node test-support/run-smoke.cjs --intro
```

The build pins the static AppImage runtime so extraction works on systems with only the versioned zlib library. Keep `package.json` in each platform's `files` list: an exclusion-only list can cause electron-builder to copy unrelated project files. The `temp` override is limited to the Squirrel build dependency: it needs callback-based cleanup of literal filenames. The Windows installer uses NSIS.

`npm run update-file-icons` initializes the pinned icon submodules and regenerates the icon definitions, filename rules and notices. Ordinary builds use the checked-in assets.

## Credits
eDEX-UI's source code was primarily written by me, [Squared](https://github.com/GitSquared). If you want to get in touch with me or find other projects I'm involved in, check out [my website](https://gaby.dev).

[PixelyIon](https://github.com/PixelyIon) helped me get started with Windows compatibility and offered some precious advice when I started to work on this project seriously.

[IceWolf](https://soundcloud.com/iamicewolf) composed the sound effects on v2.1.x and above. He makes really cool stuff, check out his music!

## Thanks
Of course, eDEX would never have existed if I hadn't stumbled upon the amazing work of [Seena](https://github.com/seenaburns) on [r/unixporn](https://reddit.com/r/unixporn).

This project uses a bunch of open-source libraries, frameworks and tools, see [the full dependency graph](https://github.com/GitSquared/edex-ui/network/dependencies).

I want to namely thank the developers behind [xterm.js](https://github.com/xtermjs/xterm.js), [systeminformation](https://github.com/sebhildebrandt/systeminformation) and [SmoothieCharts](https://github.com/joewalnes/smoothie).

Huge thanks to [Rob "Arscan" Scanlon](https://github.com/arscan) for making the fantastic [ENCOM Globe](https://github.com/arscan/encom-globe), also inspired by the TRON: Legacy movie, and distributing it freely. His work really puts the icing on the cake.

## Licensing

Licensed under the [GPLv3.0](https://github.com/GitSquared/edex-ui/blob/master/LICENSE).
