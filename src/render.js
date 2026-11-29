// render.js — turns the app state into HTML. No AI, no storage, just display.
import { dueBucket, BUCKET_ORDER } from "./dates.js";
import { ICONS, ACTIONS, actionOf, actionBadge, actionDot, countdown } from "./icons.js";

// Chat text is untrusted: always escape before putting it in innerHTML.
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

const SOURCE = { "on-device": "🔒 Read on-device", cloud: "☁️ Read in the cloud", rules: "⚙️ Found by rules", mine: "✏️ Added by you" };
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtTime = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtSent = (d) => d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
function fmtDue(due) {
  const day = due.date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return due.hasTime ? `${day}, ${fmtTime(due.date)}` : day;
}
const isOpen = (i) => !i.done && !i.answered;
const chatDot = (it) => `<span class="chat-dot" style="--cc:${it.chatColor || "#868e96"}"></span>`;

// ---------- Groups of items ----------
export function groups(items) {
  return {
    needs: items.filter((i) => i.for_me),
    group: items.filter((i) => i.for_everyone && !i.for_me),
    decisions: items.filter((i) => i.decision),
    dates: items.filter((i) => i.due || i.deadline),
    openNeeds: items.filter((i) => i.for_me && isOpen(i)),
    openGroup: items.filter((i) => i.for_everyone && !i.for_me && isOpen(i)),
  };
}

// ---------- Sidebar ----------
export function renderChatList(state) {
  if (!state.chats.length) return `<p class="side-empty">No chats yet. Add one to start.</p>`;
  const all = groups(state.chats.flatMap((c) => c.items));

  const row = (id, name, sub, badge = 0, extra = "", color = "") => `
    <button class="chat ${state.selected === id && !state.showSetup ? "active" : ""}" data-chat="${id}">
      <span class="chat-avatar ${id === "all" ? "all" : ""}" style="${color ? `--cc:${color}` : ""}">${id === "all" ? "All" : esc(name.trim()[0]?.toUpperCase() || "#")}</span>
      <span class="chat-text"><span class="chat-name">${esc(name)}</span><span class="chat-sub">${sub}</span></span>
      ${badge ? `<span class="chat-badge" title="${badge} need you">${badge}</span>` : ""}
      ${extra}
    </button>`;

  const chats = state.chats.map((c) => {
    const cg = groups(c.items);
    const sub = {
      pending: `New · ${c.totalCount} messages`,
      analyzing: `Reading… ${c.progress || ""}`,
      error: "Couldn't read, try again",
      done: c.items.length ? `${cg.dates.length} dates · ${cg.decisions.length} decisions` : "Nothing new 🎉",
    }[c.status];
    const remove = `<span class="remove" data-remove="${c.id}" title="Remove chat" role="button" aria-label="Remove ${esc(c.name)}">×</span>`;
    return row(c.id, c.name, esc(sub), cg.openNeeds.length, remove, c.color);
  });

  return (state.chats.length > 1 ? row("all", "All chats", "Everything in one place", all.openNeeds.length) : "") + chats.join("");
}

// ---------- First-run steps ----------
export function renderSetup(state, hasName) {
  const hasChats = state.chats.length > 0;
  const pending = state.chats.filter((c) => c.status === "pending" || c.status === "error").length;
  const mark = (id, done, active) => {
    const s = document.getElementById(id);
    s.classList.toggle("done", done);
    s.classList.toggle("active", active);
  };
  mark("step1", hasName, !hasName);
  mark("step2", hasChats, hasName && !hasChats);
  mark("step3", false, hasName && hasChats);

  document.getElementById("addedList").innerHTML = state.chats
    .map((c) => `<li>✓ ${esc(c.name)} <small>${c.totalCount} messages</small></li>`)
    .join("");
  document.getElementById("step3Hint").textContent = !hasName
    ? "Fill in step 1 first."
    : !hasChats
      ? "Add a chat in step 2 first."
      : pending
        ? `Ready to read ${pending} chat${pending > 1 ? "s" : ""}. Takes about 10–60 seconds.`
        : "All chats are already read.";
}

// ---------- Item card ----------
function dueChip(it) {
  if (!it.due) return it.deadline ? `<span class="chip due">${ICONS.clock}${esc(it.deadline)}</span>` : "";
  const c = countdown(it.due);
  const cls = it.done || it.answered ? "" : c.late ? "late" : c.urgent ? "soon" : "";
  return `<span class="chip due ${cls}">${ICONS.clock}${esc(fmtDue(it.due))} · ${esc(c.text)}</span>`;
}

export function card(it, { showChat }) {
  const by = it.answeredBy === "ME" || it.answeredBy === "You" ? "You already replied" : `${esc(it.answeredBy)} already answered`;
  const answered = it.answered ? `<p class="answered">✓ ${by}${it.answerText ? `: “${esc(it.answerText)}”` : ""}</p>` : "";
  const a = ACTIONS[actionOf(it)];

  return `
    <article class="card ${it.answered || it.done ? "muted" : ""}">
      <span class="card-icon ${a.tone}">${ICONS[actionOf(it)]}</span>
      <div class="card-body">
        <div class="card-kicker"><span class="kicker ${a.tone}">${a.label}</span>${showChat ? `<span class="chat-tag">${chatDot(it)}${esc(it.chatName)}</span>` : ""}</div>
        <p class="summary">${esc(it.summary)}</p>
        <div class="chips">${dueChip(it)}</div>
        ${answered}
        <p class="meta">${it.custom ? SOURCE.mine : `From ${esc(it.msg.sender)} · ${fmtSent(it.msg.date)} · ${SOURCE[it.source]}`}${it.moved ? " · date changed by you" : ""}</p>
        ${it.custom ? "" : `<details><summary>Show original message</summary><p class="orig">${esc(it.msg.text)}</p></details>`}
      </div>
      <button class="tick ${it.done ? "on" : ""}" data-done="${it.key}" aria-pressed="${it.done}" title="${it.done ? "Mark not done" : "Mark as done"}">${it.done ? "✓ Done" : "Mark done"}</button>
    </article>`;
}

function list(items, opts, emptyText) {
  if (!items.length) return `<div class="empty-box">${emptyText}</div>`;
  const open = items.filter(isOpen);
  const closed = items.filter((i) => !isOpen(i));
  return (
    (open.length ? open.map((i) => card(i, opts)).join("") : `<div class="empty-box">All handled 🎉</div>`) +
    (closed.length
      ? `<details class="closed"><summary>Already answered or done (${closed.length})</summary>${closed.map((i) => card(i, opts)).join("")}</details>`
      : "")
  );
}

// ---------- Up next ----------
function upNext(items) {
  const now = new Date();
  const soon = items
    .filter((i) => i.due && isOpen(i))
    .sort((a, b) => a.due.date - b.due.date)
    .filter((i) => i.due.date >= new Date(now.getTime() - 3 * 86400000)) // ignore very old overdue
    .slice(0, 3);
  if (!soon.length) return "";
  return `
    <section class="upnext" aria-label="Up next">
      <h2 class="section-label">Up next</h2>
      <div class="upnext-row">${soon
        .map((it) => {
          const c = countdown(it.due);
          const a = ACTIONS[actionOf(it)];
          return `
          <button class="next-card ${a.tone} ${c.late ? "late" : c.urgent ? "soon" : ""}" data-open-day="${dayKey(it.due.date)}">
            <span class="next-top"><span class="act-dot ${a.tone}">${ICONS[actionOf(it)]}</span><span class="next-when">${esc(c.text)}</span></span>
            <span class="next-what">${esc(it.summary)}</span>
            <span class="next-date">${esc(fmtDue(it.due))} · ${chatDot(it)}${esc(it.chatName)}</span>
          </button>`;
        })
        .join("")}</div>
    </section>`;
}

// ---------- Dates: calendar + timeline ----------
function filterChips(items, state) {
  const used = [...new Set(items.map(actionOf))];
  if (used.length < 2) return "";
  return `<div class="filters" role="group" aria-label="Show or hide types">
    <span class="filters-label">Types</span>
    ${used
      .map((t) => {
        const on = !state.hiddenTypes.has(t);
        return `<button class="filter ${on ? "on" : ""}" data-filter="${t}" aria-pressed="${on}" title="${on ? "Hide" : "Show"} ${ACTIONS[t].label}">
          <span class="act-dot ${ACTIONS[t].tone}">${ICONS[t]}</span>${ACTIONS[t].label}<span class="filter-n">${items.filter((i) => actionOf(i) === t).length}</span></button>`;
      })
      .join("")}
  </div>`;
}

function timeline(items, opts) {
  const byBucket = {};
  for (const it of items) (byBucket[dueBucket(it.due)] ||= []).push(it);
  return BUCKET_ORDER.filter((b) => byBucket[b])
    .map((b) => {
      const sorted = byBucket[b].sort((x, y) => (x.due?.date ?? x.msg.date) - (y.due?.date ?? y.msg.date));
      return `
        <div class="bucket ${b === "Overdue" ? "overdue" : ""}">
          <h4>${b}</h4>
          <ol class="tl">${sorted
            .map((it) => {
              const a = ACTIONS[actionOf(it)];
              return `
            <li class="${isOpen(it) ? "" : "muted"}">
              <span class="tl-icon ${a.tone}">${ICONS[actionOf(it)]}</span>
              <div class="tl-main">
                <span class="tl-when">${it.due ? esc(fmtDue(it.due)) : esc(it.deadline || "")}${it.due && isOpen(it) ? ` · <span class="${countdown(it.due).late ? "late-text" : ""}">${esc(countdown(it.due).text)}</span>` : ""}</span>
                <span class="tl-what"><span class="kicker ${a.tone}">${a.label}</span> ${esc(it.summary)}</span>
                ${opts.showChat ? `<span class="chat-tag">${chatDot(it)}${esc(it.chatName)}</span>` : ""}
              </div>
              <button class="tick small ${it.done ? "on" : ""}" data-done="${it.key}" aria-pressed="${it.done}">${it.done ? "✓" : "Done"}</button>
            </li>`;
            })
            .join("")}</ol>
        </div>`;
    })
    .join("");
}

function chatChips(items, state) {
  const chats = [];
  for (const it of items) if (!chats.some((c) => c.name === it.chatName)) chats.push({ name: it.chatName, color: it.chatColor });
  if (chats.length < 2) return "";
  return `<div class="filters chats" role="group" aria-label="Show or hide chats">
    <span class="filters-label">Chats</span>
    ${chats
      .map((c) => {
        const on = !state.hiddenChats.has(c.name);
        return `<button class="filter chat-filter ${on ? "on" : ""}" data-filter-chat="${esc(c.name)}" aria-pressed="${on}" style="--cc:${c.color}">
          <span class="chat-dot"></span>${esc(c.name)}</button>`;
      })
      .join("")}
  </div>`;
}

function byDayMap(items) {
  const m = {};
  for (const it of items) if (it.due) (m[dayKey(it.due.date)] ||= []).push(it);
  for (const k in m) m[k].sort((a, b) => a.due.date - b.due.date);
  return m;
}

// Little draggable icon for one item on the calendar.
function dragIcon(it) {
  const a = ACTIONS[actionOf(it)];
  return `<span class="drag ${isOpen(it) ? "" : "faded"}" draggable="true" data-drag="${it.key}" style="--cc:${it.chatColor || "#868e96"}" title="${esc(it.summary)} (${esc(it.chatName)}). Drag to move">
    <span class="act-dot ${a.tone}">${ICONS[actionOf(it)]}</span></span>`;
}

// Hover / focus preview inside each day.
function peekList(dayItems) {
  return `<span class="cal-pop" role="tooltip">${dayItems
    .slice(0, 4)
    .map((it) => `<span class="pop-row ${isOpen(it) ? "" : "faded"}"><span class="act-dot ${ACTIONS[actionOf(it)].tone}">${ICONS[actionOf(it)]}</span>
      <span><b>${it.due.hasTime ? esc(fmtTime(it.due.date)) + " · " : ""}</b>${esc(it.summary)}<span class="pop-chat">${chatDot(it)}${esc(it.chatName)}</span></span></span>`)
    .join("")}${dayItems.length > 4 ? `<span class="pop-more">+${dayItems.length - 4} more</span>` : ""}</span>`;
}

function monthGrid(items, state) {
  const month = state.calMonth;
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday-first grid
  const todayKey = dayKey(new Date());
  const today0 = new Date(new Date().toDateString());
  const byDay = byDayMap(items);

  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<div class="cal-cell blank" aria-hidden="true"></div>`);
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(month.getFullYear(), month.getMonth(), d);
    const key = dayKey(date);
    const dayItems = byDay[key] || [];
    const open = dayItems.filter(isOpen);
    const late = date < today0 && open.length;
    const lead0 = open[0] || dayItems[0];
    const tone = lead0 ? ACTIONS[actionOf(lead0)].tone : "";
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const label = `${date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}: ${dayItems.length ? `${dayItems.length} item${dayItems.length > 1 ? "s" : ""}` : "nothing due"}`;
    cells.push(`
      <div class="cal-cell ${tone} ${weekend ? "weekend" : ""} ${key === todayKey ? "today" : ""} ${dayItems.length ? "has" : ""} ${late ? "late" : ""} ${dayItems.length && !open.length ? "all-done" : ""}"
        role="gridcell" tabindex="${key === (state.calFocus || todayKey) ? 0 : -1}" data-open-day="${key}" data-drop-day="${key}" aria-label="${esc(label)}">
        <span class="cal-top"><span class="cal-num">${d}</span>${key === todayKey ? `<span class="today-tag">Today</span>` : ""}${open.length > 1 ? `<span class="cal-count">${open.length}</span>` : ""}${dayItems.length && !open.length ? `<span class="cal-done">✓</span>` : ""}</span>
        ${dayItems.length ? `<span class="cal-icons">${dayItems.slice(0, 4).map(dragIcon).join("")}${dayItems.length > 4 ? `<span class="cal-more">+${dayItems.length - 4}</span>` : ""}</span>
        ${peekList(dayItems)}` : `<span class="cal-add" aria-hidden="true">+</span>`}
      </div>`);
  }
  return `<div class="cal-grid" role="grid" aria-label="Month">
    ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="cal-dow" role="columnheader">${d}</div>`).join("")}
    ${cells.join("")}</div>`;
}

function weekGrid(items, state) {
  const start = state.calWeek;
  const todayKey = dayKey(new Date());
  const byDay = byDayMap(items);
  const cols = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = dayKey(date);
    const dayItems = byDay[key] || [];
    cols.push(`
      <div class="week-col ${key === todayKey ? "today" : ""}" data-drop-day="${key}">
        <button class="week-head" data-open-day="${key}">
          <span class="week-dow">${date.toLocaleDateString([], { weekday: "short" })}</span>
          <span class="week-num">${date.getDate()}</span>
        </button>
        <div class="week-items">
          ${dayItems
            .map((it) => {
              const a = ACTIONS[actionOf(it)];
              return `<div class="week-item ${a.tone} ${isOpen(it) ? "" : "faded"}" draggable="true" data-drag="${it.key}" data-open-day="${key}">
                <span class="week-time">${it.due.hasTime ? esc(fmtTime(it.due.date)) : "All day"}</span>
                <span class="week-what">${ICONS[actionOf(it)]} ${esc(it.summary)}</span>
                <span class="week-chat">${chatDot(it)}${esc(it.chatName)}</span>
              </div>`;
            })
            .join("")}
          <button class="week-add" data-open-day="${key}" aria-label="Add a to-do on ${date.toDateString()}">+ Add</button>
        </div>
      </div>`);
  }
  return `<div class="week-grid">${cols.join("")}</div>`;
}

function calendar(allDated, state) {
  const items = allDated.filter((i) => !state.hiddenTypes.has(actionOf(i)) && !state.hiddenChats.has(i.chatName));
  const isWeek = state.calView === "week";
  let label;
  if (isWeek) {
    const s = state.calWeek, e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    label = `${s.toLocaleDateString([], { day: "numeric", month: "short" })} – ${e.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;
  } else {
    label = state.calMonth.toLocaleDateString([], { month: "long", year: "numeric" });
  }
  const inRange = items.filter((i) => {
    if (!i.due) return false;
    if (isWeek) { const d = i.due.date - state.calWeek; return d >= 0 && d < 7 * 86400000; }
    return i.due.date.getMonth() === state.calMonth.getMonth() && i.due.date.getFullYear() === state.calMonth.getFullYear();
  });
  const today0 = new Date(new Date().toDateString());
  const overdue = inRange.filter((i) => isOpen(i) && i.due.date < today0).length;
  const doneN = inRange.filter((i) => !isOpen(i)).length;
  return `
    <div class="cal">
      <div class="cal-head">
        <div class="cal-title">
          <h3>${label}</h3>
          <div class="cal-stats">
            <span class="cs">${inRange.length} date${inRange.length === 1 ? "" : "s"}</span>
            ${overdue ? `<span class="cs late">${overdue} overdue</span>` : ""}
            ${doneN ? `<span class="cs done">${doneN} done</span>` : ""}
          </div>
        </div>
        <div class="cal-nav">
          <div class="segmented small" role="group" aria-label="Calendar view">
            <button data-cal-view="month" aria-pressed="${!isWeek}">Month</button>
            <button data-cal-view="week" aria-pressed="${isWeek}">Week</button>
          </div>
          <button class="icon-btn" data-cal-nav="-1" aria-label="Previous ${isWeek ? "week" : "month"}">‹</button>
          <button class="ghost" data-cal-nav="today">Today</button>
          <button class="icon-btn" data-cal-nav="1" aria-label="Next ${isWeek ? "week" : "month"}">›</button>
        </div>
      </div>
      <div class="filter-rows">${chatChips(allDated, state)}${filterChips(allDated, state)}</div>
      ${isWeek ? weekGrid(items, state) : monthGrid(items, state)}
      <p class="hint center cal-tips">Hover a day to preview · click any day to open it or add a to-do · drag an icon to another day to move it</p>
    </div>`;
}

function datesView(items, state, opts) {
  const undated = items.filter((i) => !i.due && !state.hiddenChats.has(i.chatName));
  const toggle = `
    <div class="dates-bar">
      <div class="segmented" role="group" aria-label="Dates view">
        <button data-dates-mode="calendar" aria-pressed="${state.datesMode === "calendar"}">${ICONS.calendar} Calendar</button>
        <button data-dates-mode="list" aria-pressed="${state.datesMode === "list"}">${ICONS.clock} Timeline</button>
      </div>
      ${items.some((i) => i.due) ? `<button id="icsAllBtn" class="ghost">Add all to Google / Outlook (.ics)</button>` : ""}
    </div>`;
  if (state.datesMode === "list") {
    const shown = items.filter((i) => !state.hiddenChats.has(i.chatName));
    return toggle + (shown.length ? timeline(shown, opts) : `<div class="empty-box">No dates or deadlines found.</div>`);
  }
  return (
    toggle +
    calendar(items.filter((i) => i.due), state) +
    (undated.length ? `<details class="closed"><summary>No exact date (${undated.length})</summary>${undated.map((i) => card(i, opts)).join("")}</details>` : "")
  );
}

// ---------- Day pop-up ----------
const toDateInput = (d) => dayKey(d);
const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function renderDayDialog(state, key, allItems) {
  const items = allItems.filter((i) => i.due && dayKey(i.due.date) === key).sort((a, b) => a.due.date - b.due.date);
  const date = new Date(key + "T00:00");
  const title = date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  const open = items.filter(isOpen).length;

  const rows = items
    .map(
      (it) => `
      <div class="dlg-item">
        ${card(it, { showChat: true })}
        <details class="move">
          <summary>${it.custom ? "Edit or delete" : "Wrong date? Move it"}</summary>
          <form class="move-form" data-move="${it.key}">
            <label>Date <input type="date" name="date" value="${toDateInput(it.due.date)}" required /></label>
            <label>Time <input type="time" name="time" value="${it.due.hasTime ? toTimeInput(it.due.date) : ""}" /></label>
            <button type="submit">Save</button>
            ${it.custom ? `<button type="button" class="ghost danger" data-delete="${it.key}">Delete</button>` : ""}
          </form>
        </details>
      </div>`
    )
    .join("");

  return `
    <header class="dlg-head">
      <div>
        <p class="dlg-kicker">${items.length ? (open ? `${open} thing${open > 1 ? "s" : ""} to do` : "All done for this day 🎉") : "Free day"}</p>
        <h2>${esc(title)}</h2>
      </div>
      <button class="icon-btn" data-close-dialog aria-label="Close">${ICONS.close}</button>
    </header>
    <div class="dlg-body">
      ${rows || `<div class="empty-box">Nothing due this day.</div>`}
      <form class="add-form" data-add-day="${key}">
        <h3>Add your own to-do</h3>
        <p class="hint">Only kept in this tab, never uploaded.</p>
        <div class="add-row">
          <input name="text" placeholder="Print the PPT handouts" required maxlength="120" aria-label="What to do" />
          <input type="time" name="time" aria-label="Time (optional)" />
          <button type="submit" class="primary">Add</button>
        </div>
      </form>
    </div>`;
}

// ---------- Main view ----------
export function renderView(state, el) {
  const isAll = state.selected === "all";
  const chats = isAll ? state.chats : state.chats.filter((c) => c.id === state.selected);
  const items = chats.flatMap((c) => c.items).concat(state.custom); // your own to-dos show everywhere
  const g = groups(items);
  const opts = { showChat: isAll && state.chats.length > 1 };
  const busy = chats.some((c) => c.status === "analyzing");
  const pending = state.chats.filter((c) => c.status === "pending" || c.status === "error").length;

  el.viewTitle.textContent = isAll ? "All chats" : chats[0]?.name || "";
  const thisWeek = g.dates.filter((i) => i.due && isOpen(i) && ["Overdue", "Today", "Tomorrow", "This week"].includes(dueBucket(i.due))).length;
  el.viewSub.innerHTML = busy
    ? `<span class="spinner"></span> Gemini Nano is reading on your laptop. Results appear as it goes.`
    : items.length
      ? `${g.openNeeds.length ? `<b>${g.openNeeds.length}</b> thing${g.openNeeds.length > 1 ? "s" : ""} need you` : "Nothing needs you right now"} · <b>${thisWeek}</b> due this week`
      : chats.some((c) => c.status === "pending")
        ? "Not read yet. Click <b>Catch up</b>."
        : "Nothing important. You're all caught up 🎉";

  el.analyzeBtn2.hidden = !pending;
  el.analyzeBtn2.textContent = `Catch up on ${pending} new chat${pending > 1 ? "s" : ""}`;

  el.tldr.innerHTML =
    chats
      .filter((c) => c.tldr)
      .map((c) => `<div class="tldr"><span class="tldr-label">✨ In short${opts.showChat ? ` · ${esc(c.name)}` : ""}</span><p>${esc(c.tldr)}</p></div>`)
      .join("") + upNext(items);

  const stats = [
    ["needs", "needs", "Needs you", g.openNeeds.length, "Asked of you"],
    ["dates", "calendar", "Dates", g.dates.length, `${thisWeek} this week`],
    ["group", "group", "Group asks", g.openGroup.length, "Open questions"],
    ["decisions", "decision", "Decisions", g.decisions.length, "Made by the group"],
  ];
  el.statCards.innerHTML = stats
    .map(
      ([id, icon, label, n, sub]) => `
      <button class="stat-card s-${id} ${state.tab === id ? "active" : ""}" role="tab" aria-selected="${state.tab === id}" data-tab="${id}">
        <span class="stat-icon">${ICONS[icon]}</span>
        <span class="stat-n">${n}</span>
        <span class="stat-label">${label}</span>
        <span class="stat-sub">${sub}</span>
      </button>`
    )
    .join("");

  el.tabBody.innerHTML = {
    needs: () => list(g.needs, opts, "Nothing aimed at you 🎉"),
    // The calendar always combines every chat, so clashes across groups are visible.
    dates: () => datesView(state.chats.flatMap((c) => c.items).concat(state.custom).filter((i) => i.due || i.deadline), state, { showChat: true }),
    group: () => list(g.group, opts, "No open questions to the group."),
    decisions: () => list(g.decisions, opts, "No decisions found."),
  }[state.tab]();

  el.draftSection.hidden = g.openNeeds.length === 0 || busy;
}

export function renderDrafts(drafts, itemsByKey) {
  if (!drafts.length) return `<div class="empty-box">Gemini didn't return any drafts. Try again.</div>`;
  return drafts
    .map((d) => {
      const it = itemsByKey[d.key];
      return `
      <article class="draft-card">
        <p class="meta">Reply to ${esc(it.msg.sender)} in ${esc(it.chatName)}: “${esc(it.summary)}”</p>
        <p class="draft">${esc(d.reply)}</p>
        <button class="copy" data-text="${esc(d.reply)}">Copy</button>
      </article>`;
    })
    .join("");
}
