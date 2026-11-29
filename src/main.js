// main.js — app state + the analysis pipeline + event wiring.
//
// Data minimisation: a chat's full text lives in memory only until it has been
// analyzed. After that, only the important items (and a few lines of context)
// are kept. Nothing about other people is ever saved to disk.

import "./style.css";
import { strictLocalModel, hybridModel, cloudModel, prepareDeviceModel } from "./firebase.js";
import { parseChat } from "./parser.js";
import { findCandidates, makeIsMine } from "./filter.js";
import { classifyCandidates, checkAnswered, writeTldr } from "./analyze.js";
import { createMasker, scrubItem, safeChatName } from "./privacy.js";
import { buildDraftRequest, draftReplies } from "./drafts.js";
import { resolveDue } from "./dates.js";
import { downloadIcs } from "./ics.js";
import { getLastSeen, setLastSeen, forgetAllSeen } from "./seen.js";
import { renderChatList, renderSetup, renderView, renderDrafts, renderDayDialog } from "./render.js";
import { ICONS, ACTIONS } from "./icons.js";
import { createTour } from "./tour.js";

const $ = (id) => document.getElementById(id);
const el = Object.fromEntries(
  ["viewTitle", "viewSub", "tldr", "statCards", "tabBody", "draftSection", "analyzeBtn2"].map((id) => [id, $(id)])
);

// ---------- State (memory only) ----------
const today = new Date();
const state = {
  chats: [],
  selected: "all",
  tab: "needs",
  datesMode: "calendar",
  calMonth: new Date(today.getFullYear(), today.getMonth(), 1),
  calDay: null,
  calView: "month", // or "week"
  calWeek: mondayOf(today),
  calFocus: null, // day key that keyboard focus sits on
  hiddenTypes: new Set(), // action types switched off with the filter chips
  hiddenChats: new Set(), // chats switched off on the calendar
  custom: [], // your own to-dos (memory only)
  extension: false, // is the CatchUp Bridge extension installed?
  showSetup: false,
};
let nextCustomId = 1;
const CHAT_COLORS = ["#7048e8", "#f76707", "#1c7ed6", "#d6336c", "#0ca678", "#f59f00", "#ae3ec9", "#15aabf"];
const MY_COLOR = "#495057";

function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
let nextChatId = 1;
let draftRequest = null;
let draftMasker = null;
const preparedModels = new WeakSet();

const hasResults = () => state.chats.some((c) => c.status === "done" || c.status === "analyzing");

function render() {
  const name = $("pName").value.trim();
  if (!state.chats.some((c) => c.id === state.selected)) state.selected = state.chats.length > 1 ? "all" : state.chats[0]?.id || "all";

  $("chatList").innerHTML = renderChatList(state);
  $("profileName").textContent = name ? `${name} · edit profile` : "Set up your profile";

  const showView = hasResults() && !state.showSetup;
  $("setup").hidden = showView;
  $("view").hidden = !showView;
  $("backToResults").hidden = !(state.showSetup && hasResults());

  renderSetup(state, Boolean(name));
  document.querySelectorAll("[data-ext-status]").forEach((p) => {
    p.className = `ext-status ${state.extension ? "ok" : "missing"}`;
    p.innerHTML = state.extension
      ? "✓ CatchUp extension is installed. Look for the green <b>Catch up</b> button on WhatsApp Web."
      : "Extension not found. In Chrome go to <b>chrome://extensions</b>, turn on Developer mode, click <b>Load unpacked</b> and pick the <b>extension</b> folder. Then reload this page.";
  });
  if (showView) renderView(state, el);

  const pending = state.chats.some((c) => c.status === "pending" || c.status === "error");
  const busy = state.chats.some((c) => c.status === "analyzing");
  $("analyzeBtn").disabled = !(name && pending) || busy;
  el.analyzeBtn2.disabled = !name || busy;
}

let statusTimer;
function status(text, { sticky = false } = {}) {
  const bar = $("status");
  bar.textContent = text;
  bar.hidden = !text;
  clearTimeout(statusTimer);
  if (!sticky && text) statusTimer = setTimeout(() => (bar.hidden = true), 6000);
}

// ---------- Profile ----------
// Memory only by default; saved in this browser ONLY with "Remember me".
// The phone number is never saved.
const PROFILE_KEY = "catchup-profile";
const SAVED_FIELDS = ["pName", "pNicknames", "pRoles", "pChatName"];
const ALL_FIELDS = [...SAVED_FIELDS, "pPhone"];

function readProfile() {
  const list = (v) => v.split(",").map((s) => s.trim()).filter(Boolean);
  return {
    name: $("pName").value.trim(),
    nicknames: list($("pNicknames").value),
    roles: list($("pRoles").value),
    chatName: $("pChatName").value.trim(),
    phone: $("pPhone").value.trim(),
  };
}

function saveProfileIfAllowed() {
  try {
    if ($("rememberMe").checked) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(Object.fromEntries(SAVED_FIELDS.map((k) => [k, $(k).value]))));
    } else {
      localStorage.removeItem(PROFILE_KEY);
    }
  } catch { /* storage blocked: the form still works */ }
}

try {
  const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
  if (saved) {
    SAVED_FIELDS.forEach((f) => saved[f] && ($(f).value = saved[f]));
    $("rememberMe").checked = true;
  }
} catch { /* ignore */ }

ALL_FIELDS.forEach((f) => $(f).addEventListener("input", () => { saveProfileIfAllowed(); render(); }));
$("rememberMe").addEventListener("change", saveProfileIfAllowed);
$("editProfileBtn").addEventListener("click", () => { state.showSetup = true; render(); $("pName").focus(); });
$("backToResults").addEventListener("click", () => { state.showSetup = false; render(); });

// ---------- Adding chats ----------
function addChat(text, rawName, source) {
  const name = safeChatName(rawName, nextChatId);
  const parsed = parseChat(text);
  if (!parsed.messages.length) {
    status(`Couldn't find any messages in “${name}”. Is it an Android WhatsApp export?`);
    return;
  }
  state.chats = state.chats.filter((c) => c.name !== name); // same chat again? replace it
  const chat = {
    color: CHAT_COLORS[(nextChatId - 1) % CHAT_COLORS.length],
    id: `c${nextChatId++}`,
    name,
    source,
    status: "pending",
    rawText: text, // deleted right after analysis
    totalCount: parsed.messages.length,
    newCount: null,
    items: [],
    tldr: "",
    stats: null,
    knownSenders: [],
  };
  state.chats.push(chat);
  state.selected = chat.id;
  status(`Added “${name}” (${parsed.messages.length} messages).`);
  render();
}

async function addFiles(files) {
  for (const file of files) {
    if (!/\.txt$/i.test(file.name)) {
      status(`“${file.name}” isn't a .txt export, skipped.`);
      continue;
    }
    // "WhatsApp Chat with CSE-B EL Team.txt" -> "CSE-B EL Team"
    const name = file.name.replace(/^WhatsApp Chat with /i, "").replace(/\.txt$/i, "");
    addChat(await file.text(), name, "file");
  }
}

$("addChatBtn").addEventListener("click", () => $("addDialog").showModal());
$("uploadBtn").addEventListener("click", () => {
  $("addDialog").close();
  $("chatFiles").click();
});
$("chatFiles").addEventListener("change", async (e) => {
  await addFiles(e.target.files);
  e.target.value = ""; // let the same file be picked again later
});

const drop = $("dropzone");
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });

// From the CatchUp Bridge extension (already trimmed to unread / since last time).
window.addEventListener("message", (e) => {
  if (e.source === window && e.data?.type === "CATCHUP_EXTENSION_PRESENT") {
    state.extension = true;
    return render();
  }
  if (e.source !== window || e.data?.type !== "CATCHUP_CHAT") return;
  const chat = e.data.chat;
  if (typeof chat?.text !== "string" || typeof chat?.name !== "string") return;
  addChat(chat.text, chat.name, "whatsapp-web");
  status(`Received “${safeChatName(chat.name, nextChatId - 1)}” from WhatsApp Web: ${chat.count} messages, starting from ${chat.startedFrom || "what was loaded"}.`);
});
window.postMessage({ type: "CATCHUP_READY" }, window.location.origin);

// ---------- Analysis ----------
async function runAnalysis() {
  const profile = readProfile();
  if (!profile.name) {
    state.showSetup = true;
    render();
    status("Fill in your name first, so CatchUp knows which messages are about you.");
    return;
  }
  const allowCloud = !$("strictLocal").checked; // hybrid by default: on-device first, cloud fallback
  const sinceLast = $("sinceLast").checked;
  const model = allowCloud ? hybridModel : strictLocalModel;
  const isMine = makeIsMine(profile);

  try {
    // Must happen inside this click (Chrome's user-activation rule), once per model.
    if (!preparedModels.has(model)) {
      await prepareDeviceModel(model, (pct) => ($("modelStatus").textContent = `Gemini Nano · loading ${pct}%`));
      preparedModels.add(model);
    }
    $("modelStatus").textContent = "Gemini Nano · ready";
  } catch (err) {
    console.error(err);
    status(allowCloud ? "Couldn't start the AI model. Check the console." : "Gemini Nano isn't available yet and strict privacy is on. Wait for the download, or turn off “Strict privacy” in Settings.", { sticky: true });
    return;
  }

  state.showSetup = false;
  for (const chat of state.chats.filter((c) => c.status === "pending" || c.status === "error")) {
    chat.status = "analyzing";
    chat.progress = "";
    state.selected = chat.id;
    render();
    const started = performance.now();
    try {
      await analyzeChat(chat, { profile, model, allowCloud, sinceLast, isMine });
      chat.status = "done";
      chat.seconds = Math.round((performance.now() - started) / 1000);
    } catch (err) {
      console.error(err);
      chat.status = "error";
      status(allowCloud
        ? `Couldn't read “${chat.name}”. Check the console.`
        : `Gemini Nano isn't ready and strict privacy is on, so “${chat.name}” wasn't read. Turn off “Strict privacy” in Settings to use the cloud fallback.`, { sticky: true });
    }
    render();
  }

  if (state.chats.length > 1) state.selected = "all";
  jumpCalendarToNextDue();
  if (!$("view").hidden) tour.startOnce("results");
  if (state.chats.every((c) => c.status === "done")) {
    const secs = state.chats.reduce((n, c) => n + (c.seconds || 0), 0);
    status(`All caught up in ${secs}s ✨`);
  }
  render();
}
$("analyzeBtn").addEventListener("click", runAnalysis);
el.analyzeBtn2.addEventListener("click", runAnalysis);

// Open the calendar on the month of the next upcoming deadline.
function jumpCalendarToNextDue() {
  const now = new Date();
  const dues = allItems().filter((i) => i.due && !i.done).map((i) => i.due.date).sort((a, b) => a - b);
  const next = dues.find((d) => d >= new Date(now.toDateString())) || dues[dues.length - 1] || now;
  state.calMonth = new Date(next.getFullYear(), next.getMonth(), 1);
  state.calWeek = mondayOf(next);
}

async function analyzeChat(chat, { profile, model, allowCloud, sinceLast, isMine }) {
  const messages = parseChat(chat.rawText).messages;

  // "Since my last catch-up": only score messages newer than the saved time.
  // (Extension chats are already trimmed on WhatsApp Web.)
  const cutoff = sinceLast && chat.source === "file" ? await getLastSeen(chat.name) : null;
  const isNew = (m) => !cutoff || m.date.getTime() > cutoff;
  chat.newCount = messages.filter(isNew).length;

  const candidates = findCandidates(messages, profile).filter((c) => isNew(c.msg));
  status(`“${chat.name}”: ${chat.newCount} new messages → ${candidates.length} worth reading…`);

  // Masking is only needed if something might go to the cloud.
  const masker = allowCloud ? createMasker(profile, messages.map((m) => m.sender)) : null;

  // 1. classify
  const { items, stats } = await classifyCandidates(candidates, profile, model, {
    masker,
    onProgress: (done, total, soFar) => {
      status(`“${chat.name}”: reading on-device… ${done}/${total}`);
      // show results as each batch finishes, so you're not staring at a spinner
      chat.items = soFar.map((it) => scrubItem({ ...it, key: `${chat.id}-${it.id}`, chatName: chat.name, chatColor: chat.color, done: false, answered: null }));
      chat.progress = `${done}/${total}`;
      render();
    },
  });

  // 2. real dates + the messages after each question (for the answered check)
  const indexOf = new Map(messages.map((m, i) => [m, i]));
  for (const it of items) {
    it.key = `${chat.id}-${it.id}`;
    it.chatName = chat.name;
    it.chatColor = chat.color;
    it.done = false;
    it.answered = null;
    // Rules propose, the AI confirms: only messages that themselves contain a date
    // or time word get a deadline (the AI sometimes copies one from the context).
    if (!it.reasons.deadline) it.deadline = null;
    else it.due = resolveDue([it.deadline, it.msg.text], it.msg.date);

    if (it.reasons.question && (it.for_me || it.for_everyone)) {
      const start = indexOf.get(it.msg) + 1;
      const dayLater = it.msg.date.getTime() + 24 * 3600 * 1000;
      it.later = messages
        .slice(start, start + 15)
        .filter((m) => !m.isMedia && m.date.getTime() <= dayLater && m.sender !== it.msg.sender)
        .slice(0, 8)
        .map((m) => `${isMine(m) ? "ME" : m.sender}: ${m.text}`);
    }
  }

  status(`“${chat.name}”: checking which questions were already answered…`);
  await checkAnswered(items.filter((i) => i.later), model, { masker });
  items.forEach((i) => delete i.later); // drop the extra messages straight away

  status(`“${chat.name}”: writing the TL;DR…`);
  chat.tldr = await writeTldr(chat.name, items, model, { masker });

  // Keep only what's needed for display and masking later. Drop everything else.
  // Phone numbers (unsaved contacts, numbers in messages) are removed here, so
  // none are kept in memory or shown on screen.
  items.forEach(scrubItem);
  chat.items = items;
  chat.stats = stats;
  chat.knownSenders = [...new Set(items.flatMap((i) => [i.msg.sender, ...i.context.map((l) => l.split(": ")[0])]))];
  const latest = messages.length ? messages[messages.length - 1].date.getTime() : null;
  chat.rawText = null; // the full chat is gone from memory once this function returns

  if (sinceLast && latest) await setLastSeen(chat.name, latest);
}


// ---------- Sidebar, stat cards and content (event delegation) ----------
$("chatList").addEventListener("click", (e) => {
  const remove = e.target.closest("[data-remove]");
  if (remove) {
    state.chats = state.chats.filter((c) => c.id !== remove.dataset.remove);
    render();
    return;
  }
  const btn = e.target.closest("[data-chat]");
  if (btn) {
    state.selected = btn.dataset.chat;
    state.showSetup = false;
    state.calDay = null;
    resetDrafts();
    render();
  }
});

$("statCards").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  state.tab = b.dataset.tab;
  render();
});

const allItems = () => state.chats.flatMap((c) => c.items).concat(state.custom);
const itemByKey = (k) => allItems().find((i) => i.key === k);
const visibleItems = () =>
  (state.selected === "all" ? state.chats.flatMap((c) => c.items) : state.chats.find((c) => c.id === state.selected)?.items || []).concat(state.custom);

$("tabBody").addEventListener("click", (e) => {
  const t = e.target;
  if (toggleDone(t)) return;
  const mode = t.closest("[data-dates-mode]");
  if (mode) {
    state.datesMode = mode.dataset.datesMode;
    return render();
  }
  const view = t.closest("[data-cal-view]");
  if (view) {
    state.calView = view.dataset.calView;
    if (state.calView === "week") state.calWeek = mondayOf(new Date(state.calMonth.getFullYear(), state.calMonth.getMonth(), state.calMonth.getMonth() === today.getMonth() ? today.getDate() : 1));
    else state.calMonth = new Date(state.calWeek.getFullYear(), state.calWeek.getMonth(), 1);
    return render();
  }
  const chatFilter = t.closest("[data-filter-chat]");
  if (chatFilter) {
    const name = chatFilter.dataset.filterChat;
    state.hiddenChats.has(name) ? state.hiddenChats.delete(name) : state.hiddenChats.add(name);
    return render();
  }
  const filter = t.closest("[data-filter]");
  if (filter) {
    const type = filter.dataset.filter;
    state.hiddenTypes.has(type) ? state.hiddenTypes.delete(type) : state.hiddenTypes.add(type);
    return render();
  }
  const nav = t.closest("[data-cal-nav]");
  if (nav) return navigateCalendar(nav.dataset.calNav);
  if (openDay(t)) return;
  if (t.closest("#icsAllBtn")) downloadIcs(visibleItems().filter((i) => i.due && !i.done));
});
$("tldr").addEventListener("click", (e) => openDay(e.target)); // "Up next" cards

function navigateCalendar(v) {
  if (state.calView === "week") {
    const w = state.calWeek;
    state.calWeek = v === "today" ? mondayOf(new Date()) : new Date(w.getFullYear(), w.getMonth(), w.getDate() + 7 * Number(v));
  } else {
    const m = state.calMonth;
    state.calMonth = v === "today" ? new Date(today.getFullYear(), today.getMonth(), 1) : new Date(m.getFullYear(), m.getMonth() + Number(v), 1);
  }
  render();
}

function toggleDone(target) {
  const done = target.closest("[data-done]");
  if (!done) return false;
  const it = itemByKey(done.dataset.done);
  if (it) it.done = !it.done;
  refresh();
  return true;
}

// Re-draw the page, and the open day pop-up if there is one.
function refresh() {
  render();
  if (dayDialog.open) dayDialog.innerHTML = renderDayDialog(state, dayDialog.dataset.day, allItems());
}

// ---------- Keyboard: arrow keys move between days, Enter opens ----------
$("tabBody").addEventListener("keydown", (e) => {
  const cell = e.target.closest(".cal-cell[data-open-day]");
  if (!cell) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    return openDay(cell);
  }
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (!step) return;
  e.preventDefault();
  const d = new Date(cell.dataset.openDay + "T00:00");
  d.setDate(d.getDate() + step);
  if (d.getMonth() !== state.calMonth.getMonth() || d.getFullYear() !== state.calMonth.getFullYear()) {
    state.calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  state.calFocus = dayKeyOf(d);
  render();
  document.querySelector(`.cal-cell[data-open-day="${state.calFocus}"]`)?.focus();
});
const dayKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ---------- Drag an icon to another day to move a deadline ----------
let draggingKey = null;
$("tabBody").addEventListener("dragstart", (e) => {
  const drag = e.target.closest("[data-drag]");
  if (!drag) return;
  draggingKey = drag.dataset.drag;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", draggingKey);
  document.body.classList.add("dragging");
});
$("tabBody").addEventListener("dragend", () => {
  draggingKey = null;
  document.body.classList.remove("dragging");
  document.querySelectorAll(".drop-over").forEach((x) => x.classList.remove("drop-over"));
});
$("tabBody").addEventListener("dragover", (e) => {
  const target = e.target.closest("[data-drop-day]");
  if (!target || !draggingKey) return;
  e.preventDefault(); // allows dropping here
  document.querySelectorAll(".drop-over").forEach((x) => x !== target && x.classList.remove("drop-over"));
  target.classList.add("drop-over");
});
$("tabBody").addEventListener("drop", (e) => {
  const target = e.target.closest("[data-drop-day]");
  if (!target || !draggingKey) return;
  e.preventDefault();
  const it = itemByKey(draggingKey);
  if (it) {
    moveItem(it, target.dataset.dropDay, it.due.hasTime ? `${String(it.due.date.getHours()).padStart(2, "0")}:${String(it.due.date.getMinutes()).padStart(2, "0")}` : "");
    status(`Moved “${it.summary}” to ${it.due.date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" })}.`);
  }
});

function moveItem(it, dayKeyStr, timeStr) {
  const [y, m, d] = dayKeyStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (timeStr) {
    const [h, min] = timeStr.split(":").map(Number);
    date.setHours(h, min);
  }
  it.due = { date, hasTime: Boolean(timeStr) };
  if (!it.custom) it.moved = true;
  refresh();
}

// ---------- Pop-ups ----------
const dayDialog = $("dayDialog");
const helpDialog = $("helpDialog");

function openDay(target) {
  const day = target.closest("[data-open-day]");
  if (!day || target.closest("[data-done]")) return false;
  dayDialog.dataset.day = day.dataset.openDay;
  state.calFocus = day.dataset.openDay;
  dayDialog.innerHTML = renderDayDialog(state, day.dataset.openDay, allItems());
  dayDialog.showModal();
  return true;
}

for (const dlg of [dayDialog, helpDialog, $("addDialog")]) {
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close-dialog]")) return dlg.close(); // backdrop or ✕
    const del = e.target.closest("[data-delete]");
    if (del) {
      state.custom = state.custom.filter((c) => c.key !== del.dataset.delete);
      return refresh();
    }
    toggleDone(e.target);
  });
}

// Add your own to-do / move a date (forms inside the day pop-up)
dayDialog.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  const data = new FormData(form);
  if (form.dataset.addDay) {
    const text = String(data.get("text") || "").trim();
    if (!text) return;
    const time = String(data.get("time") || "");
    const item = {
      key: `u${nextCustomId++}`,
      custom: true,
      chatName: "My to-dos",
      chatColor: MY_COLOR,
      summary: text,
      msg: { sender: "You", text, date: new Date() },
      reasons: { deadline: "custom" },
      deadline: null,
      source: "mine",
      for_me: false,
      for_everyone: false,
      decision: false,
      done: false,
      answered: null,
    };
    state.custom.push(item);
    moveItem(item, form.dataset.addDay, time);
    status(`Added “${text}”.`);
  } else if (form.dataset.move) {
    const it = itemByKey(form.dataset.move);
    if (it) moveItem(it, String(data.get("date")), String(data.get("time") || ""));
  }
});

$("helpLegend").innerHTML = Object.entries(ACTIONS)
  .map(([t, a]) => `<span class="legend-item"><span class="act-dot ${a.tone}">${ICONS[t]}</span>${a.label}</span>`)
  .join("");
// ---------- Guided tour ----------
const tour = createTour({
  onTab: (tab) => {
    state.tab = tab;
    render();
  },
});
$("guideBtn").addEventListener("click", () => helpDialog.showModal());
$("helpBtn").addEventListener("click", () => tour.start(!$("view").hidden ? "results" : "setup"));
if (!$("setup").hidden) tour.startOnce("setup");

// ---------- Clear / forget ----------
$("clearBtn").addEventListener("click", () => {
  state.chats = [];
  state.custom = [];
  state.calDay = null;
  resetDrafts();
  $("pPhone").value = "";
  if (!$("rememberMe").checked) SAVED_FIELDS.forEach((f) => ($(f).value = ""));
  render();
  status("Cleared. Nothing from those chats is left in this page.");
});

$("forgetSeenBtn").addEventListener("click", () => {
  forgetAllSeen();
  status("Forgot where you left off. Next time, whole chats will be read again.");
});

// ---------- Cloud drafts ----------
function resetDrafts() {
  draftRequest = null;
  draftMasker = null;
  $("payloadBox").hidden = true;
  $("sendDraftBtn").hidden = true;
  $("drafts").innerHTML = "";
  $("draftStatus").textContent = "";
}

$("previewBtn").addEventListener("click", () => {
  const open = visibleItems().filter((i) => i.for_me && !i.answered && !i.done);
  const involved = state.chats.filter((c) => open.some((i) => i.key.startsWith(c.id + "-")));
  draftMasker = createMasker(readProfile(), involved.flatMap((c) => c.knownSenders));
  draftRequest = buildDraftRequest(open, draftMasker);
  $("payload").textContent = JSON.stringify(draftRequest.payload, null, 2);
  $("payloadBox").hidden = false;
  $("payloadBox").open = true;
  $("sendDraftBtn").hidden = false;
});

$("sendDraftBtn").addEventListener("click", async () => {
  if (!draftRequest) return;
  $("draftStatus").textContent = "Asking Gemini in the cloud…";
  $("sendDraftBtn").disabled = true;
  try {
    const drafts = await draftReplies(draftRequest, cloudModel, draftMasker);
    const byKey = Object.fromEntries(allItems().map((i) => [i.key, i]));
    $("drafts").innerHTML = renderDrafts(drafts, byKey);
    $("draftStatus").textContent = "Drafts ready. CatchUp never sends anything, so copy the ones you like.";
  } catch (err) {
    console.error(err);
    $("draftStatus").textContent = "Couldn't reach the cloud model. Check the console.";
  } finally {
    $("sendDraftBtn").disabled = false;
  }
});

$("drafts").addEventListener("click", async (e) => {
  const btn = e.target.closest(".copy");
  if (!btn) return;
  try {
    await navigator.clipboard.writeText(btn.dataset.text);
    btn.textContent = "Copied!";
  } catch {
    btn.textContent = "Copy failed";
  }
});

render();
