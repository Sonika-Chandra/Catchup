# CatchUp: catch up on group chats, privately

> Back from a busy week to 300 unread messages? CatchUp finds what's asked of **you**, puts every deadline on one calendar, and shows what the group decided. Gemini Nano reads the chats **on your own laptop**. The cloud is only a masked fallback.

Built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference** (Web / Chrome, Gemini Nano).

## The problem

College group chats move fast. Miss a day and somewhere in hundreds of messages is a deadline, a question aimed at you (often with your name misspelt), and a decision made without you. Pasting the whole chat into a cloud AI means sending your friends' messages and phone numbers to a server.

## What it does

- **Add chats straight from WhatsApp Web:** open a group, press the green **Catch up** button (added by the read-only CatchUp extension), and it appears in CatchUp. It starts from WhatsApp's "unread messages" marker, or from where you last left off.
- **Needs you:** questions and requests aimed at you, even "@Sonkia" or "soni", plus your roles like "EL team"
- **Dates:** one colourful calendar for **all** your chats. Fuzzy words ("friday", "tmrw 5pm", "30th") become real dates. Hover to preview a day, click to open it or add your own to-do, drag an icon to move a deadline, filter by type or chat, and switch between month and week views. There's also a timeline view and a .ics export.
- **Group asks** and **Decisions**, with questions someone already answered (or that *you* already replied to) greyed out
- **In short:** a 2–3 line TL;DR per chat, plus an **Up next** strip with countdowns
- **Action icons** (Submit, Pay, Bring/return, Attend, Reply…) so you see at a glance what to do
- **Optional reply drafts**, where you preview the exact masked data before anything is sent
- A **guided tour** that spotlights each part of the app the first time you use it

## How it uses Firebase AI Logic (hybrid inference)

```
WhatsApp Web chat (or exported .txt)
      │
      ▼
① Parser (plain JS)           lines → {date, sender, text}; skips system lines
      │
      ▼
② Pre-filter (plain JS)       fuzzy name matching (edit distance), roles, replies to you,
      │                       questions, dates, decisions → e.g. 300 messages → 25 candidates
      ▼
③ Gemini Nano, ON-DEVICE      classifies each candidate, checks "already answered?", writes the TL;DR
      │   PREFER_ON_DEVICE: falls back to Gemini in the cloud only if Nano isn't available,
      │   and then only with names/numbers masked. "Strict privacy" = ONLY_ON_DEVICE.
      ▼
④ Privacy airlock             real names → "ME" / "Person 1", phone numbers → [number]
      │
      ▼
⑤ Gemini in the CLOUD         drafts replies (ONLY_IN_CLOUD) from masked items only; names swapped back after
```

| Step | Where it runs | Why |
|---|---|---|
| Parse, filter, dates, icons | Browser JS | Instant, free, and cuts the work for the small model |
| Classify, "already answered?", TL;DR | **On-device first**: `PREFER_ON_DEVICE` with masked cloud fallback (`ONLY_ON_DEVICE` in strict mode) | Private, works offline, no cost per message |
| Draft replies | **Cloud**: `ONLY_IN_CLOUD` | Better writing, and it only ever sees masked text that you've previewed |

- Every result shows where it ran (🔒 on-device / ☁️ cloud / ⚙️ rules), read from `response.inferenceSource`.
- **Rules propose, the AI confirms:** "for you" and dates need evidence in the message itself. The small model can reject a false match but can't invent one. If it returns broken JSON, the rule-based labels are used instead.
- **App Check** is enforced with Fraud Defense (reCAPTCHA Enterprise), using a debug token on localhost.

## Privacy and data minimisation

| What | Kept where | For how long |
|---|---|---|
| Full chat text | Page memory | Only until that chat is analyzed, then deleted |
| Important items (+3 lines of context each) | Page memory | Until you close or reload the tab, or click "Clear everything" |
| Other members' names and numbers | Never saved. Phone numbers (unsaved contacts, numbers in messages) are replaced with "Unsaved contact ··45" / "[number hidden]" as soon as a chat is analyzed, and a group's member list is never used or shown | n/a |
| "Where I left off" | `localStorage` / extension storage: `{ sha256(chat name) → timestamp }` | Until "Forget where I left off" |
| Your profile | Memory; `localStorage` only if you tick "Remember me" (never the phone number) | Your choice |
| Chat handed over by the extension | `chrome.storage.session` (in memory) | Deleted as soon as CatchUp picks it up, or after 10 minutes |

- The extension **only reads** messages already on screen. It never clicks, types, scrolls or sends anything in WhatsApp.
- CatchUp never sends messages for you. Drafts are copy-and-paste only.
- Big groups (300–400 members) don't change any of this: CatchUp never reads or keeps the member list, only the few messages that matter to you.

## Run it locally

Requirements: Node.js 18+, and Chrome on desktop 139+ for Gemini Nano.

```bash
git clone https://github.com/Sonika-Chandra/catchup.git
cd catchup
npm install
cp .env.example .env     # then fill in your Firebase values
npm run dev              # open http://localhost:5173
```

**Firebase setup**
1. Create a Firebase project and register a **Web app**. Copy its config into `.env`.
2. **AI Services → AI Logic → Get started → Gemini Developer API**.
3. **App Check:** register the web app with **Fraud Defense (reCAPTCHA Enterprise)** and put its site key in `VITE_RECAPTCHA_SITE_KEY`. Add `localhost` and your hosting domain to the key.
4. On localhost the app prints an **App Check debug token** in the console. Add it under App Check → Apps → ⋮ → Manage debug tokens.

**Gemini Nano:** in Chrome, check `chrome://on-device-internals`. The model downloads the first time CatchUp asks for it after a click.

**The CatchUp extension (WhatsApp Web)**
1. Go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension/` folder.
2. Reload web.whatsapp.com. A green **Catch up** button appears in the bottom-right corner.
3. Open any group and press **Catch up**. Do the same for more groups, then switch to CatchUp and click **Catch up** there.
4. The toolbar popup lets you choose where to start: Smart (unread marker, otherwise your last catch-up), Unread marker, My last catch-up, or Everything loaded.

**No extension?** You can also upload an Android WhatsApp export (group → ⋮ → More → Export chat → Without media). Try `demo/fake-chat.txt` with name `Sonika`, nickname `Soni` and role `EL team`.

## Deploy

```bash
npm run build
firebase deploy --only hosting
```
Catchup website URL(firebase deployed): https://my-react-app-634ed.web.app


## Project structure

```
src/
  firebase.js   Firebase, App Check and the three models (strict on-device, hybrid, cloud)
  parser.js     WhatsApp export format → messages
  filter.js     fuzzy name matching (edit distance) and keyword scoring
  analyze.js    AI steps: classify, "already answered?", TL;DR
  privacy.js    masks names and numbers before the cloud, restores them after
  drafts.js     cloud reply drafting
  dates.js      "friday" / "tmrw 5pm" / "30th" → real dates, timeline buckets
  icons.js      action types (Submit, Pay, Bring…), icons, countdowns
  render.js     sidebar, cards, Up next, calendar (month/week), timeline, pop-ups
  tour.js       spotlight guided tour
  ics.js        calendar export
  seen.js       "since my last catch-up" (hash and timestamp only)
  main.js       state, analysis pipeline, events
extension/      read-only WhatsApp Web bridge (Manifest V3)
demo/           made-up chat for testing
```

## Limitations

- Reads the Android export format and WhatsApp Web's message attributes. iPhone exports aren't supported yet.
- Gemini Nano is a small model, so labels can be wrong. The original message is always one click away.
- If WhatsApp Web changes its page structure, the extension may need updating. File upload still works.

## Credits and license

- Icons: [Tabler Icons](https://tabler.io/icons) (MIT)
- Fonts: Inter and Plus Jakarta Sans (Google Fonts, OFL)
- CatchUp is released under the **Apache License 2.0**. See [LICENSE](LICENSE).
