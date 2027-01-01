# FullSnap

FullSnap is a free, open-source browser extension that captures an entire webpage, then lets you edit it and save it as PNG, JPEG, or PDF. No account is required, and screenshots are never uploaded.

**[Add to Chrome](https://chromewebstore.google.com/detail/fullsnap/golaobaoibeebkmokajfbmhefbdmogmo)** · [Website](https://sidpro-hash.github.io/FullSnap/) · [Privacy policy](https://sidpro-hash.github.io/FullSnap/privacy.html)

![FullSnap result tab showing a captured page](docs/assets/result.png)

## Install

- **Chrome:** install from the [Chrome Web Store](https://chromewebstore.google.com/detail/fullsnap/golaobaoibeebkmokajfbmhefbdmogmo).
- **Edge:** open the same link in Edge and allow extensions from other stores when asked.
- **Firefox:** not listed yet. Until then, [build it from source](#build-from-source).

### Manual install for Chrome and Edge

Use this if the store page will not open on your network. On a work device, check that your company allows it.

1. Download [FullSnap-Chrome-Edge.zip](https://github.com/sidpro-hash/FullSnap/releases/latest/download/FullSnap-Chrome-Edge.zip). On the Releases page, do not choose "Source code", because that will not load.
2. Extract it and keep the `FullSnap` folder somewhere permanent, such as Documents.
3. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and choose the `FullSnap` folder.

Manual installs do not update themselves. To update, replace the `FullSnap` folder with the one from the new zip, then click the reload button on FullSnap's card. Do not click **Remove**, because that deletes your history and options.

## Features

- Capture the full page with one click or `Alt+Shift+P`
- Capture the visible area, a selected area, or the visible area after 3 seconds
- Keep sticky headers from repeating through the capture
- Download PNG, JPEG, or PDF, or copy to the clipboard
- Edit for free: crop, shapes, arrows, text, redact, pixelate, blur, stickers, URL/date, and padding
- Keep a local history of screenshots
- Choose the format, JPEG quality, PDF paper size, file names, and download folder

## How to use

1. Open the page you want to capture.
2. Click the FullSnap icon, or press `Alt+Shift+P`. Right-click the icon for the other capture modes.
3. Keep the page open while the icon shows the percentage done. To cancel, press `Esc` or click the icon again.
4. On the result tab, download, copy, or edit the capture.

FullSnap cannot capture browser pages such as `chrome://` and `about:`, extension stores, and some built-in PDF viewers.

## Editor

![FullSnap editor with annotations on a capture](docs/assets/editor.png)

Use **Redact** for passwords and other private information. Blur and Pixelate are for appearance, and may not hide text completely.

## Options

![FullSnap options for format, quality, PDF size, and file names](docs/assets/options.png)

## Privacy and permissions

FullSnap does not collect, sell, or transmit personal data. Screenshots and history stay on your device. If you use browser sync, your browser may sync your FullSnap options between your own devices.

| Permission | Why it is needed |
| --- | --- |
| `activeTab`, `scripting` | Capture the page you use FullSnap on |
| `contextMenus` | Show the capture modes when you right-click the icon |
| `storage` | Remember your options |
| `downloads` | Save screenshots |
| `clipboardWrite` | Copy screenshots |

## Build from source

You need [Node.js](https://nodejs.org/) 24 or newer.

```bash
npm ci
npm run build
```

**Chrome or Edge:** open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `dist/chrome`.

**Firefox (desktop):** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose `dist/firefox/manifest.json`. Firefox removes temporary add-ons when it restarts.

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks types |
| `npm test` | Runs the unit tests |
| `npm run verify` | Checks `dist/chrome` in real Chrome. Takes about two minutes |
| `npm run package` | Creates the store packages and manual-install zip in `store/` |

| Folder | Contents |
| --- | --- |
| `src/` | Extension code |
| `manifests/` | Chrome and Firefox manifests |
| `scripts/` | Build, packaging, and checks |
| `test/` | Unit tests |
| `docs/` | Website and privacy policy |

## Support

Report problems and suggest features in [Issues](https://github.com/sidpro-hash/FullSnap/issues). Please leave private information out of any screenshots you attach.

## License

Copyright (C) 2026-2027 Siddharth Gabu

FullSnap is free software under the [GNU General Public License v3.0](LICENSE). It comes with no warranty. If you distribute a modified version, you must share its source code under the same license.

The license does not cover the FullSnap name and logo. Please use a different name and icon for modified versions.
