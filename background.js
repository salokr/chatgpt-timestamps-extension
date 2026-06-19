// Decide where the extension is allowed to run.
function isSupported(url){
  return /^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai)\//.test(url || "");
}

// Light the icon up on supported pages, gray it out everywhere else.
// We can read the URL of supported tabs because we hold their host permission;
// on any other site the URL comes back empty, which we treat as "not supported".
async function refresh(tabId){
  if (tabId == null) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (isSupported(tab.url)) {
      await chrome.action.enable(tabId);
      chrome.action.setTitle({ tabId, title: "Show conversation timestamps" });
      chrome.action.setBadgeText({ tabId, text: "" });
    } else {
      await chrome.action.disable(tabId);
      chrome.action.setTitle({ tabId, title: "Only works on ChatGPT or Claude. Open one of those to use this." });
    }
  } catch (e) { /* tab gone, ignore */ }
}

// Re-check whenever you switch tabs or a page finishes loading.
chrome.tabs.onActivated.addListener(({ tabId }) => refresh(tabId));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "complete" || info.url) refresh(tabId);
});

// Start everything off disabled, then evaluate the tabs that are already open.
function initAll(){
  chrome.action.disable();
  chrome.tabs.query({}, (tabs) => tabs.forEach((t) => refresh(t.id)));
}
chrome.runtime.onInstalled.addListener(initAll);
chrome.runtime.onStartup.addListener(initAll);

// Clicking the (enabled) icon drops the overlay into the page.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !isSupported(tab.url)) return; // safety net; icon is disabled off-site anyway
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["overlay.js"]
    });
  } catch (e) {
    console.error("Conversation Timestamps: couldn't inject overlay", e);
  }
});
