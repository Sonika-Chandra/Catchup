// parser.js — turns an Android WhatsApp "Export chat" .txt into a list of messages.
//
// Example input line:
//   27/11/2026, 10:32 am - Riya: did anyone finish the DSA sheet?
// Output object:
//   { date: Date, sender: "Riya", text: "did anyone finish the DSA sheet?", isMedia: false }

// Matches the START of a new message line:
//   group 1 = date  (dd/mm/yyyy)
//   group 2 = time  (h:mm)
//   group 3 = am/pm (optional, in case a phone exports 24-hour time)
//   group 4 = everything after " - " (sender + text, OR a system line)
// Note: \s also matches the hidden narrow no-break space ( ) before "am".
const LINE_START = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),\s(\d{1,2}):(\d{2})\s?([ap]m)?\s-\s(.*)$/i;

// Invisible direction marks WhatsApp sometimes sprinkles into exports.
const INVISIBLE = /[‎‏﻿]/g;

// Lines whose text means "nothing useful to read".
const MEDIA_MARKERS = ["<Media omitted>", "This message was deleted", "You deleted this message"];

function toDate(day, month, year, hour, minute, ampm) {
  let h = Number(hour);
  if (ampm) {
    const isPm = ampm.toLowerCase() === "pm";
    if (isPm && h !== 12) h += 12; // 1 pm -> 13
    if (!isPm && h === 12) h = 0;  // 12 am -> 0 (midnight)
  }
  // JS months are 0-based, so November is 10.
  return new Date(Number(year), Number(month) - 1, Number(day), h, Number(minute));
}

export function parseChat(rawText) {
  const lines = rawText.replace(INVISIBLE, "").split(/\r?\n/);
  const messages = [];
  let skippedSystem = 0;

  for (const line of lines) {
    const match = line.match(LINE_START);

    // Case 1: no date at the start -> it continues the previous message.
    if (!match) {
      const last = messages[messages.length - 1];
      if (last && line.trim() !== "") last.text += "\n" + line;
      continue;
    }

    const [, day, month, year, hour, minute, ampm, rest] = match;

    // Case 2: "Sender: text". Split on the FIRST ": " only,
    // because the message text itself may contain colons (e.g. "deadline: 5pm").
    const sepIndex = rest.indexOf(": ");
    if (sepIndex === -1) {
      // Case 3: system line like "Riya added Sam" — no sender, skip it.
      skippedSystem++;
      continue;
    }

    const sender = rest.slice(0, sepIndex).trim();
    const text = rest.slice(sepIndex + 2).trim();

    messages.push({
      date: toDate(day, month, year, hour, minute, ampm),
      sender,
      text,
      isMedia: MEDIA_MARKERS.some((m) => text.includes(m)),
    });
  }

  return { messages, skippedSystem };
}
