// icons.js — "what do I have to do?" for each item, as an action type with
// its own icon and colour. Plain keyword rules, so it's instant and offline.

// Icons from Tabler Icons (MIT licence, tabler.io/icons), outline style.
const svg = (body) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  submit: svg("<path d=\"M10 14l11 -11\"/> <path d=\"M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5\"/>"), // tabler: send
  pay: svg("<path d=\"M18 5h-11h3a4 4 0 0 1 0 8h-3l6 6\"/> <path d=\"M7 9l11 0\"/>"), // tabler: currency-rupee
  bring: svg("<path d=\"M5 18v-6a6 6 0 0 1 6 -6h2a6 6 0 0 1 6 6v6a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3\"/> <path d=\"M10 6v-1a2 2 0 1 1 4 0v1\"/> <path d=\"M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4\"/> <path d=\"M11 10h2\"/>"), // tabler: backpack
  attend: svg("<path d=\"M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M16 3l0 4\"/> <path d=\"M8 3l0 4\"/> <path d=\"M4 11l16 0\"/> <path d=\"M8 15h2v2h-2l0 -2\"/>"), // tabler: calendar-event
  reply: svg("<path d=\"M15.02 19.52c-2.341 .736 -5 .606 -7.32 -.52l-4.7 1l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c1.649 1.407 2.575 3.253 2.742 5.152\"/> <path d=\"M19 22v.01\"/> <path d=\"M19 19a2.003 2.003 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483\"/>"), // tabler: message-circle-question
  event: svg("<path d=\"M4 5h2\"/> <path d=\"M5 4v2\"/> <path d=\"M11.5 4l-.5 2\"/> <path d=\"M18 5h2\"/> <path d=\"M19 4v2\"/> <path d=\"M15 9l-1 1\"/> <path d=\"M18 13l2 -.5\"/> <path d=\"M18 19h2\"/> <path d=\"M19 18v2\"/> <path d=\"M14 16.518l-6.518 -6.518l-4.39 9.58a1 1 0 0 0 1.329 1.329l9.579 -4.39\"/>"), // tabler: confetti
  info: svg("<path d=\"M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6\"/> <path d=\"M9 17v1a3 3 0 0 0 6 0v-1\"/>"), // tabler: bell
  decision: svg("<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M9 12l2 2l4 -4\"/>"), // tabler: circle-check
  task: svg("<path d=\"M9 11l3 3l8 -8\"/> <path d=\"M20 12v6a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h9\"/>"), // tabler: checkbox
  needs: svg("<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\"/> <path d=\"M16 12v1.5a2.5 2.5 0 0 0 5 0v-1.5a9 9 0 1 0 -5.5 8.28\"/>"), // tabler: at
  calendar: svg("<path d=\"M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12\"/> <path d=\"M16 3v4\"/> <path d=\"M8 3v4\"/> <path d=\"M4 11h16\"/>"), // tabler: calendar
  group: svg("<path d=\"M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1\"/> <path d=\"M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M17 10h2a2 2 0 0 1 2 2v1\"/> <path d=\"M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M3 13v-1a2 2 0 0 1 2 -2h2\"/>"), // tabler: users-group
  close: svg("<path d=\"M18 6l-12 12\"/> <path d=\"M6 6l12 12\"/>"), // tabler: x
  help: svg("<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 16v.01\"/> <path d=\"M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483\"/>"), // tabler: help-circle
  clock: svg("<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 7v5l3 3\"/>"), // tabler: clock
};

// label = the verb shown on the card; tone = CSS colour class
export const ACTIONS = {
  pay: { label: "Pay", tone: "t-pay" },
  submit: { label: "Submit / send", tone: "t-submit" },
  bring: { label: "Bring / return", tone: "t-bring" },
  attend: { label: "Attend", tone: "t-attend" },
  reply: { label: "Reply", tone: "t-reply" },
  event: { label: "Event", tone: "t-event" },
  info: { label: "Heads-up", tone: "t-info" },
  decision: { label: "Decided", tone: "t-decision" },
  task: { label: "To do", tone: "t-task" },
};

// First rule that matches wins, so the more specific ones come first.
const RULES = [
  ["pay", /\b(pay|paid|fees?|money|upi|gpay|transfer|rs\.?|rupees|₹|\d+\s?\/-)/],
  ["bring", /\b(bring|return|carry|give back|lend|borrow|charger|iron|extension board|bottle|umbrella)\b/],
  ["submit", /\b(submit|submission|send|sent|upload|mail|email|ppt|slides|record|assignment|report|deadline|due)\b/],
  ["attend", /\b(call|meet|meeting|review|class|lecture|lab session|viva|exam|test|presentation|demo|practice|rehearsal)\b/],
  ["event", /\b(movie|party|trip|outing|fest|birthday|dinner|lunch|treat|match|concert)\b/],
  ["info", /\b(timings?|changed?|cancel+ed|postponed|rescheduled|holiday|reminder|notice|fyi)\b/],
];

export function actionOf(it) {
  const text = `${it.summary} ${it.msg?.text || ""}`.toLowerCase();
  // A question with no date is something to answer ("which slides are u doing?")
  // …but "can u do the slides?" / "pls send…" is a request, not just a question.
  const isRequest = /\b(can|could|will|would) (u|you)\b|\bpls\b|\bplz\b|\bplease\b/.test(text);
  if (it.reasons?.question && !it.reasons?.deadline && !it.decision && !isRequest) return "reply";
  for (const [type, re] of RULES) if (re.test(text)) return type;
  if (it.decision) return "decision";
  if ((it.for_me || it.for_everyone) && it.reasons?.question) return "reply";
  return "task";
}

export function actionBadge(it, { withLabel = true } = {}) {
  const type = actionOf(it);
  const a = ACTIONS[type];
  return `<span class="act ${a.tone}" title="${a.label}">${ICONS[type]}${withLabel ? `<span>${a.label}</span>` : ""}</span>`;
}

export function actionDot(it) {
  const type = actionOf(it);
  const a = ACTIONS[type];
  return `<span class="act-dot ${a.tone}" title="${a.label}">${ICONS[type]}</span>`;
}

// "in 6 h", "tomorrow", "2 days overdue"…
export function countdown(due, now = new Date()) {
  const ms = due.date - now;
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((day0(due.date) - day0(now)) / 86400000);
  if (due.hasTime && ms > 0 && ms < 24 * 3600 * 1000 && days <= 1) {
    const h = Math.round(ms / 3600000);
    return { text: h < 1 ? "within the hour" : `in ${h} h`, urgent: true };
  }
  if (days < 0 || (due.hasTime && ms < 0 && days === 0)) {
    const n = Math.max(1, -days);
    return { text: days === 0 ? "earlier today" : `${n} day${n > 1 ? "s" : ""} overdue`, late: true };
  }
  if (days === 0) return { text: "today", urgent: true };
  if (days === 1) return { text: "tomorrow", urgent: true };
  return { text: `in ${days} days` };
}
