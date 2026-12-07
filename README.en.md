# WPS Font Audit for macOS

**Find inconsistent fonts in WPS Writer, locate the text, and consolidate fonts already used in your document.**

[中文说明](README.md) · [Download Mac ZIP](https://github.com/auphabeta/wps-font-audit/releases/latest) · [Report an issue](https://github.com/auphabeta/wps-font-audit/issues/new/choose)

![Illustrated workflow using fictional data, not a screenshot: inspect font distribution, locate text, and replace a font.](docs/assets/overview.svg)

## What it does

- Lists fonts, character counts, shares, and text locations in the document body.
- Locates matching text from an embedded WPS task pane.
- Highlights multiple fonts in different colors and restores original highlight colors.
- Replaces a selected font with another font already found in the document.
- Shows staged replacement progress, elapsed time, and an approximate remaining time for the writing phase.
- Updates statistics after a successful replacement without scanning the entire document again.
- Exports a CSV font inventory.

Useful when text pasted from multiple sources introduces inconsistent fonts into reports, proposals, or academic documents.

## Install

1. Install and launch WPS Office for Mac once. Save your documents and quit WPS completely.
2. Download the **macos.zip** asset from the [latest release](https://github.com/auphabeta/wps-font-audit/releases/latest), rather than GitHub's generated source archive.
3. Extract the entire ZIP and run `install.command`. Do not move that file out of the package.
4. Restart WPS Writer and open the **字体审计** ribbon tab.

The distribution installer needs neither Node.js nor npm. It installs for the current user. The package is **unsigned and not notarized**; follow [Apple's instructions](https://support.apple.com/102445) if you decide to allow a trusted download. Do not disable system security protections.

If installation fails, the entry script records output and the exit code in `install.log`. Redact personal paths before attaching it to an issue. Installation failures on another Mac are still being investigated.

## Beta status and limits

The primary target is **WPS Writer on macOS**. The repository currently has 42 automated tests. Scanning, navigation, and highlight restoration have Mac test records; native font replacement and compatibility across WPS versions need more validation. Intel Macs have not been validated. No Windows installer is provided.

Only the document body is covered; headers, footers, floating text boxes, and comments are excluded. Spreadsheet/presentation scan interfaces remain experimental and do not support font replacement. This is not a missing-font, font-license, or embedded-font extraction tool.

**Use a copy first.** Highlighting changes document formatting: clear temporary marks before saving and avoid editing while marks are active. Font replacement can change pagination. Only the latest replacement backup for each document is retained; subsequent text or font edits can prevent safe restoration.

The add-in does not actively upload document text. Recovery records are stored locally. WPS cloud synchronization depends on your WPS settings.

## Update, uninstall, and contribute

Run the new package's `install.command` with WPS closed to update. To uninstall, clear temporary marks, quit WPS, and run `uninstall.command`; installation files and backups are retained.

Please [report compatibility issues](https://github.com/auphabeta/wps-font-audit/issues/new/choose) with macOS, chip, WPS version, and minimal reproduction steps. Do not upload confidential documents. See [contribution notes](CONTRIBUTING.md) and [development documentation](docs/development.md).

If it helps your workflow, a Star makes it easier to find future updates.

Source is public; no open-source license has been specified yet. This is an independent tool, not affiliated with WPS or Kingsoft.
