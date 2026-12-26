# Musa AI public release checklist

Run these checks against the deployment candidate. Use two test accounts and synthetic messages. Do not put API keys, conversation text or account identifiers in bug reports.

## Automated checks

- [ ] Build with Node 22 and the committed lockfile. Run `npm run build`, `npm run typecheck`, `npm run lint` and `npm test`. Confirm the DOM tests ran with jsdom 26 and no tests were skipped.
- [ ] Confirm the build leaves the tracked HTML, service worker and generated scripts unchanged after committing. Verify the deployed HTML references the same assets as the candidate.

## Accounts and storage

- [ ] Sign in to a new Puter account, cancel a sign-in, block the sign-in service and return with a valid session. The on-device option must remain accessible when sign-in is unavailable.
- [ ] Open two tabs. Sign out in one, then sign in with a different account. Check history, projects, drafts, attachments, settings, saved keys and memory in both tabs. Repeat with the browser Back button.
- [ ] Check the failure message when sign-out cannot be verified. Verify sign-out again after reconnecting. Signing out does not clear stored browser data.
- [ ] Confirm the support contact, public privacy notice, retention and deletion procedures, and provider disclosures are accurate. Decide how to handle old device-wide notes and instructions. They are no longer assigned to the next account that signs in.
- [ ] Review the risk of persistent browser credentials and third-party scripts before offering saved API keys on shared devices.

## Real conversations

- [ ] Test each tier with Puter and a test provider. Verify streaming, stop, retry, reply, file upload, project chat, export, and deletion after sync on another device.
- [ ] Preview a provider change, cancel it, then test and save a new connection. Confirm that the relay disclosure matches the selected route and no key is reused across destinations.
- [ ] Open a chat before sync finishes. Confirm the conversation and draft remain selected. Test slow responses, offline recovery, quota errors and conflicts between devices.
- [ ] Check both temporary modes. Verify that temporary conversations are absent from saved history after reopening the app.

## Devices and deployment

- [ ] Test on Android Chrome, installed Android PWA, iOS Safari, iPad and desktop with keyboard navigation, a screen reader, reduced motion, light and dark themes, and larger text.
- [ ] Check full screen around camera cutouts, tablet keyboard dismissal, scroll position, sidebar state and draft preservation during rotation.
- [ ] Measure cold-load time and interaction latency on a low-end phone. Check that an existing installation upgrades without manual cache clearing or losing drafts.
- [ ] Record the last working deployment. Verify rollback and support reporting before announcing availability.

## Local polish verification against 4944b3b

The following results cover the local candidate. Keep the release checks above open until the deployed build is verified.

| Area | Local result |
| --- | --- |
| Build and tests | Node 24.22, jsdom 26.1. Production build, type check and lint passed. All 166 tests passed with no skips. The lockfile passed an offline dry run. |
| Startup | Main JavaScript fell from 1,616,607 to 1,104,009 bytes, or 518,719 to 351,088 bytes with gzip. This measures the entry bundle only. Diagram code now loads on demand and the service worker still caches it for offline use. |
| Chat rendering | A synthetic thread with 60 messages and 30 JavaScript blocks rendered all rows and toolbars. Regression tests cover streaming node reuse, preserving scroll position, rapid clicks and interrupted dialog focus. |
| Layout and interaction | Chromium checks covered Home, chat, Discover, Library, Projects, More and Settings at 320×800, 740×360, 820×1050 and 1366×800. Additional checks covered fullscreen, rotation, reduced motion, light and dark themes, and simulated keyboard resizing. |
| Sync and privacy | Simulated cloud reads and writes covered missing data, interrupted uploads, delayed account changes and local edits. Tests also checked that deleting a thread clears only its owner's drafts and parked attachments. |
| Offline and updates | After a real service worker install on localhost, the production shell reloaded offline and rendered a diagram. A separate worker fixture checked new HTML, offline recovery and fallback during a stalled request. |

Remaining verification includes a clean Node 22 build, physical devices and assistive technologies, live provider sessions, multi-device sync, and an upgrade from the deployed PWA. Vite still reports a large entry chunk and third-party directive and source map warnings.
