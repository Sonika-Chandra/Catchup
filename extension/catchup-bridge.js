// catchup-bridge.js — runs on the CatchUp page (localhost or your .web.app site).
// 1. Tells the page the extension is installed.
// 2. Hands over every chat queued from WhatsApp Web, then deletes the queue.

async function deliver() {
  const { pendingChats = [] } = await chrome.storage.session.get("pendingChats");
  if (!pendingChats.length) return;
  await chrome.storage.session.remove("pendingChats");
  for (const chat of pendingChats) {
    // Ignore anything older than 10 minutes.
    if (Date.now() - (chat.sentAt || 0) > 10 * 60 * 1000) continue;
    window.postMessage({ type: "CATCHUP_CHAT", chat }, window.location.origin);
  }
}

// The page says "I'm ready" once its listeners exist.
window.addEventListener("message", (e) => {
  if (e.source === window && e.data?.type === "CATCHUP_READY") {
    window.postMessage({ type: "CATCHUP_EXTENSION_PRESENT" }, window.location.origin);
    deliver();
  }
});

// Chats added while this tab is already open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.pendingChats?.newValue?.length) deliver();
});
