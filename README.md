# ezad

A minimal ad blocker for Chrome, plus its website.

- `extension/` — the Chrome extension (Manifest V3, declarativeNetRequest)
- `index.html` — the ezad website (static, deployable on Vercel as-is)
- `public/ezad-extension.zip` — packaged extension the website offers for download
- `public/logo.png` — logo

## Deploy the website on Vercel

1. Import this repository in Vercel (Add New → Project → import `ezad`).
2. Framework preset: **Other**. Leave the defaults — `vercel.json` runs `node scripts/build.mjs` to generate the logo, icons, and extension zip.
3. Deploy. Every push to `main` redeploys automatically.

## Install the extension

1. Download `ezad-extension.zip` from the website and unzip it.
2. Open `chrome://extensions`, enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped `extension` folder.
4. Pin ezad from the puzzle-piece menu. Click its icon to toggle blocking.

## How it works

- `extension/rules.json` blocks known ad/tracker domains via declarativeNetRequest.
- `extension/content.css` hides leftover ad containers.
- The popup toggles the ruleset on/off (stored in `chrome.storage.local`).

MIT License.
