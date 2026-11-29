// dates.js — turns fuzzy deadline words into real dates, using the
// timestamp of the message they were written in.
//   "friday" said on Thu 26 Nov  -> Fri 27 Nov
//   "tmrw 5pm"                    -> next day, 17:00
//   "30th"                        -> 30th of this month (or next, if already past)
//   "sunday 11:59pm"              -> that Sunday, 23:59

const WEEKDAYS = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5, saturday: 6, sat: 6,
};

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function findTime(text) {
  const t = text.toLowerCase();
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s?(am|pm)\b/);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3] === "pm") h += 12;
    return { h, min: Number(m[2] || 0) };
  }
  const h24 = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24) return { h: Number(h24[1]), min: Number(h24[2]) };
  if (/\b(midnight|eod|end of (the )?day)\b/.test(t)) return { h: 23, min: 59 };
  if (/\bnoon\b/.test(t)) return { h: 12, min: 0 };
  if (/\btonight\b/.test(t)) return { h: 21, min: 0 };
  if (/\bmorning\b/.test(t)) return { h: 9, min: 0 };
  if (/\b(evening)\b/.test(t)) return { h: 18, min: 0 };
  if (/\bnight\b/.test(t)) return { h: 21, min: 0 };
  return null;
}

function findDay(text, base) {
  const t = text.toLowerCase();
  const day0 = startOfDay(base);

  if (/\bday after (tmrw|tmr|tomorrow)\b/.test(t)) return addDays(day0, 2);
  if (/\b(tmrw|tmr|tomorrow|tomo)\b/.test(t)) return addDays(day0, 1);
  if (/\b(today|tonight|eod|asap)\b/.test(t)) return day0;

  // dd/mm or dd/mm/yyyy (Indian order)
  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (dm) {
    let year = dm[3] ? Number(dm[3].length === 2 ? "20" + dm[3] : dm[3]) : base.getFullYear();
    const d = new Date(year, Number(dm[2]) - 1, Number(dm[1]));
    if (!dm[3] && d < day0) d.setFullYear(year + 1);
    return d;
  }

  // "30th", "1st"
  const ord = t.match(/\b(\d{1,2})(st|nd|rd|th)\b/);
  if (ord) {
    const n = Number(ord[1]);
    let d = new Date(base.getFullYear(), base.getMonth(), n);
    if (d < day0) d = new Date(base.getFullYear(), base.getMonth() + 1, n);
    return d;
  }

  // weekday names: the next one on or after the message's day ("next friday" skips a week)
  const wd = t.match(/\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thurs?|thu|fri|sat|sun)\b/);
  if (wd) {
    const target = WEEKDAYS[wd[2]];
    let diff = (target - day0.getDay() + 7) % 7;
    if (wd[1] && diff === 0) diff = 7; // "next friday" said on a Friday = a week later
    return addDays(day0, diff);
  }
  return null;
}

/**
 * @param texts  phrases to try in order, e.g. [aiDeadline, originalMessage]
 * @param base   Date the message was sent
 * @returns { date: Date, hasTime: boolean } or null
 */
export function resolveDue(texts, base) {
  for (const text of texts.filter(Boolean)) {
    const day = findDay(text, base);
    if (!day) continue;
    const time = findTime(text);
    if (time) day.setHours(time.h, time.min);
    return { date: day, hasTime: Boolean(time) };
  }
  return null;
}

// Groups a due date relative to "now", for the timeline headings.
export function dueBucket(due, now = new Date()) {
  if (!due) return "No exact date";
  const today = startOfDay(now);
  const d = startOfDay(due.date);
  const days = Math.round((d - today) / 86400000);
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return "This week";
  return "Later";
}

export const BUCKET_ORDER = ["Overdue", "Today", "Tomorrow", "This week", "Later", "No exact date"];
