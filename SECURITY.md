# Security policy for anjaustin/edex-ui

This fork is in development. It has no supported binary release or confirmed private reporting address. The archived project's support commitments and contact details apply only to that project.

## Reporting a vulnerability

Please keep vulnerability details, reproduction files, logs and credentials private. If you received a build from someone, ask that distributor for a confidential reporting channel before sharing details. GitHub private vulnerability reporting is currently disabled on this fork. Check the [repository security page](https://github.com/anjaustin/edex-ui/security) for changes and wait for a verified channel. Do not post sensitive details in issues, discussions or pull requests.

Once a private channel is available, include the affected commit, OS and architecture, impact and minimal steps using synthetic data. For local builds, the [`verified.json` record](docs/packaging.md#identifying-a-build) identifies the source and target. Remove secrets, personal paths and identifying system data even from a private report.

Before public distribution, the maintainers must designate a monitored private channel and identify the versions they will support.

## Using development builds

- The renderer is sandboxed. The shell runs with your account’s permissions. Review `shell`, `shellArgs`, `env` and shell shortcuts before importing a profile. Settings are plain text. Custom themes can inject CSS and change what you see.
- Treat paste and path insertion as input to the foreground program. [Password mode](docs/usage.md#keyboard-shortcuts) suppresses keyboard feedback; the program controls terminal echo.
- [External panel checks](docs/usage.md#reading-the-panels) are opt-in. This preference places no network restrictions on commands you run.
- A [build record](docs/packaging.md#identifying-a-build) helps detect stale or changed files. Only run builds and verification scripts from sources you trust.
