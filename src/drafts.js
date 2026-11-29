// drafts.js — cloud reply drafting. Only masked, short items are sent.

import { extractJsonArray } from "./json.js";

// Builds exactly what will be sent, so the UI can show it before sending.
// Items from different chats get simple numbers 1, 2, 3… for the AI.
export function buildDraftRequest(items, masker) {
  const keys = items.map((it) => it.key);
  const payload = items.map((it, i) => ({
    id: i + 1,
    from: masker.mask(it.msg.sender),
    message: masker.mask(it.msg.text),
  }));

  const prompt = `You draft short, friendly, casual replies for ME in a college group chat.
For each message, write one reply ME could send (max 25 words).
Do not invent facts. If ME must decide or supply something, put a [blank] for ME to fill in.
Reply ONLY with a JSON array like: [{"id":1,"reply":"..."}]

Messages:
${JSON.stringify(payload, null, 2)}`;

  return { payload, prompt, keys };
}

export async function draftReplies(request, cloudModel, masker) {
  const result = await cloudModel.generateContent(request.prompt);
  const answers = extractJsonArray(result.response.text()) || [];
  return answers
    .map((a) => ({ key: request.keys[Number(a.id) - 1], reply: masker.unmask(String(a.reply || "")) }))
    .filter((d) => d.key && d.reply);
}
