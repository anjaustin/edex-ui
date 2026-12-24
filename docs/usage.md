# Using eDEX-UI

[Run from source](../README.md#starting-from-source) · [Shortcuts](#keyboard-shortcuts) · [Files](#browsing-and-editing-files) · [Settings](#changing-settings) · [Network](#reading-the-panels) · [Troubleshooting](#recovering-from-errors)

The middle panel is a real terminal. eDEX starts one shell when the terminal is ready for input. There are no spare shells, tabs or saved sessions to reconnect to. The scrolling boot sequence is [display text](../src/assets/misc/boot_log.txt); the shell starts afterwards.

**Reload UI** keeps the terminal, running program and scrollback. **Restart eDEX**, closing the window or losing the renderer ends the terminal session. Save your work in terminal programs first. eDEX can warn about unsaved changes in its own editor and Settings, but it cannot see unsaved buffers in a terminal program.

## Keyboard shortcuts

These are the defaults when the terminal has the keyboard. A dialog takes over both physical and on-screen input until you close it. Use **Tab** and **Shift+Tab** to move between controls and **Escape** to close the front dialog.

Held on-screen keys stop repeating when focus changes. Release and press again to type in the new field. In the terminal, the standard Backspace key sends DEL, **Ctrl+Backspace** sends Ctrl+H, and arrows follow the foreground program’s cursor-key mode.

| Keys | Action |
| --- | --- |
| Ctrl+Shift+C | Copy selected terminal text |
| Ctrl+Shift+V | Paste into the foreground program |
| Ctrl+Shift+S | Open Settings |
| Ctrl+Shift+K | Show configured shortcuts, including disabled entries |
| Ctrl+Shift+F | Search the displayed directory to insert a path |
| Ctrl+Shift+L | Switch between grid and list views |
| Ctrl+Shift+H | Show or hide dotfiles |
| Ctrl+Shift+P | Toggle password mode |
| Ctrl+Shift+F5 | Reload UI (also **Cmd+R** on macOS) |
| F11 | Toggle fullscreen when `allowWindowed` is enabled |

**Before typing a password**, press **Ctrl+Shift+P**. The keyboard dims and stops highlighting keys and playing typing feedback. Press it again to resume. This choice survives appearance changes and resets on launch. The program reading your input controls echo. Password mode cannot hide text that program prints or remove it from scrollback.

### Editing shortcuts

Use **Ctrl+Shift+K → Open Shortcuts File**. Edit the JSON array in `shortcuts.json`, save it, then choose **Reload UI**. For example, add this object to the array to bind another key to Settings:

```json
{"type": "app", "trigger": "Ctrl+Shift+O", "action": "SETTINGS", "enabled": true}
```

Combine `Ctrl`, `Alt` or `Shift` with a key. Physical shortcuts use the logical key for your OS layout, so K on Dvorak still means K. The first enabled match wins. See [the default bindings](../src/profile.js) for action names. Developer tools and the example `neofetch` shortcut start disabled.

Review `shell` shortcuts carefully. Their `action` goes straight to the foreground program; `linebreak: true` appends Enter. Old app shortcuts for opening and selecting tabs are ignored. eDEX leaves your file intact.

## Browsing and editing files

Click a folder, `..`, or **Disks** and a volume to browse. You can also focus an entry and press **Enter** or **Space**. Browsing never types a `cd` command. To change the shell’s directory, run `cd` at the prompt.

If a folder disappears, choose **Retry**, **Back** (when a previous location is available) or **Disks**. If the listing changes during Search, select a result again before inserting its path.

On Linux and macOS the panel follows changes to the shell’s working directory when available. A later directory change can take you back to the shell’s location. **FILESYSTEM (DETACHED)** means eDEX cannot read that location. Windows starts in this mode; you can still browse.

| To… | Do this |
| --- | --- |
| Edit text or view supported media and PDFs | Click a regular file. Profile files such as `settings.json` have their own controls. |
| Open with the system application | **Ctrl+click** the file. Check the path before confirming. |
| Insert a quoted path into the terminal | **Shift+click** an entry. A plain click on a symbolic link or special file shows a warning. |
| Find a path by name | Press **Ctrl+Shift+F**, type part of the name, select with the arrow keys, then press **Enter** or choose **Insert path**. Search covers the displayed directory and respects hidden dotfiles. |

Path insertion sends text immediately, without a trailing Enter. Check which program is reading input first. Quoting follows the configured shell, which may differ from the program at the prompt. eDEX refuses control characters and, for `cmd.exe`, paths containing `%`, `!` or `"`.

The editor accepts UTF-8 text up to 8 MiB. **Save to Disk** preserves consistent line endings. Use an external editor for mixed line endings, binary files, files with multiple hard links or filesystems without safe replacement support. On macOS, eDEX preserves Finder’s hidden flag and the `nodump` flag. It refuses to replace immutable files. If a save fails, [keep your draft](#recovering-from-errors) before closing.

## Finding your profile

**Ctrl+Shift+S → Open in External Editor** opens the active `settings.json`. Its parent is the profile directory. A fresh profile also uses this directory as the shell’s starting directory. The usual [Electron user data locations](https://www.electronjs.org/docs/latest/api/app#appgetpathname) are:

| System | Profile |
| --- | --- |
| Linux | `$XDG_CONFIG_HOME/eDEX-UI` or `~/.config/eDEX-UI` |
| macOS | `~/Library/Application Support/eDEX-UI` |
| Windows | `%APPDATA%\eDEX-UI` |

Before trying this fork with an older profile, close eDEX and back up that directory. It includes `settings.json`, `shortcuts.json`, `lastWindowState.json`, `themes/`, `keyboards/` and `fonts/`. Review any custom shell, arguments, environment, shortcuts and theme CSS before use. Keep the backup private.

To try a separate profile from source, give Electron an absolute path to a new directory you control, for example on macOS or Linux:

```sh
npm start -- --user-data-dir="$HOME/edex-trial"
```

This isolates eDEX settings. The shell still runs as you and can read your usual shell startup files.

## Changing settings

1. Open **Ctrl+Shift+S**, edit the fields and choose **Save to Disk**.
2. Check the status. If you edited a field during the save, **Newer settings are unsaved** means you need to save again.
3. Choose **Reload UI** for appearance, keyboard, clock, audio and file display changes. Use **Restart eDEX** for a new shell, initial directory, environment, display or window mode.

If you type while **Reload UI** is reading the profile, your draft stays open. When the settings file also changed, choose **Merge disk changes**. This fills untouched fields from disk and keeps your edits in fields that changed in both places. Review the fields named in the status message, then choose **Save to Disk**. Merging alone leaves the file untouched.

For example, to start in a window, set `allowWindowed` to `true` and `forceFullscreen` to `false`, save and restart. **F11** now switches modes. `keepGeometry` constrains the window to 16:9. With `forceFullscreen` and `allowWindowed` both enabled, eDEX remembers the fullscreen choice in `lastWindowState.json`. `monitor` starts at zero; **Automatic** selects the primary display.

`nointro` skips the boot animation and `nocursor` hides the pointer. The launch flags `--nointro` and `--nocursor` enable those options for that run. `npm start` always passes `--nointro`. Use `node test-support/run-smoke.cjs --intro` after bundling to exercise the animation with a test profile.

### Shell and environment

| Field | What to enter |
| --- | --- |
| `shell` | An executable name on the app’s `PATH` or a path to the executable. Put options in `shellArgs`. |
| `shellArgs` | A JSON array of strings, one per argument. Bash defaults to `["--login"]` on Linux and macOS. Windows defaults to `powershell.exe` with `[]`. Set `[]` explicitly for no arguments, especially when switching shells. |
| `cwd` | An existing absolute directory. Expand `~` yourself. In JSON, escape Windows backslashes, for example `"D:\\Work"`. |
| `env` | A JSON object of string values, for example `{"EDITOR":"vim"}`. These override the inherited app environment and terminal defaults. Values are stored in plain text. |

The app resolves the shell executable before applying `env`. If an executable is available only after your shell initializes, use its full path. The old `port` and `experimentalFeatures` fields have no effect.

### Customizing the interface

- **Theme and keyboard:** the defaults are `tron` and `en-US`. Copy a [theme](../src/assets/themes/tron.json) or [layout](../src/assets/kb_layouts/en-US.json) to the corresponding profile folder under a new `.json` name. Edit the copy, reload, then select it in Settings. Use the filename without `.json` in `settings.json`.
- **Preview:** click a theme or layout file in the profile’s **Filesystem** panel to try it. Previews can survive a reload. Use **Save to Disk** in Settings to keep the selection across restarts.
- **Fonts and CSS:** `termFontSize` defaults to 15; a theme’s `terminal.fontSize` takes precedence. A font named `Fira Mono` loads from `fonts/fira_mono.woff2`. Legacy United Sans display faces fall back to [Rajdhani](../src/assets/licenses/fonts.txt) unless you supply licensed copies. `injectCSS` can change or hide controls; see [tron-notype](../src/assets/themes/tron-notype.json).
- **Audio and clock:** `audio` controls interface sounds, `audioVolume` ranges from 0 to 1, and `disableFeedbackAudio` mutes typing and feedback effects. `clockHours` accepts 12 or 24.

eDEX adds missing bundled files on load and preserves existing copies. A damaged theme or layout can fall back to a bundled copy in memory. Repair the file in the profile to keep your changes.

## Reading the panels

Click **Top Processes** to open the sortable table. Click a heading to cycle through descending, ascending and default order. The task count and top five share a sample. On Apple silicon, `N/A` means the monitor cannot verify the reported CPU frequency.

`excludeThreadsFromToplist` groups rows only when the system monitor supplies thread group IDs. It has no effect on providers that already return one row per process.

**Network Status** selects an active IPv4 interface. `iface` lets you prefer one. **OFFLINE** means no suitable interface was found. **LOCAL** is expected with the default `onlineServices: false`; local traffic counters still work.

Enabling `onlineServices` permits two external checks:

- **PING** measures the TCP connect time to port 80 on `pingAddr` (default `1.1.1.1`). The panel checks every two seconds when available. A successful connection shows **ONLINE**.
- The public IP lookup requests `https://myexternalip.com/json` on the selected interface and refreshes at one-minute intervals. Changing the interface or its address can trigger a new lookup. The service sees your public IP.

**World View** uses local geolocation data. Supply a licensed `geoIPcache/GeoLite2-City.mmdb` under your profile and restart. eDEX does not download it. With that database, established peers can appear even with external probes off. Your own coordinates require a successful public IP lookup and a matching database entry; otherwise they can show **UNKNOWN**.

Enable `experimentalGlobeFeatures` to plot temporary markers for IPv4 addresses found in terminal output. eDEX batches lookups, skips duplicates and limits the number of markers. It skips these lookups entirely when the local database is missing.

These settings govern the panels. Programs you run in the shell have their own network access.

## Recovering from errors

| Symptom | What to do |
| --- | --- |
| eDEX could not start | Check the profile path shown after **Settings:** in the error. Correct `shell` and `cwd` in `settings.json` with an external editor, then launch again. |
| Defaults loaded after a warning | The original file is preserved. Correct the indicated JSON as UTF-8 and reload. Settings saves are blocked while `settings.json` is invalid. |
| **SHELL CLOSED** or a failed start in the terminal | Note the exit status or error. Correct the shell and its arguments if needed, save any open drafts and restart. A normal shell exit requests window close. Keeping a draft open does not restart the shell. |
| Reload or restart blocked | Finish pending saves. Save or explicitly discard edits in Settings and every open editor, then retry. |
| Changed on disk or a recovery path is shown | Copy your draft somewhere private first. Preserve the current file and any named recovery copy. Close the stale draft, reload Settings or reopen the file, then compare and merge. |

Settings and the editor check both the displaced file and the replacement. A competing write can make an edit briefly visible before rollback. Closing eDEX waits for these checks and any rollback to finish. If an edit remains unsaved, choose **Keep editing** to review it before closing. Another program can keep writing through an open file descriptor. Avoid editing the same file in two programs at once.

For a repeatable problem, see [reporting a problem](../CONTRIBUTING.md#reporting-a-problem). Keep private data and security details out of public reports.
