// analyze.js — everything the AI does on the chat, in three steps:
//   1. classifyCandidates  — for you / for everyone / deadline / decision + summary
//   2. checkAnswered       — was each question already answered or replied to?
//   3. writeTldr           — a 2–3 sentence catch-up for the whole chat
// All three use the model passed in (on-device by default).

import { InferenceSource } from "firebase/ai";
import { extractJsonArray } from "./json.js";

const BATCH_SIZE = 5; // Gemini Nano has a small context window, so keep batches short.

function sourceOf(result) {
  return result.response.inferenceSource === InferenceSource.ON_DEVICE ? "on-device" : "cloud";
}

// ---------- 1. Classify ----------

function buildClassifyPrompt(batch, profile, masker) {
  const maskFn = masker?.mask;
  const who = maskFn ? "ME" : profile.name;
  const aliases = maskFn ? "" : ` (also called: ${profile.nicknames.join(", ") || "none"})`;
  const roles = profile.roles.length ? profile.roles.join(", ") : "none";

  const lines = batch.map((c) => {
    const ctx = c.context.length ? ` (earlier: ${c.context.join(" | ")})` : "";
    const line = `[${c.id}]${ctx} ${c.msg.sender}: ${c.msg.text}`;
    return maskFn ? maskFn(line) : line;
  });

  return `You help ${who}${aliases} catch up on a group chat. ${who}'s roles: ${roles}.
For each numbered message decide:
- for_me: true only if it asks or tells ${who} specifically (by name, nickname, a misspelling of the name, one of the roles, or a reply to them)
- for_everyone: true if it asks the whole group (like "anyone", "guys", "everyone")
- deadline: the due date or time in a few words if one is mentioned, otherwise null
- decision: true if it states a final group decision
- summary: under 15 words, what is asked or decided
Reply ONLY with a JSON array, one object per message, like:
[{"id":1,"for_me":false,"for_everyone":true,"deadline":null,"decision":false,"summary":"Asks who is free for a call"}]

Messages:
${lines.join("\n")}`;
}

// If the model fails or returns broken JSON, fall back to the filter's own reasons.
function ruleBasedItem(c) {
  const r = c.reasons;
  const forMe = Boolean(r.mention || r.role || r.replyToYou);
  return {
    for_me: forMe,
    for_everyone: !forMe && Boolean(r.groupAsk),
    deadline: r.deadline || null,
    decision: Boolean(r.decision),
    summary: c.msg.text.length > 90 ? c.msg.text.slice(0, 87) + "…" : c.msg.text,
  };
}

export async function classifyCandidates(candidates, profile, model, { masker = null, onProgress } = {}) {
  const items = [];
  const stats = { onDevice: 0, cloud: 0, rules: 0 };

  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE);
    let answers = null;
    let source = "rules";

    try {
      const result = await model.generateContent(buildClassifyPrompt(batch, profile, masker));
      source = sourceOf(result);
      answers = extractJsonArray(result.response.text());
      // Don't log the reply itself — it contains chat content.
      if (!answers) console.warn(`Batch ${i / BATCH_SIZE + 1}: model reply was not valid JSON, using rules.`);
    } catch (err) {
      console.warn("Batch failed, using rule-based fallback:", err?.message);
      // If the very first batch fails it's usually a setup problem (e.g. Gemini Nano
      // not downloaded in strict mode), so stop and let the UI explain it.
      if (i === 0) throw err;
    }

    for (const c of batch) {
      const a = answers?.find((x) => Number(x.id) === c.id);
      // Rules propose, the AI confirms: "for me" needs evidence from the filter
      // (a mention, a role or a reply to you). The AI can still say "no" to a
      // false match, but it can't invent one — small models over-flag.
      const hasEvidence = Boolean(c.reasons.mention || c.reasons.role || c.reasons.replyToYou);
      const parsed = a
        ? {
            for_me: Boolean(a.for_me) && hasEvidence,
            for_everyone: Boolean(a.for_everyone) && !(Boolean(a.for_me) && hasEvidence),
            deadline: a.deadline || null,
            decision: Boolean(a.decision),
            summary: String(a.summary || c.msg.text),
          }
        : ruleBasedItem(c);
      if (a && masker) parsed.summary = masker.unmask(parsed.summary);

      const itemSource = a ? source : "rules";
      stats[itemSource === "on-device" ? "onDevice" : itemSource]++;
      items.push({ ...c, ...parsed, source: itemSource });
    }

    onProgress?.(Math.min(i + BATCH_SIZE, candidates.length), candidates.length, items);
  }

  return { items, stats };
}

// ---------- 2. Already answered? ----------
// Each question item carries `later`: up to 8 messages sent after it
// (yours are labelled "ME"). Collected by main.js before the chat is discarded.

const ANSWER_BATCH = 4;

export async function checkAnswered(questionItems, model, { masker = null } = {}) {
  for (let i = 0; i < questionItems.length; i += ANSWER_BATCH) {
    const batch = questionItems.slice(i, i + ANSWER_BATCH);

    // Quick rule first: if YOU replied soon after a question aimed at you, it's handled.
    for (const it of batch) {
      const mine = it.later.find((l) => l.startsWith("ME: "));
      if (it.for_me && mine) {
        it.answered = true;
        it.answeredBy = "You";
        it.answerText = mine.slice(4);
      }
    }

    const todo = batch.filter((it) => it.answered == null && it.later.length);
    if (!todo.length) continue;

    const blocks = todo.map((it, n) => {
      const q = `Q${n + 1}: ${it.msg.sender} asked: "${it.msg.text}"\nLater messages: ${it.later.join(" | ")}`;
      return masker ? masker.mask(q) : q;
    });

    const prompt = `For each question below, read the messages that came after it and decide whether it was already answered or resolved by someone.
Reply ONLY with a JSON array like:
[{"q":1,"answered":true,"by":"Arjun","answer":"free after 6"},{"q":2,"answered":false,"by":null,"answer":null}]

${blocks.join("\n\n")}`;

    try {
      const result = await model.generateContent(prompt);
      const answers = extractJsonArray(result.response.text()) || [];
      todo.forEach((it, n) => {
        const a = answers.find((x) => Number(x.q) === n + 1);
        if (!a) return;
        it.answered = Boolean(a.answered);
        if (it.answered) {
          it.answeredBy = masker ? masker.unmask(String(a.by || "someone")) : String(a.by || "someone");
          it.answerText = a.answer ? (masker ? masker.unmask(String(a.answer)) : String(a.answer)) : "";
        }
      });
    } catch (err) {
      console.warn("Answered-check batch failed:", err?.message); // leave as "unknown"
    }
  }
}

// ---------- 3. TL;DR ----------
// Built from the short summaries only — never the raw chat.

export async function writeTldr(chatName, items, model, { masker = null } = {}) {
  const points = items
    .filter((it) => !it.answered)
    .slice(0, 15)
    .map((it) => {
      const tags = [it.for_me && "for ME", it.decision && "decision", it.deadline && `due: ${it.deadline}`]
        .filter(Boolean)
        .join(", ");
      const line = `- ${it.summary}${tags ? ` (${tags})` : ""}`;
      return masker ? masker.mask(line) : line;
    });
  if (!points.length) return "";

  const prompt = `These are the important points from a group chat${masker ? "" : ` called "${chatName}"`}.
Write a catch-up for ME in 2 or 3 short sentences. Put anything ME has to do and the nearest deadlines first. Plain text only, no lists.

${points.join("\n")}`;

  try {
    const result = await model.generateContent(prompt);
    let text = result.response.text()
      .replace(/```[a-z]*\n?/gi, "") // small models sometimes wrap text in code fences
      .trim()
      .replace(/^["']|["']$/g, "");
    if (masker) text = masker.unmask(text);
    return text.length > 400 ? text.slice(0, 397) + "…" : text;
  } catch (err) {
    console.warn("TL;DR failed:", err?.message);
    return "";
  }
}
