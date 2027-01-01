# Building FullSnap for Firefox review

This is the source used to build the FullSnap add-on uploaded to addons.mozilla.org. It is licensed under GPL-3.0.

## Build environment used

- Windows 11
- Node.js 24.22.1
- npm 10.8.0

Mozilla reviewers may use the default AMO environment (Ubuntu 24.04, Node 24). Node 24 and npm 10 or newer are sufficient.

Install Node.js from https://nodejs.org/ if needed.

## Build

From the root of the source:

```bash
npm ci
npm run build:firefox
```

The Firefox add-on is written to `dist/firefox`. Compare that folder with the uploaded add-on package.

`npm ci` uses `package-lock.json`. The build uses Vite, TypeScript, and the scripts in `scripts/`.
