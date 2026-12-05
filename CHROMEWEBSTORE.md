# Chrome Web Store Submission Guide

**Extension Name:** Thumbnail Digest for YouTube  
**Version:** 1.0.0  
**Last Updated:** 2026-12-05

---

## 1. Store Listing Copy (Ready to Paste)

**Short Description (max 132 chars):**
> Preview short or detailed AI summaries of public YouTube videos right from the three-dots menu using your own Gemini API key.

**Detailed Description:**
> Save time before clicking into long videos. Quick Summary for YouTube adds a **Summarize with Gemini** option directly to the three-dots (`⋮`) menu on YouTube video cards and watch pages.
>
> **Key Features:**
> - **Preview without opening the video:** Get a concise summary in seconds before deciding to watch.
> - **Short or Long mode:** Start with a quick overview (<180 words), or switch to a detailed breakdown inside the modal.
> - **Clean & Accessible:** Supports keyboard navigation, screen readers, light/dark YouTube themes, and 10 languages.
> - **Zero Cost / Bring Your Own Key (BYOK):** Paste your own free Gemini API key from Google AI Studio in the extension settings. Your key stays locally in your browser.
>
> *Note: Works on public YouTube videos. Requires your own Gemini API key.*

---

## 2. Permissions Justification (Dashboard)

- **Single Purpose:**
  > Summarizes public YouTube videos on demand from the three-dots menu using the user's own Gemini API key.
- **`storage`:**
  > Stores the user's Gemini API key locally in the browser (`chrome.storage.local`) so they do not have to re-enter it on every visit.
- **`https://www.youtube.com/*` (host_permission & content_script):**
  > Adds the "Summarize with Gemini" button to video menus, displays the summary modal on YouTube, and retrieves public video captions when triggered by the user.
- **`https://generativelanguage.googleapis.com/*` (host_permission):**
  > Sends the user-selected video URL or caption text directly to the Google Gemini API using the user's own API key to stream the summary.

---

## 3. Privacy Practices Tab

- **Collects user data?** No personal data collected by the developer; video URLs/captions are transmitted directly to Google's Gemini API on user request.
- **Privacy Policy URL:** `https://github.com/parenti/thumbnail-digest-for-youtube/blob/main/PRIVACY.md`

---

## 4. Packaging Command (Excludes tests & docs)

Run in PowerShell from `C:\Users\Renato\agy-environment\youtube-gemini-summarizer`:
```powershell
Compress-Archive -Path manifest.json,background.js,content.js,content.css,utils.js,options.html,options.js,_locales,icons -DestinationPath ..\youtube-gemini-summarizer-v1.0.0.zip -Force
```
