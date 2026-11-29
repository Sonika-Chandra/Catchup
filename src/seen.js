// seen.js — "since my last catch-up".
// The ONLY thing ever saved: a one-way hash of the chat's name + the time of
// the last message you caught up on. No names, no messages, no members.
// e.g. { "9f2c…e1": 1795843200000 }

const KEY = "catchup-seen";

export async function chatId(name) {
  const bytes = new TextEncoder().encode("catchup:" + name.trim().toLowerCase());
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

export async function getLastSeen(name) {
  return readAll()[await chatId(name)] || null; // ms timestamp or null
}

export async function setLastSeen(name, ms) {
  try {
    const all = readAll();
    all[await chatId(name)] = ms;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage blocked: the feature just switches off */ }
}

export function forgetAllSeen() {
  try {
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}
