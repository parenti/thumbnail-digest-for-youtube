# Thumbnail Digest for YouTube

Zero-build Chrome extension (**Manifest V3**) that adds a **Summarize with Gemini** option to the YouTube three-dots (`⋮`) menu so you can preview short or detailed AI summaries without opening the video.

## Technical Overview Slides
- **English:** [Quick Summary for YouTube (BYOK) — Technical Overview](https://docs.google.com/presentation/d/1Gv0OlggTdeS280CG6HbThcZPxnY2hEhU2CAa65HMH6k/edit)
- **Português (PT-BR):** [Quick Summary for YouTube (BYOK) — Resumo Técnico](https://docs.google.com/presentation/d/1OhN5wa8vni6A3-vU5RqYOYgbciIrR8zyitxO287lZ6I/edit)

## Screenshots
| Three-dots Menu (Home) | Search Results |
| :---: | :---: |
| ![Home menu](assets/thumbnail-digest-yt-main-page.png) | ![Search results](assets/thumbnail-digest-yt-search-results.png) |

| Short Summary | Long Summary |
| :---: | :---: |
| ![Short summary](assets/thumbnail-digest-yt-short-summary.png) | ![Long summary](assets/thumbnail-digest-yt-long-summary.png) |

## Features
- **In-feed preview:** Works from YouTube video cards and watch pages (supports regular videos and Shorts; intentionally skips playlists, mixes, live streams, ads, upcoming premieres, posts, comments, and unplayable items).
- **Short & Long modes:** Defaults to a concise summary (<180 words) with an in-modal `[Short | Long]` toggle that reuses cached transcripts.
- **Live progress & SSE streaming:** Shows a progress bar (`20%` → `55%` → streaming) and renders inline Markdown (`###` headings, bold, italic, code, lists) safely via DOM nodes.
- **10 languages (`_locales/`):** `en`, `pt_BR`, `es`, `fr`, `de`, `ja`, `hi`, `ar`, `id`, `vi`, plus automatic caption fallback (`user language → English → any available track`).
- **Accessible UI (a11y):** `role="dialog"`, `aria-modal="true"`, `aria-busy`, focus trap (`Tab`/`Shift+Tab`), arrow-key `role="tablist"`, `Esc` / `×` close, and YouTube light/dark theme support.
- **Bring Your Own Key (BYOK):** Zero backend cost; users paste their own Gemini API key from Google AI Studio.

## Scope & Exclusions
- **Supported:** Public videos and Shorts across `https://www.youtube.com/*` on desktop Chrome (Home, Subscriptions, History, Search, Watch pages, and Channel pages).
- **Intentionally excluded:**
  - Mobile YouTube (`m.youtube.com` — Chrome extensions run on desktop only).
  - Playlists, automatic Mixes (`list=RD...`), live streams (`/live/` and active `LIVE` badges), upcoming premieres, ads/sponsored cards, channel cards, community posts, comments, and private/unlisted/unplayable videos.

## Architecture
```mermaid
flowchart LR
  YT["YouTube DOM (content.js)"] -->|"1. Fetch captions same-origin (ANDROID → IOS → WEB)"| YT
  YT -->|"2. Port message (URL + transcript + mode)"| SW["Service Worker (background.js)"]
  SW -->|"3. SSE stream (Interactions API)"| GEM["Google Gemini API"]
  GEM -->|"4. Chunks"| SW -->|"5. Stream to modal"| YT
```

## How CORS, Security & Reliability Are Guaranteed
- **No CORS errors:** `content.js` only performs same-origin fetches on `https://www.youtube.com` to extract public captions (`ANDROID` → `IOS` → `WEB` cascade). All requests to `https://generativelanguage.googleapis.com` run inside `background.js` (Manifest V3 Service Worker) using scoped `host_permissions`.
- **API key isolation:** `geminiApiKey` is stored in `chrome.storage.local` and read only by `background.js`—never exposed to YouTube's DOM or `localStorage`.
- **Safe rendering:** Gemini responses are rendered via `document.createElement` and `textContent` (never `innerHTML`).
- **Model fallback:** Uses `gemini-flash-lite-latest` → `gemini-flash-latest` → `gemini-pro-latest` on `HTTP 503`, and stops immediately on `HTTP 429` with a localized quota message.
- **Known constraint:** Works on **public** YouTube videos only (private or unlisted videos are not supported by the Gemini API).

## Estimated Token Usage (BYOK)
- **With captions (primary path):** Transcripts are capped at **18,000 characters** (~4,500 input tokens max; shorter 2–5 minute clips typically use ~1,000–2,000 input tokens). Short summaries output ~180–220 tokens; Long summaries output ~700–850 tokens.
- **Without captions (direct video fallback):** Gemini samples video at roughly **~100 tokens/second** (~6,000 tokens per minute of video) at default resolution. Google's free tier allows up to **8 hours of YouTube video per day**.

## How to Install & Use (Chrome)
1. Get a free Gemini API key in **Google AI Studio**: https://aistudio.google.com/apikey
2. Open `chrome://extensions` in Google Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `youtube-gemini-summarizer`.
4. Click the extension icon, paste your Gemini API key, and click **Save**.
5. Open `https://www.youtube.com`, click the three-dots (`⋮`) menu on any public video (or Short), and choose **Summarize with Gemini**.

## Running Unit Tests
Requires **Node.js 18+** (zero external `npm` dependencies):
```powershell
node --test test/utils.test.mjs
```

## Development Transparency
Built using an **AI-assisted engineering workflow** (Google Antigravity) with human architectural review, real-world latency/payload benchmarks, and automated `node:test` coverage (`100%` line/function coverage on `utils.js`). Key design decisions and challenges are documented in the Google Slides decks linked above, and project conventions for coding agents live in [AGENTS.md](AGENTS.md).

