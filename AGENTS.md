# Agent Guidelines — Quick Summary for YouTube (BYOK)

## Architecture & Constraints
- **Zero build, zero external dependencies:** Keep pure Manifest V3 (`manifest.json`), vanilla JS/CSS, and native `node:test`.
- **Safe DOM rendering:** Never use `innerHTML` with AI output or external strings; render via `document.createElement` / `textContent` using `YgsUtils.parseInlineMarkdown`.
- **CORS & origin boundaries:** Same-origin YouTube caption extraction runs in `content.js` (`ANDROID` → `IOS` → `WEB` cascade). All `generativelanguage.googleapis.com` calls run in `background.js` using the user's `chrome.storage.local` key.
- **i18n parity:** Keep all 10 locales in `_locales/` (`en`, `pt_BR`, `es`, `fr`, `de`, `ja`, `hi`, `ar`, `id`, `vi`) synchronized with identical keys.

## Verification
Run unit tests after any edit to `utils.js`, `manifest.json`, or `_locales/`:
```powershell
node --test --experimental-test-coverage test/utils.test.mjs
```
