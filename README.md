<p align="center">
  <br>
  <img alt="eDEX-UI" src="media/logo.png">
  <br><br>
  <a href="#starting-from-source">Run from source</a> · <a href="docs/usage.md">User guide</a> · <a href="CONTRIBUTING.md">Contributing</a> · <a href="docs/packaging.md">Packaging</a> · <a href="LICENSE">GPLv3</a>
</p>

eDEX-UI is a fullscreen, cross-platform terminal emulator and system monitor that looks and feels like a sci-fi computer interface.

**Development build:** the [`main` branch of this fork](https://github.com/anjaustin/edex-ui/tree/main) continues Gabriel Saillard’s [archived project](https://github.com/GitSquared/edex-ui/releases/tag/v2.2.8). It runs one visible shell, with a file browser, a touch keyboard and live system panels. There is no approved binary release or update feed for this fork.

## Starting from source

Use Git, Node.js **22.24.0** (the version used in CI) and its bundled npm. Keep install scripts enabled. Linux needs Python 3, `make` and a C++ compiler for `node-pty`. macOS and Windows use prebuilt binaries.

```sh
git clone --branch main https://github.com/anjaustin/edex-ui.git
cd edex-ui
npm ci
npm test
npm run smoke
```

The smoke test needs a graphical session. It bundles the interface, runs Electron with a temporary profile and closes after checking the shell, panels and file browser. The first launch may download Electron. See [testing on headless Linux](CONTRIBUTING.md#running-the-tests) for Xvfb.

**Back up your [eDEX profile](docs/usage.md#finding-your-profile) or try a separate one first.** The following command uses your normal profile, skips the boot animation and starts a real shell with your account’s permissions:

```sh
npm start
```

Press **Ctrl+Shift+S** for Settings or **Ctrl+Shift+K** for shortcuts. To quit, finish your work and type `exit` at the shell prompt. **Reload UI** keeps the running program and scrollback. **Restart eDEX** ends the shell.

## Features

- A color terminal with mouse input and support for `curses` applications.
- [Filesystem](docs/usage.md#browsing-and-editing-files) with a text editor, file search and local PDF, image, audio and video viewers. Browsing folders leaves the shell prompt alone.
- [System and network panels](docs/usage.md#reading-the-panels) with CPU, memory, swap, sortable processes, transfer rates and FLYNNCOMM Globe. External probes are off by default.
- [Themes, fonts and on-screen keyboard layouts](docs/usage.md#customizing-the-interface), touch input, optional sound effects and a [password mode](docs/usage.md#keyboard-shortcuts).

## Screenshots

The screenshots and [video demo](https://youtu.be/BGeY1rK19zA) show the original eDEX-UI 2.2 series. The current interface has one terminal and no shell tabs.

<a href="https://youtu.be/BGeY1rK19zA">
  <img align="right" width="400" alt="Original eDEX-UI demo on YouTube" src="media/youtube-demo-teaser.gif">
</a>

Heavily inspired by the [TRON Legacy movie effects](https://web.archive.org/web/20170511000410/http://jtnimoy.com/blogs/projects/14881671) (especially the [Board Room sequence](https://gmunk.com/TRON-Board-Room)), the eDEX-UI project was originally meant to be *"[DEX-UI](https://github.com/seenaburns/dex-ui) with less « art » and more « distributable software »"*.

The aim was to bring science-fiction interfaces to everyday computing, right down to the sound effects.

It might or might not be a joke taken too seriously.

<br clear="right">

![Default screenshot](media/screenshot_default.png)

_[neofetch](https://github.com/dylanaraps/neofetch) on eDEX-UI 2.2 with the default "tron" theme & QWERTY keyboard_

![Blade screenshot](media/screenshot_blade.png)

_Checking out available themes in the profile directory with [`ranger`](https://github.com/ranger/ranger) on eDEX-UI 2.2 with the "blade" theme_

![Disrupted screenshot](media/screenshot_disrupted.png)

_[cmatrix](https://github.com/abishekvashok/cmatrix) on eDEX-UI 2.2 with the experimental "tron-disrupted" theme, and the user-contributed DVORAK keyboard_

![Horizon screenshot](media/screenshot_horizon.png)

_Editing eDEX-UI source code with `nvim` on eDEX-UI 2.2 with the custom [`horizon-full`](https://github.com/GitSquared/horizon-edex-theme) theme_

## Q&A

### How do I get it?

[Run from source](#starting-from-source) or [build a local installer](docs/packaging.md) for testing. Publishing is disabled.

### I have a problem!

Start with [startup and save recovery](docs/usage.md#recovering-from-errors). For a reproducible bug, see [reporting a problem](CONTRIBUTING.md#reporting-a-problem). Keep vulnerability details private and follow the [security policy](SECURITY.md).

### Can I hide the keyboard or filesystem?

Choose `tron-notype` to hide the keyboard or `tron-fulltype` to hide the filesystem. In Settings, choose **Save to Disk**, then **Reload UI**.

### Why does the file browser say "DETACHED"?

The browser cannot currently follow the shell’s working directory. This is normal on Windows. You can still [browse independently or insert a path](docs/usage.md#browsing-and-editing-files).

### Can this run on a Raspberry Pi / ARM device?

The build workflow targets Linux arm64. Raspberry Pi hardware needs separate testing.

### Is this repo actively maintained?

The original project was archived in 2021. Work on this fork is in development. See the [security policy](SECURITY.md) for reporting guidance.

### How was it made?

Read [Gabriel’s account of building the original project](https://github.com/GitSquared/edex-ui/issues/272) and the [guide to this fork’s code](CONTRIBUTING.md#where-the-code-lives).

<img width="220" alt="" src="https://78.media.tumblr.com/35d4ef4447e0112f776b629bffd99188/tumblr_mk4gf8zvyC1s567uwo1_500.gif" />

## Sponsor

The original project featured [Bytes by UI.dev](https://ui.dev/bytes/?r=gabriel).

[![Bytes by UI.dev](media/sponsor-uidev-bytes.jpg)](https://ui.dev/bytes/?r=gabriel)

## Featured in...

From Gabriel’s original list of project coverage:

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

`npm run smoke -- --themes --video` exercises the bundled themes, keyboards and video player. See [Contributing](CONTRIBUTING.md) for focused checks, icon generation and the [macOS measurements](test-support/sampling.md).

### Local settings

Use **Ctrl+Shift+S** → **Open in External Editor** to find `settings.json`. The [user guide](docs/usage.md) covers shell arguments, shortcuts, appearance, network access and recovery.

### Building

`npm run build` creates a local build under `dist/builds/`. Use the directory printed after **Verified build**. See [Packaging](docs/packaging.md) for target commands and checks on the archive, executable and installer.

## Credits

[Gabriel “Squared” Saillard](https://github.com/GitSquared) created eDEX-UI and wrote most of the original code. See [his website](https://gaby.dev) for his other projects.

[PixelyIon](https://github.com/PixelyIon) helped Gabriel get started with Windows compatibility and offered early advice on the project.

[IceWolf](https://soundcloud.com/iamicewolf) composed the sound effects from v2.1.x onwards. Check out his music!

## Thanks

The project began when Gabriel came across [Seena’s](https://github.com/seenaburns) work on [r/unixporn](https://reddit.com/r/unixporn).

Thanks to the developers behind [xterm.js](https://github.com/xtermjs/xterm.js), [systeminformation](https://github.com/sebhildebrandt/systeminformation) and [SmoothieCharts](https://github.com/joewalnes/smoothie). The [lockfile](package-lock.json) records the dependencies for this fork.

Huge thanks to [Rob "Arscan" Scanlon](https://github.com/arscan) for creating and sharing his TRON: Legacy-inspired globe. [FLYNNCOMM Globe](src/assets/vendor/flynncomm-globe.js) is eDEX-UI’s fork of his work and powers the World View panel.

## Licensing

Licensed under the [GPLv3.0](LICENSE). See the [font credits](src/assets/licenses/fonts.txt), [globe licenses](src/assets/licenses/globe.txt) and [icon notices](src/assets/icons/NOTICES.txt). Bundling generates `src/dist/NOTICES.txt` from the browser dependencies.
