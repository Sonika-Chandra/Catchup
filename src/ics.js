// ics.js — builds a calendar file (.ics) that Google Calendar, Outlook and
// Apple Calendar can all import. Created in the browser, never uploaded.

const pad = (n) => String(n).padStart(2, "0");

// "Floating" local time (no time zone), so 5 pm stays 5 pm wherever you open it.
function stamp(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
function dateOnly(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}
// Calendar text must escape commas, semicolons, backslashes and newlines.
function esc(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// DTSTAMP must be in UTC ("Z" at the end).
function utcStamp(d) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildIcs(items) {
  const now = utcStamp(new Date());
  const events = items
    .filter((it) => it.due)
    .map((it) => {
      const start = it.due.date;
      const when = it.due.hasTime
        ? [`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 30 * 60000))}`]
        : [`DTSTART;VALUE=DATE:${dateOnly(start)}`,
           `DTEND;VALUE=DATE:${dateOnly(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1))}`];
      return [
        "BEGIN:VEVENT",
        `UID:catchup-${it.key}-${start.getTime()}@catchup`,
        `DTSTAMP:${now}`,
        ...when,
        `SUMMARY:${esc(it.summary)}`,
        `DESCRIPTION:${esc(`From the group "${it.chatName}" (added by CatchUp)`)}`,
        "END:VEVENT",
      ].join("\r\n");
    });

  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CatchUp//EN", ...events, "END:VCALENDAR"].join("\r\n");
}

export function downloadIcs(items, filename = "catchup-deadlines.ics") {
  const blob = new Blob([buildIcs(items)], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
