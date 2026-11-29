// whatsapp-reader.js — runs on web.whatsapp.com.
// READ-ONLY: it reads text that is already on screen. It never clicks, types,
// scrolls or sends anything in WhatsApp. The only thing it adds to the page is
// its own small "Catch up" button, which acts only when you press it.
//
// Each message bubble on WhatsApp Web carries an attribute like:
//   data-pre-plain-text="[10:32 am, 27/11/2026] Riya: "
// We turn every bubble into a line in the SAME format as an Android export:
//   27/11/2026, 10:32 am - Riya: message text
// so CatchUp's existing parser can read it unchanged.

const META = /^\[(\d{1,2}):(\d{2})\s?([ap]\.?m\.?)?,\s?(\d{1,2})\/(\d{1,2})\/(\d{2,4})\]\s?(.*?):\s?$/i;
const UNREAD = /^\s*\d+\s+unread\s+messages?\s*$/i;

// A line that lists people ("Abhinandan, Deekshitha, ~Aadya, …" or "Riya, You")
// is the members subtitle, never the chat's name. Big groups show hundreds of names
// there, so we must never pick it up.
function looksLikeMemberList(t) {
  const commas = (t.match(/,/g) || []).length;
  return commas >= 2 || /(^|,\s*)~/.test(t) || /,\s*you$/i.test(t) || /^you,/i.test(t);
}

function getChatName() {
  // The header holds the chat/group NAME first, then a subtitle (members list,
  // "online", "typing…"). Check every text-bearing element in page order and take
  // the first one that is clearly a name.
  const header = document.querySelector("#main header");
  if (!header) return null;
  const seen = new Set();
  const candidates = [...header.querySelectorAll('[dir="auto"], [title]')]
    .map((el) => (el.getAttribute("title") || el.textContent || "").trim())
    .filter((t) => t && !seen.has(t) && seen.add(t))
    .filter((t) => t.length <= 80)
    .filter((t) => !/^(online|typing…?|.* is typing…?|last seen .*|click here for (group|contact) info|tap here for (group|contact) info)$/i.test(t))
    .filter((t) => !looksLikeMemberList(t));
  return candidates[0] || "WhatsApp group";
}

// WhatsApp shows a "12 unread messages" divider when you open a chat with
// unread messages. Find it by its text (class names change too often).
function findUnreadMarker() {
  const main = document.querySelector("#main");
  if (!main) return null;
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (UNREAD.test(walker.currentNode.textContent)) return walker.currentNode.parentElement;
  }
  return null;
}

function readBubble(bubble) {
  const m = (bubble.getAttribute("data-pre-plain-text") || "").match(META);
  if (!m) return null;

  let [, hour, minute, ampm, day, month, year, sender] = m;
  if (year.length === 2) year = "20" + year;
  const ap = ampm ? ampm.replace(/\./g, "").toLowerCase() : "";

  // Your own messages sit inside a ".message-out" container.
  if (bubble.closest(".message-out")) sender = "You";

  const textEl = bubble.querySelector("span.selectable-text") || bubble;
  const text = (textEl.innerText || "").trim();
  if (!text) return null;

  let h = Number(hour);
  if (ap === "pm" && h !== 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  const time = new Date(Number(year), Number(month) - 1, Number(day), h, Number(minute)).getTime();

  return { time, line: `${day}/${month}/${year}, ${hour}:${minute}${ap ? " " + ap : ""} - ${sender}: ${text}` };
}

/**
 * mode: "auto"   = unread marker if there is one, else since last catch-up, else everything
 *       "unread" | "since" | "all"
 */
function collectOpenChat({ mode = "auto", lastSeen = null } = {}) {
  const bubbles = [...document.querySelectorAll("#main [data-pre-plain-text]")];
  const marker = findUnreadMarker();

  let startedFrom = "everything loaded";
  let keep = () => true;

  const useUnread = (mode === "auto" || mode === "unread") && marker;
  const useSince = !useUnread && (mode === "auto" || mode === "since") && lastSeen;

  if (useUnread) {
    startedFrom = "the unread marker";
    keep = (b) => Boolean(marker.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  const read = bubbles.filter(keep).map(readBubble).filter(Boolean);
  const kept = useSince ? read.filter((r) => r.time > lastSeen) : read;
  if (useSince) startedFrom = "your last catch-up";

  return {
    name: getChatName() || "WhatsApp chat",
    text: kept.map((r) => r.line).join("\n"),
    count: kept.length,
    latest: read.length ? Math.max(...read.map((r) => r.time)) : null,
    startedFrom,
    hadUnreadMarker: Boolean(marker),
  };
}

// ---------- shared helpers (same recipe as the web app's seen.js) ----------
async function chatId(name) {
  const bytes = new TextEncoder().encode("catchup:" + name.trim().toLowerCase());
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

// Collect the open chat and queue it for CatchUp. Used by the button and the popup.
async function catchUpOpenChat(mode = "auto") {
  const name = getChatName();
  if (!name) return { ok: false, error: "Open a chat first." };

  const id = await chatId(name);
  const { seen = {} } = await chrome.storage.local.get("seen");
  const chat = collectOpenChat({ mode, lastSeen: seen[id] || null });
  if (!chat.count) {
    return { ok: false, error: "Nothing new here. Scroll up to load older messages, or use “Everything loaded” in the extension popup.", chat };
  }

  // In-memory queue (wiped when Chrome closes). CatchUp's tab collects and deletes it.
  const { pendingChats = [] } = await chrome.storage.session.get("pendingChats");
  const queue = pendingChats.filter((c) => c.name !== chat.name && Date.now() - c.sentAt < 10 * 60 * 1000);
  queue.push({ name: chat.name, text: chat.text, count: chat.count, startedFrom: chat.startedFrom, sentAt: Date.now() });
  await chrome.storage.session.set({ pendingChats: queue });

  // Remember where you got to: just a hash and a time.
  if (chat.latest) await chrome.storage.local.set({ seen: { ...seen, [id]: chat.latest } });
  return { ok: true, chat };
}

// ---------- the floating "Catch up" button inside WhatsApp Web ----------
function addButton() {
  if (document.getElementById("catchup-fab")) return;
  const host = document.createElement("div");
  host.id = "catchup-fab";
  // Shadow DOM keeps our styles from touching WhatsApp's page (and vice versa).
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .wrap { position: fixed; right: 22px; bottom: 86px; z-index: 2147483000; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; font: 14px system-ui, -apple-system, "Segoe UI", sans-serif; }
      .btn { display: flex; align-items: center; gap: 8px; border: 0; border-radius: 999px; padding: 11px 16px 11px 12px; background: #0e9f6e; color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,.25); }
      .btn:hover { background: #087f58; }
      .btn:disabled { opacity: .7; cursor: wait; }
      .logo { width: 24px; height: 24px; border-radius: 7px; background: #fff; color: #0e9f6e; display: grid; place-items: center; font-weight: 900; }
      .toast { max-width: 280px; background: #17181c; color: #fff; border-radius: 12px; padding: 10px 12px; box-shadow: 0 8px 24px rgba(0,0,0,.3); line-height: 1.35; }
      .toast button { margin-top: 8px; border: 0; border-radius: 8px; padding: 6px 10px; background: #0e9f6e; color: #fff; font-weight: 700; cursor: pointer; }
      .hide { display: none; }
    </style>
    <div class="wrap">
      <div class="toast hide" role="status"></div>
      <button class="btn" title="Send this chat to CatchUp (read-only)"><span class="logo">C</span>Catch up</button>
    </div>`;
  document.body.appendChild(host);

  const btn = root.querySelector(".btn");
  const toast = root.querySelector(".toast");
  let timer;
  const show = (html, ms = 6000) => {
    toast.innerHTML = html;
    toast.classList.remove("hide");
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.add("hide"), ms);
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const res = await catchUpOpenChat("auto");
      if (!res.ok) return show(esc(res.error));
      show(`✓ Added <b>${esc(res.chat.name)}</b> (${res.chat.count} messages, from ${esc(res.chat.startedFrom)}).<br>Open another chat to add more.<br><button class="open">Open CatchUp</button>`, 9000);
      toast.querySelector(".open").addEventListener("click", () => chrome.runtime.sendMessage({ type: "CATCHUP_OPEN_APP" }));
    } catch (err) {
      show("Couldn't read this chat. Reload WhatsApp and try again.");
    } finally {
      btn.disabled = false;
    }
  });
}

if (document.body) addButton();
else document.addEventListener("DOMContentLoaded", addButton);

// ---------- messages from the popup ----------
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "CATCHUP_NAME") {
    sendResponse({ ok: true, name: getChatName() });
  } else if (msg?.type === "CATCHUP_SEND") {
    catchUpOpenChat(msg.mode).then(sendResponse, (err) => sendResponse({ ok: false, error: String(err) }));
    return true; // reply comes later (async)
  } else if (msg?.type === "CATCHUP_COLLECT") {
    try {
      sendResponse({ ok: true, chat: collectOpenChat(msg.options) });
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
    }
  }
});
