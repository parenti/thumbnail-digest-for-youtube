import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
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
} = require("../utils.js");

const rootDir = path.resolve(import.meta.dirname, "..");

test("normalizeYouTubeUrl normalizes watch/shorts and rejects playlists, mixes, and live URLs", () => {
  assert.equal(
    normalizeYouTubeUrl("https://www.youtube.com/watch?v=abc123&t=42s&list=PL1"),
    "https://www.youtube.com/watch?v=abc123"
  );
  assert.equal(
    normalizeYouTubeUrl("/shorts/xyz999?feature=share"),
    "https://www.youtube.com/shorts/xyz999"
  );
  assert.equal(normalizeYouTubeUrl("/live/live456"), null);
  assert.equal(normalizeYouTubeUrl("/playlist?list=PL123"), null);
  assert.equal(normalizeYouTubeUrl("/watch?v=abc123&list=RDMMabc"), null);
  assert.equal(normalizeYouTubeUrl("https://www.youtube.com/@channel"), null);
  assert.equal(normalizeYouTubeUrl("http://[invalid"), null);
  assert.equal(normalizeYouTubeUrl("not a url"), null);
});

test("extractText handles steps (model_output), output_text, outputs array, and empty payloads", () => {
  assert.equal(
    extractText({
      steps: [
        { type: "thought", summary: [{ type: "text", text: "thinking..." }] },
        { type: "model_output", content: [{ type: "text", text: "Final summary" }] },
      ],
    }),
    "Final summary"
  );
  assert.equal(extractText({ output_text: "  Summary text  " }), "Summary text");
  assert.equal(
    extractText({
      outputs: [
        { type: "thought", text: "ignore" },
        { type: "text", text: "Part 1" },
        { type: "text", text: "Part 2" },
      ],
    }),
    "Part 1\n\nPart 2"
  );
  assert.equal(extractText({ outputs: [], steps: [] }), null);
  assert.equal(extractText(null), null);
});

test("extractStreamDelta handles step.start, step.delta, and ignores thought steps", () => {
  assert.equal(
    extractStreamDelta({ event_type: "step.start", step: { type: "thought", signature: "x" } }),
    ""
  );
  assert.equal(
    extractStreamDelta({
      event_type: "step.start",
      step: { type: "model_output", content: [{ type: "text", text: "Once " }] },
    }),
    "Once "
  );
  assert.equal(
    extractStreamDelta({
      event_type: "step.delta",
      delta: { type: "text", text: "upon a time" },
    }),
    "upon a time"
  );
  assert.equal(
    extractStreamDelta({
      event_type: "content.delta",
      delta: { type: "text", text: "legacy" },
    }),
    "legacy"
  );
  assert.equal(extractStreamDelta(null), "");
});

test("parseSummaryLines and parseInlineMarkdown render bold, italic, and code safely", () => {
  const blocks = parseSummaryLines("## 1. Main Topic\nOverview **here**\n- Point *A*\n* Point `B`\n\nFinal note");
  assert.deepEqual(blocks, [
    { type: "heading", text: "1. Main Topic" },
    { type: "paragraph", text: "Overview **here**" },
    { type: "list", items: ["Point *A*", "Point `B`"] },
    { type: "paragraph", text: "Final note" },
  ]);
  assert.deepEqual(parseInlineMarkdown("Hi **bold** *it* `x`!"), [
    { type: "text", text: "Hi " },
    { type: "bold", text: "bold" },
    { type: "text", text: " " },
    { type: "italic", text: "it" },
    { type: "text", text: " " },
    { type: "code", text: "x" },
    { type: "text", text: "!" },
  ]);
});

test("i18n locales have identical keys and manifest.json is valid MV3", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.content_scripts[0].js.includes("utils.js"));

  const locales = ["en", "pt_BR", "es", "fr", "de", "ja", "hi", "ar", "id", "vi"];
  const base = JSON.parse(fs.readFileSync(path.join(rootDir, "_locales/en/messages.json"), "utf8"));
  const baseKeys = Object.keys(base).sort();
  for (const loc of locales) {
    const data = JSON.parse(fs.readFileSync(path.join(rootDir, `_locales/${loc}/messages.json`), "utf8"));
    assert.deepEqual(Object.keys(data).sort(), baseKeys, `Key mismatch in ${loc}`);
    for (const k of baseKeys) {
      assert.ok(typeof data[k]?.message === "string" && data[k].message.length > 0, `Empty ${loc}.${k}`);
    }
  }
});

test("extractPlayerResponse, pickCaptionTrack, and parseJson3Transcript work together", () => {
  const html = `<html><script>var ytInitialPlayerResponse = {"note":"escaped \\"quote\\" {braces}","captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://example.com/en","languageCode":"en","kind":"asr"},{"baseUrl":"https://example.com/pt","languageCode":"pt-BR"}]}}};</script></html>`;
  const player = extractPlayerResponse(html);
  assert.ok(player);
  assert.equal(extractPlayerResponse("no marker here"), null);
  assert.equal(extractPlayerResponse("ytInitialPlayerResponse = no_brace"), null);
  assert.equal(extractPlayerResponse("ytInitialPlayerResponse = {unclosed"), null);
  assert.equal(extractPlayerResponse("ytInitialPlayerResponse = {bad: json}"), null);
  assert.equal(pickCaptionTrack({}, "pt-BR"), null);

  const track = pickCaptionTrack(player, "pt-BR");
  assert.equal(track.baseUrl, "https://example.com/pt");

  const text = parseJson3Transcript({
    events: [
      { noSegs: true },
      { segs: [{ utf8: "Olá" }, { utf8: " mundo" }] },
      { segs: [{ utf8: "Olá mundo" }] },
      { segs: [{ utf8: "Segundo ponto." }] },
      { segs: [{ utf8: "Ignored over cap." }] },
    ],
  }, 28);
  assert.equal(text, "Olá mundo Segundo ponto.");

  assert.equal(parseTimedText(""), "");
  assert.equal(parseTimedText("{bad json"), "");
  assert.equal(
    parseTimedText(JSON.stringify({ events: [{ segs: [{ utf8: "JSON3 ok" }] }] })),
    "JSON3 ok"
  );
  const xmlText = parseTimedText(
    '<timedtext format="3"><body><p t="0">Hello &amp; welcome</p><p t="0">Hello &amp; welcome</p><p t="1000">It&#39;s working</p><p t="2000">Over cap text</p></body></timedtext>',
    30
  );
  assert.equal(xmlText, "Hello & welcome It's working");
});

test("buildSummaryPrompt generates short and long prompts", () => {
  const shortPrompt = buildSummaryPrompt("pt-BR", "short");
  const longPrompt = buildSummaryPrompt("pt-BR", "long");
  assert.match(shortPrompt, /UNDER 180 words/);
  assert.match(longPrompt, /350-500 words/);
  assert.match(shortPrompt, /### Key points/);
  assert.match(longPrompt, /### Detailed Breakdown/);
});
