# Curate Browser Extension (Chrome Manifest V3)

## Build

From the repository root:

```bash
pnpm build
```

This bundles the background service worker, content script, popup UI, and `manifest.json` into `apps/browser/dist/`.

## Install in Chrome

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `apps/browser/dist` directory.
5. Pin **Curate** to your browser toolbar and navigate to Reddit, YouTube, or Threads.

## Connecting the Dashboard

Click **Open Dashboard** inside the Curate popup to open the local dashboard with the extension ID automatically attached (`?extensionId=<id>`), or copy the extension ID from `chrome://extensions` into the dashboard's connection banner.
