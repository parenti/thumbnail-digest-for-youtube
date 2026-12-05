((root) => {
  function normalizeYouTubeUrl(href) {
    try {
      const url = new URL(href, "https://www.youtube.com");
      if (url.pathname.startsWith("/playlist") || url.pathname.startsWith("/live/")) {
        return null;
      }
      const list = url.searchParams.get("list") || "";
      if (list.startsWith("RD")) return null;
      const v = url.searchParams.get("v");
      if (v) return `https://www.youtube.com/watch?v=${v}`;
      if (url.pathname.startsWith("/shorts/")) {
        return `https://www.youtube.com${url.pathname}`;
      }
    } catch {
      // Ignore invalid URLs
    }
    return null;
  }

  function extractText(data) {
    if (typeof data?.output_text === "string" && data.output_text.trim()) {
      return data.output_text.trim();
    }
    const steps = Array.isArray(data?.steps) ? data.steps : [];
    const stepText = steps
      .filter((step) => step?.type === "model_output" && Array.isArray(step.content))
      .flatMap((step) => step.content)
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n\n")
      .trim();
    if (stepText) return stepText;

    const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
    const outputText = outputs
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n\n")
      .trim();
    return outputText || null;
  }

  function parseInlineMarkdown(text) {
    const tokens = [];
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        tokens.push({ type: "text", text: text.slice(last, m.index) });
      }
      const raw = m[0];
      if (raw.startsWith("**")) {
        tokens.push({ type: "bold", text: raw.slice(2, -2) });
      } else if (raw.startsWith("*")) {
        tokens.push({ type: "italic", text: raw.slice(1, -1) });
      } else {
        tokens.push({ type: "code", text: raw.slice(1, -1) });
      }
      last = m.index + raw.length;
    }
    if (last < text.length) {
      tokens.push({ type: "text", text: text.slice(last) });
    }
    return tokens;
  }

  function parseSummaryLines(text) {
    const blocks = [];
    let currentList = null;

    const flushList = () => {
      if (currentList) {
        blocks.push({ type: "list", items: currentList });
        currentList = null;
      }
    };

    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) {
        flushList();
        continue;
      }
      if (/^[-*•]\s+/.test(line)) {
        if (!currentList) currentList = [];
        currentList.push(line.replace(/^[-*•]\s+/, ""));
      } else {
        flushList();
        blocks.push({
          type: /^#/.test(line) ? "heading" : "paragraph",
          text: line.replace(/^#+\s*/, ""),
        });
      }
    }
    flushList();
    return blocks;
  }

  function extractStreamDelta(payload) {
    if (!payload || typeof payload !== "object") return "";
    if (payload.event_type === "step.start" && payload.step?.type === "model_output") {
      const content = Array.isArray(payload.step.content) ? payload.step.content : [];
      return content
        .filter((item) => item?.type === "text" && typeof item.text === "string")
        .map((item) => item.text)
        .join("");
    }
    if (
      (payload.event_type === "step.delta" || payload.event_type === "content.delta") &&
      payload.delta?.type === "text" &&
      typeof payload.delta.text === "string"
    ) {
      return payload.delta.text;
    }
    return "";
  }

  function extractPlayerResponse(html) {
    const marker = "ytInitialPlayerResponse = ";
    const idx = String(html || "").indexOf(marker);
    if (idx === -1) return null;
    const start = html.indexOf("{", idx + marker.length);
    if (start === -1) return null;

    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') {
        inStr = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  function pickCaptionTrack(playerResponse, preferredLang = "en") {
    const tracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (!Array.isArray(tracks) || !tracks.length) return null;
    const baseLang = String(preferredLang).split("-")[0].toLowerCase();
    const score = (t) => {
      const lang = String(t.languageCode || "").toLowerCase();
      const langMatch = lang === baseLang || lang.startsWith(`${baseLang}-`) ? 2 : lang.startsWith("en") ? 1 : 0;
      const manual = t.kind === "asr" ? 0 : 1;
      return langMatch * 2 + manual;
    };
    return [...tracks].sort((a, b) => score(b) - score(a))[0];
  }

  function parseJson3Transcript(data, maxChars = 18000) {
    const events = Array.isArray(data?.events) ? data.events : [];
    const parts = [];
    let total = 0;
    for (const ev of events) {
      if (!Array.isArray(ev?.segs)) continue;
      const line = ev.segs.map((s) => s?.utf8 || "").join("").replace(/\s+/g, " ").trim();
      if (!line || (parts.length && parts[parts.length - 1] === line)) continue;
      if (total + line.length > maxChars) break;
      parts.push(line);
      total += line.length + 1;
    }
    return parts.join(" ").trim();
  }

  function decodeHtmlEntities(str) {
    return str
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'");
  }

  function parseTimedText(raw, maxChars = 18000) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{")) {
      try {
        return parseJson3Transcript(JSON.parse(trimmed), maxChars);
      } catch {
        return "";
      }
    }
    const parts = [];
    let total = 0;
    const tagRe = /<(?:p|text)\b[^>]*>([\s\S]*?)<\/(?:p|text)>/g;
    let m;
    while ((m = tagRe.exec(trimmed)) !== null) {
      const line = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
      if (!line || (parts.length && parts[parts.length - 1] === line)) continue;
      if (total + line.length > maxChars) break;
      parts.push(line);
      total += line.length + 1;
    }
    return parts.join(" ").trim();
  }

  function buildSummaryPrompt(lang, mode = "short") {
    const common = [
      `Use clean Markdown without numbered section titles (no "1.", "2.", "3.").`,
      `Translate the "###" headings naturally into language "${lang}".`,
      `Every "###" heading MUST have content right below it (never output an empty heading).`,
      `Start every bullet point with a bold **Label:** followed by the explanation.`,
    ];
    if (mode === "long") {
      return [
        `Provide a detailed, well-structured summary of this YouTube video in language "${lang}" (around 350-500 words).`,
        ...common,
        "Format:",
        "### Overview & Context",
        "<1 short paragraph>",
        "### Detailed Breakdown",
        "- **Topic:** thorough point (6-10 bullets)",
        "### Main Takeaways & Who Should Watch",
        "<1 short paragraph>",
      ].join("\n");
    }
    return [
      `Summarize this YouTube video in language "${lang}" in UNDER 180 words total. Be concise and direct.`,
      ...common,
      "Format:",
      "### Main topic",
      "<1-2 short sentences>",
      "### Key points",
      "- **Topic:** short point (3-5 bullets)",
      "### Worth watching if...",
      "<1 short sentence completing when it is worth watching>",
    ].join("\n");
  }

  const api = {
    normalizeYouTubeUrl,
    extractText,
    extractStreamDelta,
    parseInlineMarkdown,
    parseSummaryLines,
    extractPlayerResponse,
    pickCaptionTrack,
    parseJson3Transcript,
    parseTimedText,
    buildSummaryPrompt,
  };
  root.YgsUtils = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
