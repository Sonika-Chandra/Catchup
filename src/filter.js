// filter.js — M2: fast, plain-JavaScript pre-filter. No AI here.
// Scores every message and keeps only likely "important" ones, so the
// small on-device model has far less to read.

// ---------- Fuzzy name matching ----------

// Optimal String Alignment distance: like Levenshtein, but a swap of two
// neighbouring letters counts as ONE edit. So "sonkia" -> "sonika" = 1.
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,        // delete
        d[i][j - 1] + 1,        // insert
        d[i - 1][j - 1] + cost  // substitute
      );
      // swap of two neighbouring letters
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// Short names get less slack: "sc" must match exactly, "soni" may have 1 typo,
// longer names may have 2. Otherwise "son" or "some" would count as "soni".
function allowedTypos(len) {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

export function isNameMatch(token, alias) {
  if (!token || !alias || token[0] !== alias[0]) return false; // first letter must match
  const limit = allowedTypos(alias.length);
  if (alias.length <= 4 && token.length !== alias.length) return false;
  if (Math.abs(token.length - alias.length) > limit) return false;
  return editDistance(token, alias) <= limit;
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/'s\b/g, "")              // "sonika's" -> "sonika"
    .replace(/[^a-z0-9@\s]/g, " ")     // drop punctuation and emoji
    .split(/\s+/)
    .map((t) => t.replace(/^@/, ""))  // "@sonika" -> "sonika"
    .filter(Boolean);
}

// ---------- Keyword patterns ----------

const QUESTION_START = /^(wait\s+)?(who|what|which|when|where|why|how|can|could|will|would|did|does|do|is|are|pls|plz|please)\b/i;
const GROUP_ASK = /\b(anyone|any1|anybody|everyone|every1|everybody|guys|someone|somebody|all of you|who'?s|who)\b/i;
const DECISION = /\b(decided|final call|finali[sz]ed|confirmed|fixed|going with|we'?ll go with|agreed|settled)\b/i;
// Specific "when" words are better than generic "due" words, so check them first.
const WHEN = new RegExp(
  [
    "\\b(today|tonight|tmrw|tmr|tomorrow|day after)\\b",
    "\\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\\b",
    "\\b\\d{1,2}(st|nd|rd|th)\\b",
    "\\b\\d{1,2}(:\\d{2})?\\s?(am|pm)\\b",
    "\\b\\d{1,2}\\/\\d{1,2}\\b",
    "\\bby\\s+\\d",
  ].join("|"),
  "i"
);
const DUE_WORDS = /\b(deadline|due|submit|submission|last date|eod|asap)\b/i;

// A message is yours if it's labelled "You" (extension), the sender matches your
// chat name exactly, OR every word of the sender fuzzy-matches your name/nicknames.
export function makeIsMine(profile) {
  const aliases = [profile.name, ...profile.nicknames].flatMap((n) => tokenize(n || "")).filter(Boolean);
  const chatName = (profile.chatName || "").toLowerCase().trim();
  return (m) => {
    const sender = m.sender.toLowerCase().trim();
    if (sender === "you") return true;
    if (chatName && sender === chatName) return true;
    const words = tokenize(sender);
    return words.length > 0 && words.every((w) => aliases.some((a) => isNameMatch(w, a)));
  };
}

// ---------- Scoring ----------

/**
 * @param messages  output of parseChat()
 * @param profile   { name, nicknames[], roles[], chatName, phone }
 * @param options   { minScore = 3, maxCandidates = 60 }
 * @returns candidates: [{ id, msg, score, reasons, context[] }]
 */
export function findCandidates(messages, profile, options = {}) {
  const { minScore = 3, maxCandidates = 40 } = options;

  const aliases = [profile.name, ...profile.nicknames]
    .flatMap((n) => tokenize(n || ""))
    .filter(Boolean);
  const roles = profile.roles.map((r) => r.toLowerCase().trim()).filter(Boolean);
  const phoneDigits = (profile.phone || "").replace(/\D/g, "").slice(-10);

  const isMine = makeIsMine(profile);

  const scored = [];

  messages.forEach((msg, i) => {
    if (msg.isMedia || isMine(msg)) return;

    const text = msg.text;
    const tokens = tokenize(text);
    const reasons = {};
    let score = 0;

    // Direct mention: fuzzy name / nickname, or your number in an @mention.
    const nameHit = tokens.find((t) => aliases.some((a) => isNameMatch(t, a)));
    const phoneHit = phoneDigits.length >= 10 && text.replace(/\D/g, "").includes(phoneDigits);
    if (nameHit || phoneHit) {
      reasons.mention = nameHit || "your number";
      score += 5;
    }

    // Roles / groups you belong to ("class rep", "EL team").
    const roleHit = roles.find((r) => text.toLowerCase().includes(r));
    if (roleHit) {
      reasons.role = roleHit;
      score += 3;
    }

    // Reply to you: the previous message was yours, within 30 minutes.
    const prev = messages[i - 1];
    if (prev && isMine(prev) && msg.date - prev.date < 30 * 60 * 1000) {
      reasons.replyToYou = true;
      score += 3;
    }

    if (text.includes("?") || QUESTION_START.test(text.trim())) {
      reasons.question = true;
      score += 2;
    }
    if (GROUP_ASK.test(text)) {
      reasons.groupAsk = true;
      score += 2;
    }
    const deadlineMatch = text.match(WHEN) || text.match(DUE_WORDS);
    if (deadlineMatch) {
      reasons.deadline = deadlineMatch[0];
      score += 3;
    }
    if (DECISION.test(text)) {
      reasons.decision = true;
      score += 3;
    }

    if (score >= minScore) {
      // Up to 3 earlier non-media messages, so the AI understands the thread.
      const context = messages
        .slice(Math.max(0, i - 4), i)
        .filter((m) => !m.isMedia)
        .slice(-3)
        .map((m) => `${m.sender}: ${m.text}`);
      scored.push({ msg, score, reasons, context });
    }
  });

  // Keep the strongest ones, then put them back in time order.
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates)
    .sort((a, b) => a.msg.date - b.msg.date)
    .map((c, idx) => ({ id: idx + 1, ...c }));
}
