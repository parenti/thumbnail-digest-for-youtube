const t = (key) => chrome.i18n.getMessage(key) || key;

document.documentElement.lang = chrome.i18n.getUILanguage() || "en";
document.title = t("optionsTitle");
document.getElementById("title").textContent = t("optionsTitle");
document.getElementById("apiKeyLabel").textContent = t("optionsApiKeyLabel");
document.getElementById("apiKey").placeholder = t("optionsApiKeyPlaceholder");
document.getElementById("hint").textContent = t("optionsHint");
document.getElementById("saveBtn").textContent = t("optionsSave");

const input = document.getElementById("apiKey");
const status = document.getElementById("status");

chrome.storage.local.get("geminiApiKey", ({ geminiApiKey }) => {
  if (geminiApiKey) input.value = geminiApiKey;
});

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await chrome.storage.local.set({ geminiApiKey: input.value.trim() });
  status.textContent = t("optionsSaved");
  setTimeout(() => { status.textContent = ""; }, 2000);
});
