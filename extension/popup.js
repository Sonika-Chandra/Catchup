// popup.js — the extension's toolbar popup. Same job as the green "Catch up"
// button inside WhatsApp Web, plus a choice of where to start reading.
// Saved by the extension: the CatchUp address, and per chat ONLY
// { scrambled chat ID: time of last message caught up on }. No names, no messages.
const DEFAULT_URL = "http://localhost:5173/";
const $ = (id) => document.getElementById(id);

chrome.storage.local.get("catchupUrl").then(({ catchupUrl }) => {
  $("url").value = catchupUrl || DEFAULT_URL;
});
$("url").addEventListener("change", () => {
  chrome.storage.local.set({ catchupUrl: $("url").value.trim() || DEFAULT_URL });
});

$("forget").addEventListener("click", async () => {
  await chrome.storage.local.remove("seen");
  $("status").textContent = "Forgot where you left off in every chat.";
});

$("send").addEventListener("click", async () => {
  const status = $("status");
  $("send").disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url?.startsWith("https://web.whatsapp.com")) {
      status.textContent = "Open a chat on web.whatsapp.com first.";
      return;
    }
    const mode = document.querySelector('input[name="mode"]:checked').value;
    const res = await chrome.tabs.sendMessage(tab.id, { type: "CATCHUP_SEND", mode });
    if (!res?.ok) {
      status.textContent =
        mode === "unread" && res?.chat && !res.chat.hadUnreadMarker
          ? "No unread marker here. It only shows when you open a chat with unread messages."
          : res?.error || "Couldn't read the chat. Reload the WhatsApp tab and try again.";
      return;
    }
    chrome.runtime.sendMessage({ type: "CATCHUP_OPEN_APP" });
    status.textContent = `Sent ${res.chat.count} messages from “${res.chat.name}”, starting from ${res.chat.startedFrom}.`;
  } catch (err) {
    status.textContent = "No reply from WhatsApp. Reload the WhatsApp tab and try again.";
  } finally {
    $("send").disabled = false;
  }
});
