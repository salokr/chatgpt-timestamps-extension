<div align="center">

# 🕐 Conversation Timestamps

### See *exactly* when every ChatGPT & Claude message was sent — plus the hidden context the apps never show you. 100% local. Nothing uploaded, ever.

[![Manifest V3](https://img.shields.io/badge/manifest-v3-0d6b63?style=flat-square)](./manifest.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-9a5b2e?style=flat-square)](./LICENSE)
[![Data collected](https://img.shields.io/badge/data%20collected-zero-16181d?style=flat-square)](#-privacy-the-whole-point)
[![Works on](https://img.shields.io/badge/works%20on-ChatGPT%20%2B%20Claude-2b7cff?style=flat-square)](#-what-you-get)
[![No dependencies](https://img.shields.io/badge/dependencies-none-555?style=flat-square)](#-how-it-actually-works)

**If this saved you a scroll, drop a ⭐ — it's the only analytics this project will ever have.**

<!-- 👉 ADD A HERO GIF HERE. A 10–15s screen capture: click the icon → timeline appears → toggle "hidden & system" → export. This single GIF is the #1 driver of stars. Save it as docs/hero.gif -->
<!-- ![Conversation Timestamps in action](docs/hero.gif) -->

</div>

---

## The 10-second pitch

ChatGPT and Claude show you the messages but **hide the clock.** Scroll back through a three-week-old thread and you have no idea when any of it actually happened.

Worse: every conversation quietly gets **extra stuff injected** — memory lookups, past-chat searches, reasoning steps, tool calls — that you never see.

**Click one button and you get all of it back:** real send-times on a timeline, the gaps between turns, the hidden context, and one-click export to CSV / Markdown / JSON. It reads *your* chat in *your* logged-in session and **sends nothing anywhere.**

---

## ⚡ Why this one is different (read this part)

Almost every other "timestamp" extension **scrapes the visible page** and slaps a label on each bubble. That breaks the moment the UI changes — and worse, on an old chat it shows you *when you clicked*, not *when the message was sent.* Which kind of defeats the entire purpose.

**This one goes to the source.** When you open a conversation, the app quietly loads the full thing from its own backend, every message with its **real creation time baked in.** This extension reads that exact same data, the same way the app does — so the times are correct even on a chat from last month.

|  | DOM-scraping extensions | **Conversation Timestamps** |
|---|:---:|:---:|
| Timestamp source | the painted page | **the site's own backend API** |
| Correct on old/reopened chats | ❌ shows click-time | ✅ **real send-time** |
| Survives UI redesigns | ❌ brittle | ✅ reads data, not markup |
| Shows hidden injected context | ❌ | ✅ **memory, reasoning, tool calls** |
| Works on ChatGPT **and** Claude | rarely | ✅ both |
| Export CSV / MD / JSON | rarely | ✅ |
| Sends your data anywhere | 🤷 sometimes | ✅ **never — zero network** |
| Dependencies | varies | **none** |

---

## 🎁 What you get

Click the toolbar clock on any conversation and a panel drops in with:

- **🗓️ A real chat view.** Your messages right, the assistant's left, in proper bubbles, with `Today` / `Yesterday` date separators. It feels like a messaging app because that's the point.
- **🔬 A timeline view.** Flip to the forensic layout — every message hanging off a vertical time-rail with its exact send time. Same data, different lens.
- **👀 The hidden layer.** One toggle reveals what the app normally buries: memory lookups, past-chat searches it pulled in, reasoning steps, tool calls. **Most people have no idea this context gets injected into their chats.**
- **⏱️ Response gaps.** The time between every turn, right on the message — see how long a reply took, or how long you sat staring at the prompt box.
- **🔎 Search.** Type to filter the whole conversation down to matches, highlighted.
- **📊 Quick stats.** First message, last message, total span, and which model you were talking to.
- **🎨 Looks you can set.** iMessage blue, WhatsApp green, or dark Graphite — plus a chat wallpaper from the built-in set, any solid color, or your own uploaded image. It sticks between opens.
- **🧾 Tap any message** for full details: exact date/time, the gap before it, the model, and the raw id.
- **📤 One-click export** to CSV, Markdown, or JSON — whatever's on screen is what you get.

<!-- 👉 ADD 2–3 SCREENSHOTS HERE: bubbles view, timeline view, and the "hidden & system" toggle revealing injected context. Save as docs/bubbles.png, docs/timeline.png, docs/hidden.png -->

---

## 🚀 Install

> Coming to the Chrome Web Store & Firefox Add-ons — ⭐ / 👀 the repo to know when it lands.

Until then it loads in about 30 seconds:

1. **Download** this repo (green **Code** button → *Download ZIP*, or `git clone`) and put the folder somewhere permanent — Chrome runs it straight from that folder.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and pick the folder.
5. Pin the clock from the puzzle-piece menu so it's always one click away.

Works on any Chromium browser — Chrome, Edge, Brave, Arc, Opera — and a Firefox build is on the roadmap.

---

## 🎯 Using it

Open a conversation on **chatgpt.com** or **claude.ai**, click the clock, done.

- Toggle **hidden & system** to see the injected context.
- Toggle **raw epoch + IDs** for the underlying numbers.
- `Esc` or click outside the panel to close.

Off a supported site, the icon just sits there grayed out — so you always know at a glance whether it can do its job on the page you're on.

---

## 🔒 Privacy — the whole point

**Nothing is collected. Nothing is stored remotely. Nothing is sent out.**

It touches the **one conversation you have open**, **only when you click**, **entirely inside your browser.** Your settings live in the browser's own extension storage. There is no server, no analytics, no telemetry, no outbound request beyond the one the site was *already* making.

The code is short and it's all right here — read [`overlay.js`](./overlay.js) if you want to be sure. That's kind of the whole deal.

| What it asks for | Why |
|---|---|
| access to `chatgpt.com` + `claude.ai` | to read the conversation you're looking at |
| `scripting` + `activeTab` | to drop the panel into the current tab when you click |
| `storage` | to remember your theme & wallpaper between opens — on your machine only |

No broad host access. No background network. No reading of your other tabs.

---

## 🧠 How it actually works

Open a chat and the app fetches it from its own backend — `/backend-api/conversation/...` on ChatGPT, `/api/organizations/.../chat_conversations/...` on Claude — signed in as you. This extension calls the **same** endpoints, reads each message's creation time, and rebuilds the active thread.

The architecture is a tiny **adapter pattern** — each site is one object with `match()` and `load()`, normalizing into a single shape so the UI doesn't care which platform you're on. **Adding a new site is one adapter away.** Everything runs in an isolated script inside a Shadow DOM, so nothing leaks in or out.

---

## 📦 Export formats

| Format | Good for | What's in it |
|---|---|---|
| **CSV** | spreadsheets / billing | row #, platform, ISO + local time, epoch, role, model, gap since last message, image count, text |
| **Markdown** | a clean, readable transcript | a header with span + model, then each turn with its time, gap, and text |
| **JSON** | anything programmatic | structured messages with times, gaps, model, and flags |

Whatever's on screen is what gets exported — flip on **hidden & system** first if you want the injected context included.

---

## 🗺️ Roadmap

- **🌳 Branch & edit recovery** — both apps keep your earlier prompt drafts and regenerated replies in the conversation tree but hide them. Pulling those back out — *seeing the answers the AI gave you and then overwrote* — is the feature I'm most excited about.
- **🧵 Sessions view** — group messages into separate sittings when there's a big time gap ("you worked on this across 4 sittings over 9 days").
- **📈 Your AI usage, wrapped** — local-only analytics across conversations: busiest hours, average latency per model, how your usage shifted over time.
- **🦊 Firefox build** — mostly the same code, small manifest change.
- **➕ More platforms** — wherever the data turns out to be reachable this cleanly.

Want one of these sooner? [Open an issue](../../issues) and say so.

---

## 🙌 Contributing

Issues and PRs welcome. Two rules, and they're the whole philosophy:

1. **Keep it dependency-free.**
2. **Keep it local-only.**

Adding a platform? It's genuinely one adapter with `match()` and `load()`. Look at the ChatGPT one in [`overlay.js`](./overlay.js) and copy the shape.

---

## ⚠️ Honest caveats

- These sites don't publish the endpoints this leans on, so they can change them anytime and break it. If it suddenly errors, that's almost always why — refreshing and re-signing-in usually fixes it.
- It reads the **active branch** of a conversation today (branch recovery is on the roadmap).
- The Claude side is **best effort** — their API isn't documented, so it's the part most likely to need a small fix when things shift.
- Unpacked extensions sometimes ask you to re-enable them after a browser update. That's normal.
- **Not affiliated with OpenAI or Anthropic.** Just a personal tool, built in the open.

---

## 📄 License

MIT — do whatever you want, no warranty. See [LICENSE](./LICENSE).

<div align="center">

---

**Found this useful? A ⭐ takes two seconds and genuinely helps other people find it.**

</div>
