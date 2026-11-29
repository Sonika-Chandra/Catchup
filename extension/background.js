// background.js
// 1. Lets content scripts use chrome.storage.session (in-memory, wiped when
//    Chrome closes), so a collected chat never sits on disk.
// 2. Opens or focuses the CatchUp tab when you ask it to.
const DEFAULT_URL = "http://localhost:5173/";

function allowContentScripts() {
  chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });
}
chrome.runtime.onInstalled.addListener(allowContentScripts);
chrome.runtime.onStartup.addListener(allowContentScripts);
allowContentScripts(); // also when the service worker wakes up

async function openApp() {
  const { catchupUrl } = await chrome.storage.local.get("catchupUrl");
  const base = (catchupUrl || DEFAULT_URL).replace(/\/?$/, "/");
  const [existing] = await chrome.tabs.query({ url: base + "*" });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: base });
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "CATCHUP_OPEN_APP") openApp();
});
