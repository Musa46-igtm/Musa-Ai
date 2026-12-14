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

Sign in with Google to sync chats, memory, settings and usage through your Puter account. For on-device text chat, open **Use on-device chat** from the sign-in screen or **Tools → On-device chat**. Download a model once while connected. The standalone on-device conversation stays in the current page session.

## Features

| | | | |
|---|---|---|---|
| **Model picker** | Live catalog from Puter — OpenAI, Claude, Gemini and more — with searchable names and automatic fallback on rate limits | **Voice in & out** | Lifelike text-to-speech via Puter, with device voices as an offline fallback; live dictation or recorded transcription |
| **Vision** | Attach an image and ask about it | **Branches** | Fork any reply into a parallel timeline |
| **Documents** | Attach PDFs and text/code files for analysis; generate real, designed `.docx` and `.pdf` files from a prompt | **Image generation** | Text-to-image with a synced gallery |
| **Streaming** | Replies paint live as the model types | **Mermaid** | Diagrams rendered right in the chat |
| **Tones** | Default · Creative · Concise · Brutally Honest · Playful | **Chaos Mode** | Every message reframed as a noir detective, medieval scholar, alien anthropologist, trickster god or time-traveler |
| **Memory** | "Remember that…" sticks across chats, cloud-synced | **Time Capsules** | Write to your future self and open the capsule when it is ready to get an AI reflection |
| **Modes** | Everyday · Developer · Deep Research | **Mind Maps** | Any answer becomes an interactive canvas graphic |
| **Follow-ups** | Smart suggestion chips under each reply | **Reactions** | React to any message |
| **Edit & resend** | Rework a prompt and re-run the thread | **Dev Log** | Searchable, exportable debug console stored in this browser |
| **Live sync** | Chats, settings, presence & usage across devices | **Export & backup** | Save a chat as Markdown, or download a restorable JSON backup of every chat and folder |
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
- **Hardened headers** — `vercel.json` sets a Content-Security-Policy (scripts only from this origin and Puter.js), `frame-ancestors 'none'`, `nosniff`, a strict referrer policy and a minimal Permissions-Policy.
- **Backups you own** — Data controls can export every chat and folder as JSON and merge it back later; quota pressure is surfaced instead of failing silently.
- **Pinned, local dependencies** — marked, DOMPurify, highlight.js, Mermaid, PDF.js, KaTeX and both fonts are vendored under `vendor/` and loaded same-origin. Only Puter.js is remote, because auth and model calls need the network.
- **Lazy heavy libraries** — Mermaid (~3.5 MB), PDF.js (~1.4 MB) and KaTeX (~300 KB) only load when a diagram, PDF or maths expression actually appears, so the first paint stays light. The service worker caches them on first use for offline access.
- **Real document export** — generated reports are downloaded as genuine OOXML `.docx` packages and paginated PDFs, with styled headings, lists, code blocks, tables and page numbers. Both writers are dependency-free, so they work offline.

## Development

The deployed site is plain static files. `src/ts/*.ts` is the source of truth;
the browser receives one classic bundle plus individual stylesheets:

```
src/ts/*.ts        → compiled to src/js/*.js, then concatenated into one bundle
src/js/app.bundle.js → served as the single <script> tag
src/css/*.css      → served as individual <link> tags, in lexical order
vendor/            → pinned third-party libraries (see vendor/NOTICE.md)
tests/             → pure-helper + jsdom + docs + agent specs
```

`npm run build:classic` recompiles the TypeScript fragments and rebuilds
`app.bundle.js` / `src/app-generated.ts`. `tools/build.sh` writes the versioned
tags into `index.html`, mirrors them into the service-worker shell, and derives
the SW cache name from every precached asset. Generated blocks are marked with
`build:*` comments — never edit them by hand.

```bash
npm run build:classic    # compile TS → fragments → app.bundle.js + generated module
bash tools/build.sh      # regenerate asset tags, hashes and SW cache name
npm test                 # all four spec files
bash tools/check.sh      # compile + build + specs + fail on stale generated files
npx serve .              # preview at http://localhost:3000
```

The static wiring step needs only `bash` and `coreutils`; Node is required to
regenerate the app sources and run the tests. GitHub Actions runs the same
checks on every push.

### Vite + TypeScript build

All 22 classic fragments have TypeScript sources in `src/ts/` (plus
`src/ts/globals.d.ts` for the UMD globals they share). `npm run build:classic`
uses `tsconfig.classic.json` with `module: none` to emit them back to their exact
`src/js/*.js` paths, then `tools/build-app.mjs` concatenates them in load order
into two generated files:

| File | Used by | Format |
| --- | --- | --- |
| `src/js/app.bundle.js` | committed static `index.html` | one classic `<script>` |
| `src/app-generated.ts` | Vite (`src/main.ts` imports it) | one ES module |

The static page therefore loads **one** JS file. Vite removes that classic
script tag from `dist/index.html` and loads the module entry instead, so the app
never runs twice. The fragment files are still emitted for source parity/debugging, but only the
generated ESM entry ships in `dist/`; no HTML page executes them individually.
The earlier `src/*.ts` foundation modules (`auth.ts`, `chat.ts`, …) remain in the
repo as references; they are no longer imported by `main.ts`, so no unused
initialisers or duplicate handlers ship.

`npm run build` now runs the classic compile, the bundle generator, the static
wiring (`tools/build.sh`), `tsc --noEmit`, and Vite in that order. Run
`bash tools/check.sh` for the full local verification. CI's git-diff check
catches stale generated files.

### DOM / sanitizer tests

`tests/dom.test.mjs` runs the real vendored DOMPurify, Marked and the real
`src/js` rendering functions inside jsdom, covering script injection, event
handlers, `javascript:` URLs, SVG payloads and mXSS. jsdom is a dev-only
dependency and is not committed; outside CI the suite skips when it is absent.

```bash
npm install --no-save --no-package-lock jsdom@26   # once, in this directory
node --test tests/dom.test.mjs
# or point at an install kept outside the repo:
MUSA_JSDOM_DIR="$HOME/.musa-test-deps" node --test tests/dom.test.mjs
```

Created by **Musa** — a software, web and game developer who likes building fast, private tools.

## Android keyboard lab

The temporary Capacitor build bundles the existing Musa UI with sample conversations and a local reply simulator. It works without a Puter account. The Android 11+ debug app uses the separate application ID `com.musaai.keyboardlab`.

Use Node 22+, JDK 21 and the Android SDK with Platform 36 and Build Tools 36.0.0. Set `ANDROID_HOME` to the SDK directory and run:

```sh
npm ci
npm run apk:android-lab
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Open the sidebar and select a sample conversation. Tap the composer normally or hold and drag its handle upward to request interactive opening. With the keyboard up, pull down on the conversation to reveal earlier messages and lower the keyboard together. Drag down from the composer handle to lower just the keyboard. Hold or reverse direction before release to exercise the native controller. If Android declines animation control, release to let the system show or hide the keyboard normally.

Before moving the UI to Kotlin, verify both gestures on a physical Android device with Gboard and a second keyboard. Check the 13px gap, message position during a simulated reply, drafts and attachments, sidebar opening, Android Back, and backgrounding mid-gesture. Run the native motion unit tests with `cd android && ./gradlew :app:testDebugUnitTest`.

The next on-device pass should address the reported composer lag, small jumps, and dark strip at the keyboard edge. Reproduce on Android during tap-to-open, drag, reversal, and release. Compare the native insets in `MusaImePlugin.kt` with the lab web bridge in `src/android-lab/keyboard.ts`, and check that the gap and background stay consistent at the first and last animation frames.
