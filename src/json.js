// json.js — small models often wrap JSON in extra words or ``` fences.
// This pulls out the first [...] array and parses it, or returns null.

export function extractJsonArray(text) {
  if (!text) return null;
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
