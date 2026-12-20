# Musa AI web roadmap

This tracks the first implementation pass. Each row lists changes made and work still to complete or verify. Section 14 and native Android development remain deferred.

| Area | Implemented in this pass | Remaining work or verification |
| --- | --- | --- |
| 1. UI | Shared compact controls, focus styles, theme-aware search dialogs and empty states | Audit spacing, icon consistency, loading states, undo feedback, reduced motion and landscape layouts. Check haptic and PWA icon support. |
| 2. Chat | Selected quotes, long left swipe to reply, previous/next questions, folding long answers, speech pause/resume and pinned messages | Branch comparison, queues, recovery, delete undo and generation status. Verify speech controls on physical devices. Verify scroll restoration under streaming. |
| 3. Composer | Larger writing mode, file reading status, retry on read failure, scoped drag and paste | Verify physical keyboards, preview transcription, add references, prompt suggestions, context limits, routing and fallback tests with live providers. |
| 4. Navigation | Reorder phone shortcuts by dragging or tapping two. Search by speaker and date | Attachment filters, swipe and bulk actions, pin ordering, trash recovery, grouping and sidebar customization. |
| 5. Memory | Edit, trace and forget learned facts by conversation. Invalidate stale learning results | Categories, expiration, conflicts, project controls and per-response disclosure. |
| 6. Projects | Search messages across project branches and export chats to Markdown | Project notes, tasks, milestones, templates, full backup and scoped memory. |
| 7. Render | Download Markdown tables as CSV | Table sorting/filtering, artifact editing and revisions, graphing, enhanced previews, diagram and mind map editing, and Canvas. |
| 8. Library | Pinned messages, text search for generated documents and research, accurate image counts | Collections, favorites, layout toggle, bulk export, version history, storage details and reuse. |
| 9. Discover | Bookmark curated prompts and filter saved prompts | Opt-in recommendations, templates, learning challenges and curated examples. Community publishing needs consent and moderation. |
| 10. Research | Copy a numbered bibliography. Validate link schemes before rendering | Inline source mapping, dates, previews, conflict detection, depth controls, persistent collections and report export. |
| 11. Settings | Search by setting or section and jump to the result | Live appearance preview, finer font and motion controls, diagnostics, active sessions, section resets and release notes. |
| 12. Reliability | Debounce Library search, reuse one storage snapshot per render, handle timestamped gallery data | Profile startup and streaming on low-end hardware, split heavy modules, virtualize history, measure deployment cache and offline behavior. Keep error reporting private. |
| 13. Privacy | Block temporary chat gallery uploads, check account identity after asynchronous reads, restrict attachment targets | Device locking where supported, retention controls, key storage and relay review, sandbox review, full verification of all temporary data paths and provider behavior. |
