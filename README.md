# OCI Cloudshell Desktop

Unofficial Electron desktop wrapper for Oracle Cloud Infrastructure Cloud Shell.
It renders the terminal in a Nerd Font and gives it the whole window.

This project is not affiliated with, sponsored by, or endorsed by Oracle.
Oracle, OCI, and Cloud Shell are trademarks of Oracle Corporation.

## Requirements

- macOS on Apple Silicon, Windows 10/11 x64, or a modern glibc-based Linux x86-64 distribution
- [Nerd Font](https://www.nerdfonts.com/)

**Recommendation:** Install a Nerd Font before first launch. Cloud Shell uses
patched icon glyphs that standard monospace fonts may not include.

macOS: install a Nerd Font using Homebrew or the official Nerd Fonts downloads.

Windows and Linux: install a **Nerd Font** from the official downloads, then
restart the app.

The app uses ordinary HTTPS through the system proxy and trust store. It does
not disable TLS verification or bypass proxies.

## Install

### macOS

Personal Homebrew tap:

```sh
brew install --cask Soooda/tap/oci-cloudshell-desktop
```

The Apple Silicon DMG is also available from the
[v0.2.1 release](https://github.com/Soooda/oci-cloudshell-desktop/releases/tag/v0.2.1).

### Windows

Download and run
[`oci-cloudshell-desktop-0.2.1-windows-x64.exe`](https://github.com/Soooda/oci-cloudshell-desktop/releases/download/v0.2.1/oci-cloudshell-desktop-0.2.1-windows-x64.exe).
The NSIS installer is per-user and does not require administrator privileges.

This build is unsigned, so Windows SmartScreen may warn on first launch.

### Linux

Download
[`oci-cloudshell-desktop-0.2.1-linux-x64.AppImage`](https://github.com/Soooda/oci-cloudshell-desktop/releases/download/v0.2.1/oci-cloudshell-desktop-0.2.1-linux-x64.AppImage),
then run:

```sh
chmod +x oci-cloudshell-desktop-0.2.1-linux-x64.AppImage
./oci-cloudshell-desktop-0.2.1-linux-x64.AppImage
```

Ubuntu 22.04 and 24.04 are the documented smoke-test targets. The app refuses to
run with `--no-sandbox`; Electron's sandbox normally requires unprivileged user
namespaces or a distribution-supported sandbox configuration.

### Checksums

Download [`SHA256SUMS`](https://github.com/Soooda/oci-cloudshell-desktop/releases/download/v0.2.1/SHA256SUMS)
from the same release and verify the downloaded artifact before installing it.

## Development

```sh
npm install          # also downloads the Electron binary (install-electron)
npm start
ELECTRON_ENABLE_LOGGING=1 npm start   # shows "[oci-app] ... font faces" per frame
npm run check                       # syntax checks + unit tests
```

## Build

```sh
npm run package:mac    # unpacked .app under dist/mac-arm64/
npm run dist:mac       # .app and .dmg under dist/
npm run package:win    # unpacked Windows x64 app
npm run dist:win       # Windows x64 NSIS installer
npm run package:linux  # unpacked Linux x64 app
npm run dist:linux     # Linux x64 AppImage
```

Build each release artifact on its native platform where possible. Local macOS
builds are ad-hoc signed; Windows builds are unsigned. Public distribution should
use Developer ID signing/notarization and Authenticode signing when available.

## Settings

The bundled `config.json` contains defaults. On first launch, the app creates a
writable copy under Electron's per-user application-data directory:

| Platform | Writable settings |
|----------|-------------------|
| macOS | `~/Library/Application Support/OCI Cloudshell Desktop/config.json` |
| Windows | `%APPDATA%\OCI Cloudshell Desktop\config.json` |
| Linux | `$XDG_CONFIG_HOME/OCI Cloudshell Desktop/config.json` or `~/.config/OCI Cloudshell Desktop/config.json` |

Use **Settings > Open Config…** (`Cmd+,` on macOS, `Ctrl+,` elsewhere) to edit it.
**Reload Config** validates the file and returns to Console Home. **Reset Config…**
restores bundled defaults without deleting your zoom, Terminal Only state, or
login session.

`config.json` keys:

- `region`: optional OCI region identifier such as `ap-tokyo-1`. Blank means
  unpinned, so OCI uses the tenancy home region.
- `allowedHostSuffixes`: main-frame navigation outside these opens in your
  default browser. Add your IdP's domain here if sign-in is federated.
- `fontFamily`: xterm font family; uses the app’s bundled Nerd Font mapping by default.
- `autoClick`: CSS selectors clicked once per page load, in whichever frame they
  appear. Empty by default.
- `autoClickTimeoutMs`: how long auto-click waits for selectors to appear.
- `defaultZoomLevel`: Chromium zoom level target for `Cmd/Ctrl+0`; `1.5` is about 131%.

## Files

| File | Purpose |
|------|---------|
| `src/main.js` | Main process, session hardening, navigation policy, settings, shortcuts, menu, window |
| `src/platform.js` | Pure platform, shortcut, user-agent, and sandbox helpers |
| `src/menu.js` | Pure cross-platform menu template |
| `src/config.js` | Pure configuration validation and Cloud Shell URL construction |
| `src/preload.js` | Sandboxed preload for the top frame and all iframes |
| `fonts.css` | Maps xterm’s `SFMono-Regular` to the bundled Nerd Font |
| `layout.css` | Built-in Terminal Only rules |
| `custom.css` | Optional user CSS tweaks; `Cmd/Ctrl+R` to apply |
| `config.json` | Bundled default application settings |
| `assets/icon.png` | Generated application icon used by packaging |
| `electron-builder.yml` | macOS, Windows, and Linux packaging configuration |

## Keys

Use Command on macOS and Control on Windows/Linux unless stated otherwise.

- `Cmd/Ctrl+Shift+Enter`: toggle Terminal Only
- `Ctrl+Cmd+F` on macOS; `F11` on Windows/Linux: native full screen
- `Cmd/Ctrl+=` / `Cmd/Ctrl+-`: zoom; `Cmd/Ctrl+0`: default size
- `Cmd/Ctrl+Shift+H`: Console Home
- `Cmd/Ctrl+,`: open settings
- `Cmd/Ctrl+Shift+D`: dump layout information to the per-user application-data directory
- View > Toggle Developer Tools: inspect selectors for `custom.css` / `autoClick`

## Security

`contextIsolation`, `sandbox`, and `webSecurity` are enabled; Node integration is
disabled in every frame. The preload exposes nothing to Oracle pages. The
session is stored in the `persist:oci` partition under the application-data
directory. No credentials are stored. Permissions are limited to clipboard and
fullscreen for allowed Oracle origins.

## License

MIT. See [LICENSE](LICENSE).
