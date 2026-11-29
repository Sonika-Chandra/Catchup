# Devpost submission notes

## Text description (paste into Devpost, then put it in your own words)

**Inspiration.** College group chats move fast. Miss a day and there are 300 messages. Somewhere in there is a deadline, a question aimed at you (with your name misspelt), and a decision the group made without you. Pasting the whole chat into a cloud AI means sending your friends' messages and phone numbers to a server.

**What it does.** CatchUp turns group chats into a private to-do list and calendar. Open a group on WhatsApp Web and press the green "Catch up" button (from our read-only extension). CatchUp then shows:
- **Needs you:** requests aimed at you, even "@Sonkia" or "soni", or your role ("EL team")
- **Dates:** one calendar for all your chats, with fuzzy dates like "friday" or "tmrw 5pm" turned into real ones. You can drag to move a deadline, add your own to-dos, and export to Google Calendar.
- **Group asks** and **Decisions**, with already-answered questions greyed out
- A **TL;DR** per chat and an **Up next** strip with countdowns

**How we used Firebase AI Logic.**
- A plain-JavaScript pre-filter (edit-distance name matching and keyword scoring) cuts about 300 messages down to about 25 candidates, so the small model has less to read.
- **Gemini Nano runs on-device** through Firebase AI Logic (`PREFER_ON_DEVICE`) to classify messages as JSON, check whether questions were already answered, and write the TL;DR.
- If Nano isn't available, it **falls back to Gemini in the cloud**, but only after a **privacy airlock** replaces names with "ME" / "Person 1" and numbers with "[number]". "Strict privacy" mode (`ONLY_ON_DEVICE`) never uses the cloud.
- **Reply drafting uses the cloud** (`ONLY_IN_CLOUD`), receives only masked items, and the user previews the exact payload first.
- Every result shows where it ran (from `response.inferenceSource`). App Check is enforced with Fraud Defense.
- "Rules propose, AI confirms": the small model can reject a false match but can't invent deadlines. Broken JSON falls back to the rules.

**Value.** Students (and anyone in busy groups) catch up in seconds without handing their friends' chats to a server. The full chat is deleted from memory right after analysis, and the only thing saved is a hashed chat ID and a timestamp.

**Challenges.** Parsing real WhatsApp formats (multi-line messages, a hidden narrow space before "am"), getting the group *name* rather than the member list from WhatsApp Web, keeping a small model's JSON reliable, and stopping it from copying dates from neighbouring messages.

**What's next.** iPhone exports, Telegram and Discord, and an "Ask your chats" question box running on Gemini Nano.

## 3-minute demo video plan

Use a **test WhatsApp group with friends who agreed**, with scripted messages. Never show a real group.

| Time | Show | On-screen caption / voice-over |
|---|---|---|
| 0:00–0:15 | Scroll a long group chat | "300 unread messages. Somewhere in here is something I have to do." |
| 0:15–0:35 | CatchUp first screen + the spotlight tour (1–2 steps) | "CatchUp reads group chats with Gemini Nano, on my laptop." |
| 0:35–1:05 | WhatsApp Web → open the test group → press green **Catch up** → add a second group | "One press per group. It only reads, never sends." |
| 1:05–1:35 | Click **Catch up** in CatchUp; results stream in with 🔒 on-device badges | "Firebase AI Logic hybrid inference: on-device first." |
| 1:35–2:00 | Needs you: "@Sonkia" and "soni" caught; an answered question greyed out | "It catches typos, nicknames and my roles." |
| 2:00–2:30 | Dates calendar: hover a day, open a day, drag a deadline, add a to-do | "Every chat's deadlines on one calendar." |
| 2:30–2:50 | Draft replies: **Preview what will be sent** (masked "ME", "Person 1"), then send and copy | "If anything goes to the cloud, names and numbers are masked first." |
| 2:50–3:00 | Privacy line + repo/URL | "Your group chat never leaves your laptop." |

Record in English (or add English captions), keep it **under 3:00**, and upload to YouTube as **Public**.
