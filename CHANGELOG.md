# Changelog

## [3.2.0] — 2026-12-02

### Added

- **Export DE Data (Multi-BU)** in the Command Palette now offers the searchable Data Extension list as well as manual key entry. The list comes from the first selected Business Unit; keys are not checked against the other selected BUs.

### Changed

- When a run ends, what did not work and what worked are shown as two separate notifications instead of one "finished" or "exited with code" message:
  - The error notification lists every import that had a problem, and the error that stopped the run.
  - The information notification lists every import that completed.
  - The bundled loader 4.2.0 provides the separate list of completed imports. An external workspace, PATH or custom `mcdata` CLI older than 4.2.0 shows the previous messages; a failed run then shows its error text.
- Adopt bundled [loader 4.2.0](https://github.com/JoernBerkefeld/sfmc-dataloader/releases/tag/v4.2.0) from loader 4.1.0 shipped in extension 3.1.0. Parser [5.0.0](https://github.com/JoernBerkefeld/csv-parser/releases/tag/v5.0.0) is unchanged; there are no intermediate loader releases.
- Imports check that every Data Extension key exists before backup and clear. A missing key is skipped and reported; the other imports of the same run still happen.
- Files that are not valid UTF-8 are rejected before anything is changed. The message explains how to get a correct file: export it again and do not open it in Excel before importing.
- These checks ship in the bundled fallback (default `bundled`, or `auto` when no external CLI is found). Workspace, PATH and custom CLIs are managed separately and must be upgraded to loader 4.2.0 to get them. The extension does not upgrade external installations.

### Fixed

- A request that finished with row errors is now reported as a problem, with the reason for each failed row.
- If an import fails after the old rows were already deleted by the clear, the message says so.
- Cross-BU imports handle a target or key that is named more than once only once.

## [3.1.0] — 2026-11-05

### Added

- Import explicitly selected plain `<key>.csv`, `<key>.tsv` and `<key>.json` files from Explorer, editor-tab and editor context menus with case-insensitive extensions. Dotted keys, percent escapes and `partN` segments remain literal: `Customer.List.TsV` targets `Customer.List`, and `Orders%2FItem.JSON` targets `Orders%2FItem`.

### Changed

- Adopt bundled [loader 4.1.0](https://github.com/JoernBerkefeld/sfmc-dataloader/releases/tag/v4.1.0) from loader 4.0.0 shipped in extension 3.0.0. Parser [5.0.0](https://github.com/JoernBerkefeld/csv-parser/releases/tag/v5.0.0) is unchanged; there are no intermediate loader releases. Existing cleanup/skipping defaults and Node.js `^22.22.2 || >=24.15.0` requirements are unchanged.
- Plain filenames require explicit file selection; automatic **By DE key** discovery and export naming still use `.mcdata` conventions. Legacy names retain decoding, timestamp and multipart interpretation first. Literal keys colliding with reserved `.mcdata` naming require re-keying; there is no override. Duplicate unnumbered files and mixed plain/legacy, runs or formats for one key are rejected before side effects, with clearer filename/selection diagnostics.
- JSON input accepts a nonempty row array or `{ "items": [...] }`; each row must be a non-null object, not an array or primitive. CSV, TSV and JSON file preflight now rejects any row whose one-row JSON `items` request envelope exceeds **5,500,000 UTF-8 bytes**, before backup, CLEAR or upload. This is a serialized body limit, not a source-file size or character limit; the 1 GiB file notice is separate. JSON parts are still parsed in full. Keep sources unchanged until completion: preflight is not a lock, transaction or rollback.
- These capabilities ship in the bundled fallback (default `bundled`, or `auto` when no external CLI is found). Workspace/PATH/custom CLI overrides remain independently managed and must be upgraded to loader 4.1.0 or a compatible version for expanded filenames and preflight checks. The extension does not upgrade external installations.

## [3.0.0] — 2026-10-29

### Breaking Changes

- Empty CSV/TSV record skipping is enabled by default on every import route. Existing explicit user/workspace `sfmcData.skipEmptyLines: false` settings remain unchanged and send `--no-skip-empty-lines`; enabled settings send `--skip-empty-lines`.

### Changed

- With bundled loader 4.0.0/parser 5.0.0, skipping includes delimiter-only and quoted-empty records as well as unquoted blank/whitespace-only lines. Quoted whitespace and populated multiline fields remain data. Automatic file cleanup independently removes only the contiguous suffix of exactly empty unnamed headers and final empty records across the logical multipart input, even when optional skipping is disabled. Named and interior unnamed columns remain; any nonempty padding cell, including whitespace, is rejected before backup, clear or upload. Source files remain unchanged.
- Physical column widths and strict quote validation still apply, including to delimiter-only/quoted-empty records at EOF; malformed records are not repaired by cleanup. With skipping disabled, trailing unquoted blank records can be trimmed, but malformed interior blanks still fail. Inputs with no retained data are rejected before side effects. Cleanup counts distinguish removed columns/trailing records from optionally skipped records and are reported once per logical source set; the same preflight policy drives counts, snapshots and uploads. Keep source files unchanged until import finishes; preflight is not a lock, transaction or rollback. JSON imports, API-to-API copies and exports gain no new cleanup behavior.
- Explicit file imports accept plain `<key>.csv`, including dotted keys and literal `part1` suffixes, without URI-decoding. Legacy `.mcdata` names keep their existing interpretation. Conflicting plain/legacy selections for the same target are rejected by the loader; automatic discovery and export naming remain unchanged. Plain TSV/JSON names are not added.
- Update the bundled fallback from loader 3.2.0/parser 4.3.0 in extension 2.2.0 to [loader 4.0.0](https://github.com/JoernBerkefeld/sfmc-dataloader/releases/tag/v4.0.0) with [parser 5.0.0](https://github.com/JoernBerkefeld/csv-parser/releases/tag/v5.0.0). There are no intermediate released versions in either dependency interval. Native ESM and the bundled CLI's Node.js `^22.22.2 || >=24.15.0` requirement are unchanged. Workspace/PATH/custom CLI overrides are independently managed and must support the new negative flag and input rules; this extension does not upgrade them.

## [2.2.0] — 2026-10-27

### Added

- Add project-scoped `sfmcData.jsonPretty` and `sfmcData.maxRowsPerFile` export settings across palette, context, and multi-BU routes.
- Offer searchable, multi-select DE lists with automatic cache loading for single-BU export/import and cross-BU API import; retain manual key entry.
- Identify concurrent runs with per-run output tags, START/END entries, project/BU context, independent cancellation, and an active-run status bar count.
- Show logical `⚡ mcdata` command previews with readable argument quoting instead of internal launcher paths, preserving credential masking and shell-free execution.

### Fixed

- Confirm every import against captured project/arguments using a native **Import Confirmation** dialog listing only distinct destination credential/BU keys in selected order, with **Continue** and **Cancel**. Require exact typed `CLEAR` in a separate row-deletion acknowledgement; dismissing safety prompts cancels the submitted import.
- Show exactly one run tag on START/END output entries while retaining tagged progress and outcome notifications.
- Show an informational **OK** notice, “Large imports can take a long time.”, before explicit-file imports when any file is 1 GiB or larger; dismissing this notice continues to the separate, cancellable import safeguards. Reject unreadable selections. Clarify that cancellation stops local execution but cannot undo or guarantee stopping remote work already accepted by Salesforce.
- Report malformed project and authentication JSON using filename-only errors without exposing JSON excerpts. Public project discovery does not parse authentication contents; operations requiring authentication still validate it.

### Dependencies

- Update bundled `sfmc-dataloader` from 3.1.1 to 3.2.0.

## [2.1.1] — 2026-10-25

### Fixed

- Preserve literal CLI arguments without shell interpretation, resolve Windows npm launchers on PATH correctly, and mask credential arguments in command displays.
- Cancel imports when confirmations are dismissed; preserve dotted/encoded DE keys and reject mixed or unsupported file selections.
- Resolve commands against their owning project, isolate resource settings and DE caches, and retain successful empty cache results.
- Report initialization and command outcomes accurately, cancel owned runs on shutdown, and bound retained progress-parser state.
- Keep Node/PATH probes asynchronous and bounded, and skip version discovery when telemetry is disabled.

### Changed

- Declare virtual and untrusted workspaces unsupported. Cancellation does not roll back submitted API work; Windows custom launchers that exit before their loader child remain a cancellation limitation.

### Dependencies

- Update bundled `sfmc-dataloader` from 3.1.0 to 3.1.1 for authentication diagnostic redaction, truthful async completion, and validation of explicit export-file selections.

## [2.1.0] — 2026-10-25

### Added

- Optional `sfmcData.skipEmptyLines` setting (default `false`) skips empty CSV/TSV records on all import routes without affecting exports or JSON imports.

### Fixed

- Keep import progress indeterminate when the CLI reports upload batches without a total, while preserving legacy upload and download totals.

### Dependencies

- Update bundled `sfmc-dataloader` from 3.0.0 to 3.1.0.

## [2.0.0] — 2026-10-14

### Breaking Changes

- Bundled row operations now require external Node.js `^22.22.2 || >=24.15.0` on `PATH`; Node 20 and 23 are no longer supported. Upgrade Node.js and restart VS Code/Cursor. Independently selected workspace, `PATH`, and custom executables retain their own requirements; the VS Code engine floor is unchanged.

### Fixed

- Check the external Node.js version before bundled execution, including the automatic fallback, and provide actionable guidance for missing or unsupported runtimes.
- Adapt the published CLI's asynchronous entry point to the relocatable CommonJS fallback bundle.

### Dependencies

- Update bundled `sfmc-dataloader` from 2.7.0 to 3.0.0 and its SDK from 3.2.2 to 4.0.2, retaining forward-compatible authentication scopes.

## [1.3.0] — 2026-09-09

### Changed

- Activation telemetry adds presence-only booleans for `xnerd.ampscript-language`, `esbenp.prettier-vscode`, `dbaeumer.vscode-eslint`, and `MarketingThibs.ampscriptsnippets`, while preserving the existing Markdown Preview signal. Discoverable but inactive extensions count as present; consent and transport are unchanged.

## [1.2.1] — 2026-08-23

### Changed

- **`command.failed` telemetry** now distinguishes `mcdataPrefixMissing` from `spawnError`, and may include a sanitized `errorName` / `errorCode` (Node spawn code or numeric exit code as a string). Never a raw message, stack, or path.

## [1.2.0] — 2026-08-22

### Added

- **Anonymous usage telemetry (opt-out via VS Code).** Added a small custom telemetry reporter that sends anonymous, PII-free usage events (extension activation with co-installed-extension booleans, mcdev/mcdata project flags, and `mcdata` source; command success/failure; resolved `mcdata` version) to a PostHog project hosted in the EU. It is gated **solely** by VS Code's global `telemetry.telemetryLevel` setting — set it to `off` and nothing is sent. The full event catalogue ships as `telemetry.json`. See the new **Telemetry** section in the README.

### Fixed

- **What's New panel** — Nested changelog lists now render as nested lists instead of a single flat list.

### Changed

- Pre-commit now runs **lint-staged** (ESLint `--fix` on staged JS/TS) and a **registry-only lockfile** check so `file:` / `link:` / `workspace:` lockfile entries cannot be committed.

### Dependencies

- Refresh eslint, eslint-plugin-jsdoc, prettier, lint-staged, globals, esbuild, `@vscode/vsce`, `@types/node`, and typescript-eslint to latest compatible versions. Held `@types/vscode` and `engines.vscode` at the Cursor VS Code cap (`^1.101.0`).
- Bump `eslint-plugin-unicorn` to `^73.0.0`.

## [1.1.0] — 2026-04-20

### Added

- **Refresh DE cache** — Load Data Extension names and customer keys for a credential and selected BUs into a **session-only** list (cleared when you restart VS Code). Use it before picking DEs from a list on export.
- **Export from a DE list** — After you choose credential and BU, pick **From DE list** (filterable) or **Enter DE keys manually**. If the list is empty, the extension can refresh the cache for that BU first.
- **Status bar shortcut** — A **mcdata** item on the status bar opens the SFMC Data output; the hover tooltip links to **Show Output** and **Settings**.
- **Show Output** — Command Palette entry to open the SFMC Data output channel.
- **Optional debug logging** — Setting **Create debug log** (`sfmcData.createDebugLog`) adds the same **`--debug`** flag the standalone CLI uses, so support-style traces are written under **`./logs/data/`** in your project. (Does not apply to **Refresh DE cache**, which does not shell out to `mcdata`.)
- **Clearer export progress** — The cancellable export notification can show **which batch** of the download you are on when the CLI reports paging.
- **See what ran** — The output channel shows the **`mcdata` command line** (including debug when enabled) so you can copy it for logs or support tickets.
- **Cancellation note** — If you cancel a run, the output channel records that you cancelled it.

### Changed

- **Bundled `mcdata`** — Shipped CLI is now built from **sfmc-dataloader 2.7.x**: large exports and imports stream instead of holding the whole file in memory, uploads use **smaller batches** so long jobs feel steadier and time out less often, and **connection / offline handling** is improved in the underlying SDK (no endless retry loop when there is no network).

## [1.0.0] — 2026-04-15

### Added

- **SFMC Data: Initialize Project** — Command Palette wizard that interactively runs `mcdata init`, creating `.mcdatarc.json` and `.mcdata-auth.json` for standalone use (no mcdev required).
- **mcdev project guard** — when both `.mcdevrc.json` and `.mcdev-auth.json` are present, the Initialize Project command now shows an error message directing users to manage credentials via mcdev instead of overwriting them.
- **mcdata overwrite confirmation** — when `.mcdatarc.json` or `.mcdata-auth.json` already exist, a modal warning asks the user to confirm before proceeding with initialization.
- **`ignoreFocusOut` on all input prompts** — input boxes for DE keys and credential details now stay visible when VS Code loses focus, preventing accidental dismissal while copying keys from another window.

### Changed

- Project discovery and credential reads generalized: the extension now supports both `.mcdevrc.json`/`.mcdev-auth.json` (mcdev projects) and `.mcdatarc.json`/`.mcdata-auth.json` (standalone mcdata projects). The mcdev config pair takes precedence when both are present.
- VSIX packaging uses `--no-dependencies` to prevent workspace `node_modules` from inflating the package (fixes local packaging producing multi-GB artifacts in monorepo setups).

### Fixed

- Export and import log lines now show **absolute paths in double-quotes** (e.g. `"C:\data\MyOrg\DEV\Contact.mcdata.csv"`) making them CTRL+clickable in VS Code's integrated terminal.
- Upsert on a Data Extension without a primary key (HTTP 400) now surfaces the human-readable SFMC `resultMessages` instead of a raw stack trace.
- Error output no longer prints stack traces — only the human-readable error message is shown; exit code 1 is still set for CI.

### Dependencies

- Bump bundled `sfmc-dataloader` from 2.4.2 to 2.5.0 (standalone `mcdata init`, guard checks, absolute path output, readable 400 errors, no-stack-trace error handling).
