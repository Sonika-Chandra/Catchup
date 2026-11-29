// privacy.js — the "airlock": swaps real names and phone numbers for
// placeholders before anything is sent to the cloud, and swaps them back after.

import { isNameMatch } from "./filter.js";

const PHONE = /\+?\d[\d\s-]{8,}\d/g;

export function createMasker(profile, senders) {
  const map = []; // [{ real, fake }]
  const myNames = [profile.name, profile.chatName, "You", ...profile.nicknames].filter(Boolean);
  myNames.forEach((n) => map.push({ real: n, fake: "ME" }));
  const myAliases = myNames.flatMap((n) => n.toLowerCase().split(/\s+/)).filter((a) => a.length > 1);

  let i = 1;
  [...new Set(senders)].forEach((s) => {
    if (!map.some((m) => m.real.toLowerCase() === s.toLowerCase())) {
      map.push({ real: s, fake: `Person ${i++}` });
    }
  });

  // Longest names first, so "Sonika Chandra" is replaced before "Sonika".
  map.sort((a, b) => b.real.length - a.real.length);

  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function mask(text) {
    let out = text.replace(PHONE, "[number]");
    for (const { real, fake } of map) {
      out = out.replace(new RegExp(`@?\\b${escape(real)}\\b`, "gi"), fake);
    }
    // Also catch misspellings of YOUR name ("Sonkia", "@soni") with the fuzzy matcher.
    out = out.replace(/@?[A-Za-z]+/g, (word) => {
      const w = word.replace(/^@/, "").toLowerCase();
      return myAliases.some((a) => isNameMatch(w, a)) ? "ME" : word;
    });
    return out;
  }

  function unmask(text) {
    let out = text;
    // Replace "Person 10" before "Person 1", so sort by fake length too.
    const others = map.filter((m) => m.fake !== "ME").sort((a, b) => b.fake.length - a.fake.length);
    for (const { real, fake } of others) {
      out = out.replace(new RegExp(`\\b${escape(fake)}\\b`, "g"), real);
    }
    return out; // "ME" stays as-is in drafts written from your point of view
  }

  return { mask, unmask };
}

// ---------- Hide phone numbers from everything CatchUp keeps or shows ----------
// Unsaved contacts appear in WhatsApp as their phone number. CatchUp replaces
// them as soon as a chat is analyzed, so no number is kept in memory or shown.
const PHONE_ANY = /\+?\d[\d\s()-]{8,}\d/g;
const isPhone = (s) => /^\s*\+?[\d\s()-]{9,}\s*$/.test(s);

// "+91 98765 43210" -> "Unsaved contact ··10" (last 2 digits only, to tell people apart)
export function safeSender(sender) {
  if (!isPhone(sender)) return sender;
  const digits = sender.replace(/\D/g, "");
  return `Unsaved contact ··${digits.slice(-2)}`;
}

// Any phone number inside a message -> "[number hidden]"
export function hideNumbers(text) {
  return String(text).replace(PHONE_ANY, "[number hidden]");
}

// Clean one analyzed item in place (sender, message, summary, context, answers).
export function scrubItem(it) {
  it.msg = { ...it.msg, sender: safeSender(it.msg.sender), text: hideNumbers(it.msg.text) };
  it.summary = hideNumbers(it.summary);
  if (it.context) {
    it.context = it.context.map((line) => {
      const i = line.indexOf(": ");
      return i === -1 ? hideNumbers(line) : `${safeSender(line.slice(0, i))}: ${hideNumbers(line.slice(i + 2))}`;
    });
  }
  if (it.answeredBy) it.answeredBy = safeSender(it.answeredBy);
  if (it.answerText) it.answerText = hideNumbers(it.answerText);
  return it;
}

// A chat "name" that is really a list of members ("Abhinandan, Deekshitha, ~Aadya…")
// gets replaced, so other people's names are never shown or used as a title.
export function safeChatName(name, fallbackNumber) {
  const t = String(name || "").trim();
  const commas = (t.match(/,/g) || []).length;
  const memberList = commas >= 2 || /(^|,\s*)~/.test(t) || /,\s*you$/i.test(t);
  if (!t || memberList || t.length > 80) return `WhatsApp group ${fallbackNumber}`;
  return isPhone(t) ? safeSender(t) : t;
}
