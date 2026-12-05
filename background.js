importScripts("utils.js");

const API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-pro-latest"];

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg?.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
  }
  return false;
});

async function streamVideoSummary(videoUrl, transcript, mode, port, signal) {
  const safeUrl = YgsUtils.normalizeYouTubeUrl(videoUrl);
  if (!safeUrl) {
    throw new Error("Invalid YouTube URL.");
  }
  const { geminiApiKey } = await chrome.storage.local.get("geminiApiKey");
  if (!geminiApiKey) {
    port.postMessage({ type: "ERROR", errorCode: "NO_API_KEY" });
    return;
  }

  const lang = chrome.i18n.getUILanguage() || "en";
  const prompt = YgsUtils.buildSummaryPrompt(lang, mode);

  let input;
  if (transcript) {
    port.postMessage({ type: "STATUS", key: "statusSummarizingTranscript", pct: 55 });
    input = [{ type: "text", text: `${prompt}\n\nTranscript:\n${transcript}` }];
  } else {
    port.postMessage({ type: "STATUS", key: "statusFallbackVideo", pct: 55 });
    input = [
      { type: "text", text: prompt },
      { type: "video", uri: safeUrl },
    ];
  }

  let res = null;
  let lastErr = "";
  for (const model of MODELS) {
    res = await fetch(API_URL, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify({ model, stream: true, input }),
    });
    if (res.ok) break;
    const errText = await res.text().catch(() => "");
    lastErr = `HTTP ${res.status}${errText ? `: ${errText}` : ""}`;
    if (res.status === 429) {
      throw new Error(chrome.i18n.getMessage("errorQuota") || "Quota exceeded (HTTP 429).");
    }
    if (res.status !== 503) {
      throw new Error(lastErr);
    }
  }

  if (!res || !res.ok) {
    throw new Error(lastErr || "Gemini API unavailable.");
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream") || !res.body) {
    const data = await res.json();
    const summary = YgsUtils.extractText(data);
    if (!summary) throw new Error("Empty response from Gemini API.");
    port.postMessage({ type: "CHUNK", text: summary });
    port.postMessage({ type: "DONE" });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let emitted = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;
      try {
        const delta = YgsUtils.extractStreamDelta(JSON.parse(jsonStr));
        if (delta) {
          emitted = true;
          port.postMessage({ type: "CHUNK", text: delta });
        }
      } catch {
        // Ignore non-JSON SSE lines
      }
    }
  }

  if (!emitted) {
    throw new Error("Empty response from Gemini API.");
  }
  port.postMessage({ type: "DONE" });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "summarize" || port.sender?.id !== chrome.runtime.id) return;
  const controller = new AbortController();
  let active = true;

  port.onDisconnect.addListener(() => {
    active = false;
    controller.abort();
  });

  port.onMessage.addListener((msg) => {
    if (msg?.type !== "SUMMARIZE_VIDEO" || !msg.url) return;
    streamVideoSummary(msg.url, msg.transcript, msg.mode, port, controller.signal).catch((err) => {
      if (!active || err?.name === "AbortError") return;
      port.postMessage({ type: "ERROR", error: err.message || String(err) });
    });
  });
});
