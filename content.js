(() => {
  const t = (key) => chrome.i18n.getMessage(key) || key;
  const { normalizeYouTubeUrl, parseInlineMarkdown, parseSummaryLines } = globalThis.YgsUtils;
  let lastVideo = null;
  let lastTriggerEl = null;

  const UNSUPPORTED_CARD_SELECTORS = [
    "ytd-playlist-renderer",
    "ytd-compact-playlist-renderer",
    "ytd-radio-renderer",
    "ytd-compact-radio-renderer",
    "ytd-ad-slot-renderer",
    "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-search-pyv-renderer",
    "ytd-channel-renderer",
    "ytd-backstage-post-thread-renderer",
    "ytd-comment-thread-renderer",
    '[is-playable="false"]',
  ].join(", ");
  const UNSUPPORTED_BADGE_SELECTORS =
    '[overlay-style="LIVE"], [overlay-style="UPCOMING"], .badge-shape-wiz--live, [aria-label="LIVE"], [aria-label="AO VIVO"]';

  function extractVideoFromContext(target) {
    if (target.closest?.(UNSUPPORTED_CARD_SELECTORS)) return null;

    let node = target instanceof Element ? target : null;
    while (node && node !== document.body) {
      if (node.querySelector(UNSUPPORTED_BADGE_SELECTORS) || node.querySelector('a[href*="/playlist?list="]')) {
        return null;
      }
      const links = node.querySelectorAll('a[href*="/watch?v="], a[href*="/shorts/"]');
      const urls = new Map();
      for (const a of links) {
        const norm = normalizeYouTubeUrl(a.href);
        if (norm && !urls.has(norm)) urls.set(norm, a);
        if (urls.size > 1) break;
      }
      if (urls.size === 1) {
        const [url, link] = urls.entries().next().value;
        const titleEl = node.querySelector("#video-title, a#video-title-link, h3, h1, [role='heading']");
        const title = titleEl?.textContent?.trim() || link.getAttribute("title") || link.textContent?.trim() || "";
        return { url, title };
      }
      if (urls.size > 1) break;
      node = node.parentElement;
    }

    const liveBadge = document.querySelector(".ytp-live-badge");
    if (liveBadge && liveBadge.offsetParent !== null && !liveBadge.disabled) {
      return null;
    }

    const pageUrl = normalizeYouTubeUrl(window.location.href);
    if (pageUrl) {
      return { url: pageUrl, title: document.title.replace(/ - YouTube$/, "") };
    }
    return null;
  }

  function captureTrigger(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest("#ygs-backdrop, tp-yt-iron-dropdown")) return;
    const btn = target.closest("button, yt-icon-button, [role='button']");
    if (!btn) return;
    lastTriggerEl = btn;
    lastVideo = extractVideoFromContext(btn);
  }

  document.addEventListener("pointerdown", captureTrigger, true);
  document.addEventListener("click", captureTrigger, true);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" || e.key === " ") captureTrigger(e);
    },
    true
  );

  function createSummaryIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ygs-icon");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M4 6h16v2.2H4V6zm0 5h16v2.2H4V11zm0 5h11v2.2H4V16z"
    );
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    return svg;
  }

  function buildMenuItem() {
    const text = window.location.pathname === "/results" ? t("menuSummarizeSearch") : t("menuSummarize");
    const item = document.createElement("div");
    item.className = "ygs-menu-item";
    item.setAttribute("role", "menuitem");
    item.setAttribute("tabindex", "0");
    item.setAttribute("data-ygs-item", "1");
    item.setAttribute("aria-label", text);

    const label = document.createElement("span");
    label.textContent = text;
    item.append(createSummaryIcon(), label);

    const activate = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dropdown = item.closest("tp-yt-iron-dropdown");
      if (dropdown && typeof dropdown.close === "function") {
        dropdown.close();
      } else {
        document.body.click();
      }
      openSummaryModal(lastVideo);
    };

    item.addEventListener("click", activate);
    item.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") activate(e);
    });
    return item;
  }

  function expandDropdown(list) {
    const cap = `${Math.floor(window.innerHeight * 0.88)}px`;
    const dropdown = list.closest("tp-yt-iron-dropdown");
    const targets = [
      list,
      list.closest("ytd-menu-popup-renderer, yt-sheet-view-model"),
      dropdown,
      dropdown?.shadowRoot?.getElementById("contentWrapper"),
    ];
    for (const el of targets) {
      if (!el) continue;
      if (el.style.getPropertyValue("max-height") !== cap) {
        el.style.setProperty("max-height", cap, "important");
      }
      if (el.style.getPropertyValue("height") !== "auto") {
        el.style.setProperty("height", "auto", "important");
      }
    }
  }

  function injectIntoVisibleMenus() {
    const lists = document.querySelectorAll(
      "tp-yt-iron-dropdown:not([aria-hidden='true']) tp-yt-paper-listbox, tp-yt-iron-dropdown:not([aria-hidden='true']) yt-list-view-model"
    );
    for (const list of lists) {
      const existing = list.querySelector("[data-ygs-item='1']");
      if (!lastVideo) {
        existing?.remove();
        continue;
      }
      if (!existing) {
        list.appendChild(buildMenuItem());
      } else {
        const text = window.location.pathname === "/results" ? t("menuSummarizeSearch") : t("menuSummarize");
        if (existing.getAttribute("aria-label") !== text) {
          existing.setAttribute("aria-label", text);
        }
        const span = existing.querySelector("span");
        if (span && span.textContent !== text) {
          span.textContent = text;
        }
      }
      expandDropdown(list);
    }
  }

  let rafPending = false;
  const observer = new MutationObserver(() => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      injectIntoVisibleMenus();
    });
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-hidden"],
  });

  function appendInlineMarkdown(el, text) {
    for (const tok of parseInlineMarkdown(text)) {
      if (tok.type === "text") {
        el.appendChild(document.createTextNode(tok.text));
      } else {
        const tag = tok.type === "bold" ? "strong" : tok.type === "italic" ? "em" : "code";
        const node = document.createElement(tag);
        node.textContent = tok.text;
        el.appendChild(node);
      }
    }
  }

  function renderFormattedSummary(container, text) {
    container.textContent = "";
    for (const block of parseSummaryLines(text)) {
      if (block.type === "list") {
        const ul = document.createElement("ul");
        for (const item of block.items) {
          const li = document.createElement("li");
          appendInlineMarkdown(li, item);
          ul.appendChild(li);
        }
        container.appendChild(ul);
      } else {
        const p = document.createElement("p");
        appendInlineMarkdown(p, block.text);
        if (block.type === "heading") p.className = "ygs-heading";
        container.appendChild(p);
      }
    }
  }

  const INNERTUBE_CLIENTS = [
    { clientName: "ANDROID", clientVersion: "20.10.38" },
    { clientName: "IOS", clientVersion: "20.10.4" },
  ];

  async function fetchTranscriptFromPlayer(player, lang, signal) {
    const track = globalThis.YgsUtils.pickCaptionTrack(player, lang);
    if (!track?.baseUrl) return null;
    try {
      const parsed = new URL(track.baseUrl, "https://www.youtube.com");
      if (parsed.origin !== "https://www.youtube.com" || !parsed.pathname.startsWith("/api/timedtext")) {
        return null;
      }
      if (!parsed.searchParams.has("fmt")) parsed.searchParams.set("fmt", "json3");
      const capRes = await fetch(parsed.toString(), { credentials: "omit", signal }).catch(() => null);
      if (!capRes?.ok) return null;
      return globalThis.YgsUtils.parseTimedText(await capRes.text()) || null;
    } catch {
      return null;
    }
  }

  async function fetchTranscriptSameOrigin(videoUrl, signal) {
    try {
      const lang = chrome.i18n.getUILanguage() || "en";
      const pageRes = await fetch(videoUrl, { credentials: "omit", signal });
      if (!pageRes.ok) return null;
      const html = await pageRes.text();

      const parsedUrl = new URL(videoUrl);
      const videoId = parsedUrl.searchParams.get("v") || parsedUrl.pathname.split("/").pop();
      const keyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
      if (keyMatch?.[1] && /^[a-zA-Z0-9_-]+$/.test(videoId || "")) {
        for (const client of INNERTUBE_CLIENTS) {
          const prRes = await fetch(`/youtubei/v1/player?key=${keyMatch[1]}`, {
            method: "POST",
            credentials: "omit",
            signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId, context: { client } }),
          }).catch(() => null);
          if (prRes?.ok) {
            const player = await prRes.json().catch(() => null);
            const text = await fetchTranscriptFromPlayer(player, lang, signal);
            if (text) return text;
          }
        }
      }

      const webPlayer = globalThis.YgsUtils.extractPlayerResponse(html);
      return await fetchTranscriptFromPlayer(webPlayer, lang, signal);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      return null;
    }
  }

  function openSummaryModal(video) {
    document.getElementById("ygs-backdrop")?.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "ygs-backdrop";
    backdrop.className = "ygs-backdrop";

    const dialog = document.createElement("div");
    dialog.className = "ygs-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "ygs-title");

    const header = document.createElement("div");
    header.className = "ygs-header";

    const title = document.createElement("h2");
    title.id = "ygs-title";
    title.textContent = video?.title || t("modalTitle");

    const modeTabs = document.createElement("div");
    modeTabs.className = "ygs-mode-tabs";
    modeTabs.setAttribute("role", "tablist");
    modeTabs.setAttribute("aria-label", t("modalTitle"));

    const shortTab = document.createElement("button");
    shortTab.type = "button";
    shortTab.className = "ygs-mode-tab";
    shortTab.setAttribute("role", "tab");
    shortTab.setAttribute("aria-selected", "true");
    shortTab.textContent = t("modeShort");

    const longTab = document.createElement("button");
    longTab.type = "button";
    longTab.className = "ygs-mode-tab";
    longTab.setAttribute("role", "tab");
    longTab.setAttribute("aria-selected", "false");
    longTab.textContent = t("modeLong");

    modeTabs.append(shortTab, longTab);

    const headerActions = document.createElement("div");
    headerActions.className = "ygs-header-actions";

    const closeBtn = document.createElement("button");
    closeBtn.className = "ygs-close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t("modalClose"));
    closeBtn.textContent = "×";

    headerActions.append(modeTabs, closeBtn);
    header.append(title, headerActions);

    const body = document.createElement("div");
    body.className = "ygs-body";
    body.setAttribute("aria-live", "polite");

    const loading = document.createElement("div");
    loading.className = "ygs-loading-wrap";
    const loadingRow = document.createElement("div");
    loadingRow.className = "ygs-loading";
    const spinner = document.createElement("span");
    spinner.className = "ygs-spinner";
    spinner.setAttribute("aria-hidden", "true");
    const loadingText = document.createElement("span");
    loadingText.textContent = t("modalLoading");
    loadingRow.append(spinner, loadingText);

    const progressTrack = document.createElement("div");
    progressTrack.className = "ygs-progress-track";
    progressTrack.setAttribute("role", "progressbar");
    progressTrack.setAttribute("aria-label", t("modalTitle"));
    progressTrack.setAttribute("aria-valuemin", "0");
    progressTrack.setAttribute("aria-valuemax", "100");
    progressTrack.setAttribute("aria-valuenow", "10");
    const progressFill = document.createElement("div");
    progressFill.className = "ygs-progress-fill";
    progressFill.style.width = "10%";
    progressTrack.appendChild(progressFill);

    loading.append(loadingRow, progressTrack);
    body.appendChild(loading);

    const footer = document.createElement("div");
    footer.className = "ygs-footer";

    const disclaimer = document.createElement("span");
    disclaimer.className = "ygs-disclaimer";
    disclaimer.textContent = t("modalDisclaimer");

    const footerActions = document.createElement("div");
    footerActions.className = "ygs-footer-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ygs-btn";
    copyBtn.textContent = t("modalCopy");
    copyBtn.hidden = true;

    const openLink = document.createElement("a");
    openLink.className = "ygs-link";
    openLink.textContent = t("modalOpenVideo");
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    if (video?.url) openLink.href = video.url;
    else openLink.hidden = true;

    footerActions.append(openLink, copyBtn);
    footer.append(disclaimer, footerActions);
    dialog.append(header, body, footer);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    let port = null;
    const abortCtrl = new AbortController();
    const closeModal = () => {
      abortCtrl.abort();
      port?.disconnect();
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      lastTriggerEl?.focus?.();
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeModal();
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = [...dialog.querySelectorAll("button:not([hidden]), a[href]:not([hidden])")];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    closeBtn.addEventListener("click", closeModal);
    document.addEventListener("keydown", onKeyDown);
    closeBtn.focus();

    if (!video?.url) {
      body.textContent = t("errorNoUrl");
      return;
    }

    let currentMode = "short";
    let currentSummary = "";
    let cachedTranscript;
    const summaryCache = {};

    copyBtn.addEventListener("click", async () => {
      if (!currentSummary) return;
      await navigator.clipboard.writeText(currentSummary);
      copyBtn.textContent = t("modalCopied");
      setTimeout(() => {
        copyBtn.textContent = t("modalCopy");
      }, 1800);
    });

    const setStatus = (key, pct) => {
      loadingText.textContent = t(key);
      const val = Math.min(100, Math.max(0, Number(pct) || 0));
      progressTrack.setAttribute("aria-valuenow", String(val));
      progressFill.style.width = `${val}%`;
    };

    const runSummary = async (mode) => {
      currentMode = mode;
      shortTab.setAttribute("aria-selected", String(mode === "short"));
      longTab.setAttribute("aria-selected", String(mode === "long"));
      port?.disconnect();

      if (summaryCache[mode]) {
        currentSummary = summaryCache[mode];
        renderFormattedSummary(body, currentSummary);
        copyBtn.hidden = false;
        return;
      }

      copyBtn.hidden = true;
      currentSummary = "";
      body.setAttribute("aria-busy", "true");
      body.textContent = "";
      body.appendChild(loading);

      if (cachedTranscript === undefined) {
        setStatus("statusFetchingCaptions", 20);
        try {
          cachedTranscript = await fetchTranscriptSameOrigin(video.url, abortCtrl.signal);
        } catch (err) {
          if (err?.name === "AbortError") return;
          cachedTranscript = null;
        }
      }

      if (abortCtrl.signal.aborted || currentMode !== mode) return;
      port = chrome.runtime.connect({ name: "summarize" });
      port.postMessage({ type: "SUMMARIZE_VIDEO", url: video.url, transcript: cachedTranscript, mode });

      port.onMessage.addListener((res) => {
        if (currentMode !== mode) return;
        if (res?.type === "STATUS") {
          setStatus(res.key, res.pct);
          return;
        }
        if (res?.type === "CHUNK" && res.text) {
          currentSummary += res.text;
          renderFormattedSummary(body, currentSummary);
          return;
        }
        if (res?.type === "DONE") {
          body.removeAttribute("aria-busy");
          summaryCache[mode] = currentSummary;
          copyBtn.hidden = false;
          return;
        }
        if (res?.type === "ERROR") {
          body.removeAttribute("aria-busy");
          if (res.errorCode === "NO_API_KEY") {
            body.textContent = "";
            const msg = document.createElement("p");
            msg.textContent = t("errorNoApiKey");
            const settingsBtn = document.createElement("button");
            settingsBtn.type = "button";
            settingsBtn.className = "ygs-btn";
            settingsBtn.textContent = t("modalOpenSettings");
            settingsBtn.addEventListener("click", () => {
              chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
            });
            body.append(msg, settingsBtn);
            return;
          }
          body.textContent = `${t("errorGeneric")} ${res.error || "Unknown error"}`;
        }
      });

      port.onDisconnect.addListener(() => {
        if (chrome.runtime.lastError && !currentSummary && currentMode === mode) {
          body.textContent = `${t("errorGeneric")} ${chrome.runtime.lastError.message}`;
        }
      });
    };

    shortTab.addEventListener("click", () => {
      if (currentMode !== "short") runSummary("short");
    });
    longTab.addEventListener("click", () => {
      if (currentMode !== "long") runSummary("long");
    });
    modeTabs.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const next = currentMode === "short" ? "long" : "short";
        (next === "short" ? shortTab : longTab).focus();
        runSummary(next);
      }
    });

    runSummary("short");
  }
})();
