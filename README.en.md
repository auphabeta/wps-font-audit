# WPS Font Audit · macOS and Windows

**Find inconsistent fonts in WPS Writer, locate the text, and consolidate fonts already used in your document.**

[中文说明](README.md) · [Download preview ZIPs](https://github.com/auphabeta/wps-font-audit/releases/tag/v0.5.0-beta.9) · [Report an issue](https://github.com/auphabeta/wps-font-audit/issues/new/choose)

![Illustrated workflow using fictional data, not a screenshot: inspect font distribution, locate text, and replace a font.](docs/assets/overview.svg)

## What it does

- Lists fonts, character counts, shares, and text locations in the document body.
- Locates matching text from an embedded WPS task pane.
- Highlights multiple fonts in different colors and restores original highlight colors.
- Replaces a selected font with another font already found in the document.
- Shows staged replacement progress, elapsed time, and an approximate remaining time for the writing phase.
- Updates statistics after a successful replacement without scanning the entire document again.
- Exports a CSV font inventory.
- Audits size, character formatting, paragraphs, spacing, page setup, sections, page number fields and document metadata.
- Compares selected attributes against manually entered standards; unspecified items remain informational.
- Exports offline HTML reports with privacy options and print-to-PDF support.
- Lists enabled audit categories only; first-time defaults enable font inspection.

Useful when text pasted from multiple sources introduces inconsistent fonts into reports, proposals, or academic documents.

## Install

1. Install and launch WPS Office for Mac once. Save your documents and quit WPS completely.
2. Download the **macos.zip** asset from the [latest release](https://github.com/auphabeta/wps-font-audit/releases/tag/v0.5.0-beta.9), rather than GitHub's generated source archive.
3. Extract the entire ZIP and run `install.command`. Do not move that file out of the package.
4. Restart WPS Writer and open the **字体审计** ribbon tab.

The distribution installer needs neither Node.js nor npm. It installs for the current user. The package is **unsigned and not notarized**; follow [Apple's instructions](https://support.apple.com/102445) if you decide to allow a trusted download. Do not disable system security protections.

If installation fails, the entry script records output and the exit code in `install.log`. Redact personal paths before attaching it to an issue. Installation failures on another Mac are still being investigated.

## Beta status and limits

The preview targets **WPS Writer on macOS and Windows**. macOS validation passed 84 tests, with one Windows-only test skipped. Native Windows PowerShell 5.1 CI passed 80 tests, including installer rollback, with five Mac-only tests skipped; neither run had failures. A user reported successful Windows installation. This does not establish full Windows WPS feature compatibility. Native font replacement, expanded audits and compatibility across WPS versions need more validation. Intel Macs have not been validated.

Font scanning/replacement covers the document body. New audits separately read headers/footers, comments and metadata; floating text boxes, footnotes and endnotes remain outside body-format scanning. Spreadsheet/presentation scan interfaces remain experimental and do not support font replacement. This is not a missing-font, font-license, or embedded-font extraction tool.

**Use a copy first.** Highlighting changes document formatting: clear temporary marks before saving and avoid editing while marks are active. Font replacement can change pagination. Only the latest replacement backup for each document is retained; subsequent text or font edits can prevent safe restoration.

The add-in does not actively upload document text. Recovery records are stored locally. WPS cloud synchronization depends on your WPS settings.

## Update, uninstall, and contribute

Run the new package's `install.command` with WPS closed to update. To uninstall, clear temporary marks, quit WPS, and run `uninstall.command`; installation files and backups are retained.

Please [report compatibility issues](https://github.com/auphabeta/wps-font-audit/issues/new/choose) with macOS, chip, WPS version, and minimal reproduction steps. Do not upload confidential documents. See [contribution notes](CONTRIBUTING.md) and [development documentation](docs/development.md).

If it helps your workflow, a Star makes it easier to find future updates.

Source is public; no open-source license has been specified yet. This is an independent tool, not affiliated with WPS or Kingsoft.


### Windows preview

A separate Windows ZIP contains `install.cmd`, `uninstall.cmd`, `diagnose.cmd`, and a standalone Windows PowerShell 5.1 installer. It uses the signed-in user's `%APPDATA%\kingsoft\wps\jsaddons`, preserves other add-ins, backs up registrations and rolls back failed updates. No Node.js or debug server is required. The launcher specifies RemoteSigned for its child PowerShell process only; it does not persist policy changes, terminate WPS or modify OEM/security settings. Group Policy still takes precedence, and downloaded unsigned scripts may require a manual trust decision.

Build with `npm run package:win` on macOS or Windows. Windows WPS compatibility and UI still require native validation. See [Windows installation guide (Chinese)](docs/distribution-windows.md).

## Source preview: v0.5.0-beta.9

The source preview adds role-based paragraph/table review, reusable JSON company templates, and explicit repair previews with property backups, undo and rescan. Suspected headings require confirmation; complex objects remain manual. Report export now uses native HTML file saving with readback verification and suffix compatibility. The Mac package includes `reinstall.command` for package validation, unregistering and reinstalling in sequence.

Local regression: 114 passed, one Windows-specific test skipped. New WPS host workflows still require native acceptance testing on both platforms. Both platform ZIPs are available in the v0.5.0-beta.9 prerelease; build both current packages with `npm run package:all` on macOS.

## Source preview: v0.6.0-beta.1

Adds configurable table and image alignment audits, recoverable problem highlighting, selected/bulk format repair previews, compact settings, deterministic project rules and a sample template based on the supplied clause 10.2. Identity terms and native TOC objects can be checked locally; cover pages, possible contact details and image content use explicit manual review queues. Automatic OCR, pixel-color and logo recognition are not implemented. The optional page limit covers the current whole document and is off in the sample template until enabled.

Local regression: 153 passed, six platform/environment tests skipped. New WPS host workflows still require native acceptance testing. Published release assets remain at their previously released versions; the current offline ZIPs can be built with `npm run package:all` on macOS.
