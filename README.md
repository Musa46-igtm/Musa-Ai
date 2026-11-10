<p align="center">
  <img width="96" height="96" alt="Musa AI" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'><path d='M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z' fill='%236366f1'/><path d='M14 29L14 17L22 25.5L30 17L30 29' stroke='white' stroke-width='3' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>">
</p>

<h1 align="center">MUSA AI</h1>
<p align="center"><b>One calm, fast workspace for writing, research, images and code.</b><br>
Private by design, installable, and synced across every device you sign in on.</p>

<p align="center">
  <img src="https://img.shields.io/github/stars/Musa46-igtm/Musa-Ai?style=flat-square&labelColor=0b0e1a&color=6366f1&logo=github&logoColor=white" alt="Stars">
  <img src="https://img.shields.io/github/last-commit/Musa46-igtm/Musa-Ai?style=flat-square&labelColor=0b0e1a&color=22c55e&logo=github&logoColor=white" alt="Last commit">
  <img src="https://img.shields.io/badge/language-JavaScript-facc15?style=flat-square&labelColor=0b0e1a&logo=javascript&logoColor=white" alt="JavaScript">
  <img src="https://img.shields.io/badge/powered%20by-Puter.js-6366f1?style=flat-square&labelColor=0b0e1a&logo=vercel&logoColor=white" alt="Puter.js">
</p>

## What is this?

A complete AI assistant that runs from a static page using **[Puter.js](https://puter.com)** — sign-in, model calls, file storage and cloud sync are handled by Puter. **No backend, no database, no API keys to manage.**

Sign in with Google and your chats, memory, settings and usage sync live across all your devices. Everything is stored in your own Puter account.

## Features

| | | | |
|---|---|---|---|
| **Model picker** | Live catalog from Puter — OpenAI, Claude, Gemini and more — with searchable names and automatic fallback on rate limits | **Voice in & out** | Lifelike text-to-speech via Puter, with device voices as an offline fallback; live dictation or recorded transcription |
| **Vision** | Attach an image and ask about it | **Branches** | Fork any reply into a parallel timeline |
| **Documents** | Attach PDFs and text/code files for analysis | **Image generation** | Text-to-image with a synced gallery |
| **Streaming** | Replies paint live as the model types | **Mermaid** | Diagrams rendered right in the chat |
| **Tones** | Default · Creative · Concise · Brutally Honest · Playful | **Chaos Mode** | Every message reframed as a noir detective, medieval scholar, alien anthropologist, trickster god or time-traveler |
| **Memory** | "Remember that…" sticks across chats, cloud-synced | **Time Capsules** | Write to your future self — delivered later with an AI reflection |
| **Modes** | Everyday · Developer · Deep Research | **Mind Maps** | Any answer becomes an interactive canvas graphic |
| **Follow-ups** | Smart suggestion chips under each reply | **Reactions** | React to any message |
| **Edit & resend** | Rework a prompt and re-run the thread | **Dev Log** | Searchable, cloud-synced debug console |
| **Live sync** | Chats, settings, presence & usage across devices | **Export** | Save a chat or everything as Markdown |
| **Themes** | Dark / Light + adjustable font size | **Shortcuts** | Keyboard-first, with a searchable command menu |
| **Installable** | Add to home screen — works like a native app | **Usage meter** | Daily calls & tokens with reset countdown |

## Modes

| Mode | Best for |
|---|---|
| **Everyday** | Balanced help for day-to-day questions and writing |
| **Developer** | Extra reasoning, implementation detail and code review |
| **Deep Research** | Longer, structured analysis for complex questions |

## Tones

| Tone | Vibe |
|---|---|
| Default | Balanced & helpful |
| Creative | Vivid, evocative |
| Concise | Zero filler |
| Brutally Honest | Direct, no hedging |
| Playful | Puns & light chaos |

## Shortcuts

| Keys | Action |
|---|---|
| `⌘/⌃ + K` | New chat |
| `⌘/⌃ + B` | Toggle sidebar |
| `⌘/⌃ + /` | Focus input |
| `Enter` | Send · `Shift + Enter` new line |
| `Esc` | Close menu / modal |
| `Type /` | Slash-command menu |
| `?` | Shortcuts panel |
| `Up / Down` | Navigate suggestions |

## Built with

`Vanilla JS` · `HTML5` · `CSS3` · [**Puter.js**](https://puter.com) · `marked` · `DOMPurify` · `highlight.js` · `mermaid` · `PDF.js` · `KaTeX`

## Privacy & security

Your data lives in your Puter account, not on a server we run:

- **No backend** — all model calls, storage and auth go through Puter.
- **`robots.txt`** — blocks all crawlers.
- **`noindex`** — the app stays out of search results.
- **Temporary chats** — sessions that are never written to local or cloud storage.
- **Per-chat cloud storage** — chats are stored separately so no single record can exceed Puter's KV limits.
- **Sanitised rendering** — every model reply passes through DOMPurify before it reaches the DOM.
- **Pinned, local dependencies** — marked, DOMPurify, highlight.js, Mermaid, PDF.js, KaTeX and both fonts are vendored under `vendor/` and loaded same-origin. Only Puter.js is remote, because auth and model calls need the network.

## Development

The deployed site is still plain static files — no build step is required to serve it.
Sources are split into ordered fragments so the codebase is reviewable:

```
src/js/*.js      → concatenated into main.js
src/css/*.css    → concatenated into styles.css
vendor/          → pinned third-party libraries (see vendor/NOTICE.md)
tests/           → pure-helper specs (Node + browser)
```

`tools/build.sh` concatenates the fragments, then derives the `?v=` cache-busters in
`index.html` and the service-worker cache name from content hashes — so a deploy can
never pin a device to stale JS/CSS again.

```bash
npm run build            # = bash tools/build.sh
npm test                 # pure-helper specs (also: open tests/unit.html)
npm run check            # rebuild + specs + fail if committed artifacts are stale
npm run serve            # preview at http://localhost:3000
```

`npm run build` needs only `bash` + `cat`; Node is only required for the specs.
GitHub Actions runs the same checks on every push.

> Node is only needed for the tests; the build itself is plain `bash` + `cat`.

Created by **Musa** — a software, web and game developer who likes building fast, private tools.
