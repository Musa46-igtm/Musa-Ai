/* ════════════════════════════════════════
   SLASH COMMANDS
   ════════════════════════════════════════ */
const SLASH_COMMANDS = [
    { cmd: '/image', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>', label: 'Image', desc: 'Generate an image', template: 'a ' },
    { cmd: '/diagram', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="9" y="15" width="6" height="6"/><path d="M6 9v3h12V9M12 12v3"/></svg>', label: 'Diagram', desc: 'Create an interactive diagram', template: 'Create an interactive Musa Render diagram that explains:\n\n' },
    { cmd: '/summarize', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>', label: 'Summarize', desc: 'Condense to key points', template: 'Please summarize the following in 3-5 bullet points:\n\n' },
    { cmd: '/explain', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="9" y1="18" x2="15" y2="18"/><line x1="10" y1="22" x2="14" y2="22"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>', label: 'Explain', desc: 'Break it down simply', template: 'Explain this simply, as if to a beginner:\n\n' },
    { cmd: '/rewrite', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>', label: 'Rewrite', desc: 'Polish and improve', template: 'Rewrite the following text to be clearer and more polished:\n\n' },
    { cmd: '/translate', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>', label: 'Translate', desc: 'Translate to Spanish', template: 'Translate the following to Spanish:\n\n' },
    { cmd: '/bullets', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>', label: 'Bullets', desc: 'Turn into bullet list', template: 'Convert the following into a clear bullet-point list:\n\n' },
    { cmd: '/eli5', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>', label: 'ELI5', desc: 'Explain like I\'m 5', template: 'Explain this like I\'m 5 years old:\n\n' },
    { cmd: '/code', modes: ['dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>', label: 'Write code', desc: 'Generate code snippet', template: 'Write clean, well-commented code for the following:\n\n' },
    { cmd: '/debug', modes: ['dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>', label: 'Debug', desc: 'Find & fix bugs in code', template: 'Debug the following code and explain what is wrong and how to fix it:\n\n' },
    { cmd: '/refactor', modes: ['dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>', label: 'Refactor', desc: 'Optimize & clean up code', template: 'Refactor the following code for better performance and readability:\n\n' },
    { cmd: '/secure', modes: ['dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>', label: 'Security audit', desc: 'Spot vulnerabilities', template: 'Do a quick security audit of this code and list the risks:\n\n' },
    { cmd: '/architect', modes: ['root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>', label: 'Architect', desc: 'Design a system', template: 'Design a complete system architecture for:\n\n' },
    { cmd: '/haiku', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/><line x1="17" y1="15" x2="9" y2="15"/></svg>', label: 'Haiku', desc: 'Turn it into a haiku', template: 'Write a haiku about:\n\n' },
    { cmd: '/remember', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>', label: 'Remember', desc: 'Save something to memory', template: 'remember that ' },
    { cmd: '/roast', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>', label: 'Roast me', desc: 'Brutally roast this', template: 'Give a witty, sharp roast of the following:\n\n' },
    { cmd: '/doc', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>', label: 'Document', desc: 'Make a PDF / Word document', template: 'Create a complete document about:\n\n' },
    { cmd: '/search', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>', label: 'Web search', desc: 'Search the live web', template: '/search ' },
    { cmd: '/open', modes: ['norm', 'dev', 'root'], icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>', label: 'Open website', desc: 'Read a public web page', template: '/open https://' },
];
let slashFocusIdx = -1;
function buildSlashMenu(filter) {
    const menu = $('slashMenu');
    filter = (filter || '').toLowerCase();
    const mode = currentMode;
    const modeTitle = modeLabel(mode);
    /* Match against command + label (case-insensitive). */
    let matches = SLASH_COMMANDS.filter(c => c.cmd.slice(1).startsWith(filter) || c.label.toLowerCase().startsWith(filter));
    if (!matches.length) {
        menu.classList.remove('on');
        return;
    }
    /* MODE FILTERING (no AI, pure context):
       - When the user has only typed "/" (empty sub-filter), show ONLY the
         commands that belong to the current mode. Nothing from other modes.
       - The moment they type a letter, we search ACROSS all commands so
         anything is still reachable, but mode matches sort to the top. */
    let modeFiltered = false;
    if (filter === '') {
        matches = matches.filter(c => (c.modes || ['all']).includes(mode));
        modeFiltered = true;
        if (!matches.length) {
            menu.innerHTML = `<div class="slash-hdr">${modeTitle} Mode</div>`
                + `<div class="slash-empty">No mode-specific commands here — type a letter to search all commands.</div>`;
            menu.classList.add('on');
            menu._items = [];
            return;
        }
    }
    else {
        const rel = matches.filter(c => (c.modes || ['all']).includes(mode));
        const other = matches.filter(c => !(c.modes || ['all']).includes(mode));
        matches = [...rel, ...other];
    }
    menu.innerHTML = `<div class="slash-hdr">${modeFiltered ? modeTitle + ' Mode · commands' : 'Quick commands'}</div>`;
    slashFocusIdx = -1;
    matches.forEach((cmd, i) => {
        const el = document.createElement('div');
        el.className = 'slash-item';
        el.dataset.idx = i;
        el.innerHTML = `<span class="slash-icon">${cmd.icon}</span><span class="slash-name">${cmd.cmd}</span><span class="slash-desc">${cmd.desc}</span><span class="slash-kbd">Enter</span>`;
        el.onclick = () => applySlashCommand(cmd);
        menu.appendChild(el);
    });
    menu.classList.add('on');
    menu._items = matches;
}
function applySlashCommand(cmd) {
    if (cmd.cmd === '/image')
        setImageMode(true);
    const inp = $('inp');
    inp.value = cmd.template;
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
    autoResize(inp);
    updateSendBtn();
    $('slashMenu').classList.remove('on');
    slashFocusIdx = -1;
}
function closeSlashMenu() {
    $('slashMenu').classList.remove('on');
    slashFocusIdx = -1;
}
/* Input event handler for slash detection */
// Start on contact. Focus on release within the native gesture so mobile
// browsers can show the keyboard without a timer or a second tap.
{
    const field = $('inp');
    const box = $('inputBox');
    let start;
    const cancelOpening = () => {
        start = undefined;
        box.classList.remove('opening');
    };
    field.addEventListener('touchstart', event => {
        if (event.touches.length === 1 && !field.value && document.activeElement !== field && !field.disabled) {
            start = event.touches[0];
            box.classList.add('opening');
        }
    }, { passive: true });
    field.addEventListener('touchcancel', cancelOpening);
    field.addEventListener('touchmove', event => {
        if (!start)
            return;
        const touch = event.touches[0];
        if (event.touches.length !== 1 || Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > 10) {
            cancelOpening();
        }
    }, { passive: true });
    field.addEventListener('touchend', event => {
        if (!start)
            return;
        // The toolbar now occupies the original tap position.
        event.preventDefault();
        field.focus({ preventScroll: true });
        cancelOpening();
    }, { passive: false });
}
$('inp').addEventListener('input', () => {
    const v = $('inp').value;
    if (v.startsWith('/') && v.length > 0) {
        const query = v.slice(1);
        buildSlashMenu(query);
    }
    else {
        closeSlashMenu();
    }
    autoResize($('inp'));
    updateSendBtn();
});
/* Keyboard nav for slash menu */
$('inp').addEventListener('keydown', e => {
    const menu = $('slashMenu');
    if (!menu.classList.contains('on'))
        return;
    const items = menu.querySelectorAll('.slash-item');
    if (!items.length)
        return;
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashFocusIdx = Math.min(slashFocusIdx + 1, items.length - 1);
        items.forEach((el, i) => el.classList.toggle('focused', i === slashFocusIdx));
    }
    else if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashFocusIdx = Math.max(slashFocusIdx - 1, 0);
        items.forEach((el, i) => el.classList.toggle('focused', i === slashFocusIdx));
    }
    else if (e.key === 'Enter' && slashFocusIdx >= 0) {
        e.preventDefault();
        if (menu._items && menu._items[slashFocusIdx])
            applySlashCommand(menu._items[slashFocusIdx]);
    }
    else if (e.key === 'Escape') {
        closeSlashMenu();
    }
});
/* Close slash menu on outside click */
document.addEventListener('click', e => {
    if (!$('slashMenu').contains(e.target) && e.target !== $('inp'))
        closeSlashMenu();
});
/* ════════════════════════════════════════
   WEB COMMANDS — user-initiated, so no approval modal
   ════════════════════════════════════════ */
function isWebCommand(val) { return /^\/(search|browse|open)\b/i.test(String(val || '').trim()); }
async function resolveWebCommand(val, aiPrompt, signal, report, collect) {
    const m = /^\/(search|browse|open)\b\s*([\s\S]*)$/i.exec(String(val || '').trim());
    if (!m)
        return aiPrompt;
    const kind = m[1].toLowerCase();
    const arg = (m[2] || '').trim();
    if (!arg) {
        return aiPrompt + '\n\n[WEB COMMAND] The user typed a web command without an argument. Ask them what to '
            + (kind === 'search' ? 'search for.' : 'open.') + ' Do not invent a query or URL.';
    }
    if (!webAccessEnabled()) {
        return aiPrompt + '\n\n[WEB ACCESS OFF] Web access is turned off in Settings. Tell the user so and do not pretend to have looked anything up.';
    }
    let res;
    if (kind === 'search') {
        res = await webSearch(arg, signal, report);
    }
    else {
        report?.('Opening webpage…', 'running');
        res = await visitWebpage(arg, signal);
    }
    report?.(kind === 'search' ? searchActivitySummary(res) : res?.ok ? 'Webpage opened' : 'Could not open webpage', res?.ok ? 'done' : 'failed');
    if (!res || !res.ok) {
        const why = res && res.error ? res.error : 'the web source could not be reached';
        return aiPrompt + '\n\n[WEB LOOKUP FAILED] ' + why + ' Answer from your own knowledge if you can, and be clear that you could not verify it online.';
    }
    collect?.(res);
    return webResultsPromptBlock(aiPrompt, res, kind);
}
/* ════════════════════════════════════════
   MAIN SEND FUNCTION
   ════════════════════════════════════════ */
let pendingSendTimer;
let pendingSendTick;
function undoPendingSend() {
    if (pendingSendTimer === undefined)
        return;
    clearTimeout(pendingSendTimer);
    if (pendingSendTick !== undefined)
        clearInterval(pendingSendTick);
    pendingSendTick = undefined;
    pendingSendTimer = undefined;
    $('pendingSend').hidden = true;
}
$('undoSendBtn').onclick = () => {
    undoPendingSend();
    (document.body.classList.contains('on-welcome') ? $('welcomeInput') : $('inp')).focus();
};
for (const composer of [$('welcomeInput'), $('inp')]) {
    composer.addEventListener('input', undoPendingSend);
}
function doSend(onCommit) {
    if (busy || window.__aiRunning || pendingSendTimer !== undefined)
        return;
    const input = document.body.classList.contains('on-welcome') ? $('welcomeInput') : $('inp');
    const draft = input.value;
    const files = [...attachments];
    if (!draft.trim() && !files.length)
        return;
    const preference = Number(getSetting('sendDelay', 3));
    const delay = [0, 3, 5, 10].includes(preference) ? preference : 3;
    if (!delay) {
        sendConfirmedDraft();
        if (typeof onCommit === 'function')
            onCommit();
        return;
    }
    const owner = { chatId, activeBranch, tempChat, user };
    const box = input.closest('.welcome-composer, .input-box');
    if (box)
        box.before($('pendingSend'));
    $('pendingSend').hidden = false;
    $('undoSendBtn').focus();
    $('pendingSendSeconds').textContent = String(delay);
    $('pendingSend').style.setProperty('--send-delay', delay + 's');
    const sendAt = Date.now() + delay * 1000;
    pendingSendTick = setInterval(() => {
        $('pendingSendSeconds').textContent = String(Math.max(1, Math.ceil((sendAt - Date.now()) / 1000)));
    }, 100);
    pendingSendTimer = setTimeout(() => {
        undoPendingSend();
        const visible = document.body.classList.contains('on-welcome') ? $('welcomeInput') : $('inp');
        if (visible !== input || input.value !== draft || chatId !== owner.chatId ||
            activeBranch !== owner.activeBranch || tempChat !== owner.tempChat || user !== owner.user ||
            attachments.length !== files.length || attachments.some((file, i) => file !== files[i]))
            return;
        if (busy || window.__aiRunning)
            return;
        sendConfirmedDraft();
        if (typeof onCommit === 'function')
            onCommit();
    }, delay * 1000);
}
async function sendConfirmedDraft() {
    if (busy || window.__aiRunning) {
        toast('Please wait for the current response.');
        return;
    }
    /* Clear any stale abort/retry from a previous turn before starting work. */
    abortRequested = false;
    if (_rateRetryTimer) {
        clearTimeout(_rateRetryTimer);
        _rateRetryTimer = null;
    }
    /* Get input value from welcome screen or chat composer */
    const isWelcome = document.body.classList.contains('on-welcome');
    const inputEl = isWelcome ? $('welcomeInput') : $('inp');
    const val = inputEl ? inputEl.value.trim() : '';
    if (!val && !attachments.length)
        return;
    saveDraftText('');
    _userScrolled = false;
    /* Once the conversation moves on, any unanswered choice or quiz card is
       dimmed so it can no longer be acted on. Answered cards keep their state. */
    document.querySelectorAll('#chat .render-choice-card:not(.is-submitted), #chat .render-quiz-card:not([data-quiz-answered="true"])').forEach(section => {
        section.classList.add('render-stale');
        section.classList.remove('is-graded');
        section.querySelectorAll('[data-correct="true"], [data-wrong="true"]').forEach(b => {
            b.removeAttribute('data-correct');
            b.removeAttribute('data-wrong');
        });
        const send = section.querySelector('.msg-act');
        if (send)
            send.setAttribute('disabled', 'true');
        const note = section.querySelector('.render-note');
        if (note)
            note.setAttribute('disabled', 'true');
    });
    /* ── Memory interception (held in temporary chat — nothing may persist) ── */
    const memItem = tryExtractMemory(val);
    if (memItem && !tempChat) {
        inputEl.value = '';
        inputEl.style.height = 'auto';
        updateSendBtn();
        if (!chatId) {
            chatMsgs = [];
            $('chat').innerHTML = '';
        }
        showChat();
        chatMsgs.push({ role: 'user', text: val, img: null, ts: new Date().toISOString() });
        const userIdx = chatMsgs.length - 1;
        renderMsg(val, 'user', false, null, currentTone, userIdx, false, chatMsgs[userIdx].ts);
        /* ChatGPT-style "Saving to memory…" indicator */
        const savingRow = document.createElement('div');
        savingRow.className = 'memory-saving';
        savingRow.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#a5b4fc" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg> Saving to memory<div class="memory-saving-dots"><span></span><span></span><span></span></div>`;
        $('chat').appendChild(savingRow);
        scrollBot(true);
        busy = true; // block a second send during the "Saving to memory…" pause
        await new Promise(r => setTimeout(r, 850));
        busy = false;
        savingRow.remove();
        const saved = saveToMemory(memItem);
        if (saved) {
            const confirmText = `Got it! I've saved that to your memory:\n\n> ${memItem}\n\nI'll keep this in mind for all future conversations.`;
            chatMsgs.push({ role: 'ai', text: confirmText, tone: 'default', ts: new Date().toISOString(), model: selectedModel });
            const aiIdx = chatMsgs.length - 1;
            renderMsg(confirmText, 'ai', true, null, 'default', aiIdx, false, chatMsgs[aiIdx].ts, selectedModel);
            toast('Saved to memory!', 'ok');
            if (!chatId) {
                chatId = Date.now().toString();
                const d = store();
                d.chats.push({ id: chatId, title: 'Memory saved', msgs: [...chatMsgs], ts: new Date().toISOString(), updatedAt: Date.now(), tone: currentTone, mode: currentMode, projectId: activeProjectId || null });
                save(d);
                renderHistory();
            }
            else {
                await saveChat();
            }
        }
        else {
            const alreadyText = `That's already in your memory! Here's what I know:\n\n> ${memItem}`;
            chatMsgs.push({ role: 'ai', text: alreadyText, tone: 'default', ts: new Date().toISOString(), model: selectedModel });
            const alreadyIdx = chatMsgs.length - 1;
            renderMsg(alreadyText, 'ai', true, null, 'default', alreadyIdx, false, chatMsgs[alreadyIdx].ts, selectedModel);
            if (chatId)
                await saveChat();
        }
        return;
    }
    closeSlashMenu();
    if (!chatId) {
        chatMsgs = [];
        $('chat').innerHTML = '';
    }
    const imageAtt = attachments.find(a => a.kind !== 'doc');
    const imgDataUrl = imageAtt ? imageAtt.dataUrl : null;
    const docs = attachments.filter(a => a.kind === 'doc');
    const showVal = docs.length ? [val, ...docs.map(d => 'Attached document: ' + d.name)].filter(Boolean).join('\n\n') : val;
    let finalMsg = val;
    /* Even with Image Mode off, a clear "draw/generate me an image" request is
       routed to the image model automatically. */
    const autoImage = !imageMode && !docs.length && detectImageIntent(val);
    if (autoImage)
        devLog('Auto image intent detected — using the image model', 'ok');
    setBusy(true);
    attachments = [];
    renderAttachPreview();
    // Chaos Mode reframing
    if (chaosMode && navigator.onLine && val && !imageMode && !autoImage) {
        $('chaosToggleBtn').classList.add('chaos-wiggle');
        setTimeout(() => $('chaosToggleBtn').classList.remove('chaos-wiggle'), 400);
        try {
            const reframing = CHAOS_PROMPTS[Math.floor(Math.random() * CHAOS_PROMPTS.length)];
            const res = await aiChat([
                { role: 'system', content: reframing },
                { role: 'user', content: val }
            ], { model: UTILITY_MODEL });
            let rewrote = '';
            if (typeof res === 'string')
                rewrote = res;
            else if (res?.message?.content)
                rewrote = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
            if (rewrote) {
                finalMsg = rewrote;
                $('chaosBanner').classList.add('on');
                setTimeout(() => $('chaosBanner').classList.remove('on'), 3500);
            }
        }
        catch {
            devLog('Chaos reframing failed', 'err');
        }
    }
    showChat();
    /* Clear whichever composer actually held the text — on the welcome screen
       that's welcomeInput, not the main #inp. */
    const clearEl = isWelcome ? $('welcomeInput') : $('inp');
    if (clearEl) {
        clearEl.value = '';
        clearEl.style.height = 'auto';
    }
    updateSendBtn();
    chatMsgs.push({ role: 'user', text: showVal, img: imgDataUrl, ts: new Date().toISOString() });
    if (!chatId) {
        if (tempChat) {
            /* Temporary chat: a private session id, nothing written to disk. */
            chatId = 'temp_' + Date.now().toString(36);
            renderHistory();
        }
        else {
            chatId = Date.now().toString();
            const d = store();
            d.chats.push({ id: chatId, title: cleanTitle('', showVal), msgs: [...chatMsgs], ts: new Date().toISOString(), updatedAt: Date.now(), tone: currentTone, mode: currentMode, projectId: activeProjectId || null });
            save(d);
            renderHistory();
        }
        const sentChatId = chatId;
        const sentBy = user;
        const initialTitle = cleanTitle('', showVal);
        if (!tempChat && navigator.onLine && getSetting('autotitle', true))
            genTitle(showVal).then(t => {
                if (user !== sentBy || t === initialTitle)
                    return;
                const d2 = store();
                const i = d2.chats.findIndex(c => c.id === sentChatId);
                if (i !== -1 && d2.chats[i].title === initialTitle) {
                    d2.chats[i].title = t;
                    d2.chats[i].updatedAt = Date.now();
                    save(d2);
                    const titleEl = document.querySelector(`.sb-item[data-id="${sentChatId}"] .sb-title`);
                    if (titleEl) {
                        let j = 0;
                        const itv = setInterval(() => {
                            j++;
                            titleEl.textContent = t.substring(0, j);
                            if (j >= t.length) {
                                clearInterval(itv);
                                setTimeout(renderHistory, 500);
                            }
                        }, 40);
                    }
                    else
                        renderHistory();
                }
            }).catch(() => { });
    }
    else {
        await saveChat();
    }
    const userMsgIdx = chatMsgs.length - 1;
    renderMsg(showVal, 'user', false, imgDataUrl, currentTone, userMsgIdx, false, chatMsgs[userMsgIdx].ts);
    scrollBot(true);
    /* Fold attached document text into the prompt sent to the model */
    let aiPrompt = finalMsg;
    if (docs.length) {
        const blocks = docs.map(d => `--- Attached document: ${d.name} ---\n${d.text}`);
        aiPrompt = (finalMsg ? finalMsg + '\n\n' : 'Please review the attached document(s).\n\n') + blocks.join('\n\n');
        if (aiPrompt.length > 40000)
            aiPrompt = aiPrompt.slice(0, 40000) + '\n…(truncated)';
    }
    /* Call the new streaming AI function. Web commands take priority even if
       Image Mode happens to be left on from an earlier request. */
    const wantsImage = imageMode || autoImage;
    const isRenderRequest = /\bmusa[\s-]*render\b/i.test(val);
    if (!isRenderRequest && !isWebCommand(val) && !/^(?:please\s+)?(?:search|look up|research)\b/i.test(val) && wantsImage && navigator.onLine) {
        if (autoImage)
            toast('Looks like an image request — generating it', 'ok');
        generateImage(finalMsg, imgDataUrl ? { inputImage: imgDataUrl } : {});
    }
    else if (!isRenderRequest && !isWebCommand(val) && wantsImage && !navigator.onLine) {
        toast('Image generation needs internet — answering in text instead.', 'warn');
        callLocalAI(aiPrompt + '\n\nImage generation is unavailable offline. Reply with a useful text-only description, prompt, or plan; do not claim to have generated an image.');
    }
    else {
        if (!navigator.onLine && !imageMode && !autoImage) {
            const offlinePrompt = isWebCommand(val)
                ? aiPrompt + '\n\nWeb search and internet access are unavailable offline. Do not pretend to browse or invent current facts. Explain the limitation and answer from general knowledge if possible.'
                : aiPrompt;
            callLocalAI(offlinePrompt);
        }
        else if (isLocalModel(selectedModel) && !imageMode && !autoImage)
            callLocalAI(aiPrompt);
        else
            callAI(aiPrompt, imgDataUrl, false, val);
    }
}
/* ════════════════════════════════════════
   TIME CAPSULE
   ════════════════════════════════════════ */
function checkCapsules() {
    const count = user ? getCapsules().filter(c => Date.now() >= Number(c.deliverAt)).length : 0;
    const badge = $('sbCapsuleReady');
    if (badge) {
        badge.hidden = !count;
        badge.textContent = count ? count + ' ready' : '';
    }
    if (count)
        updateCapsuleCountdowns();
}
function openReadyCapsule(id) {
    if (!user || busy || tempChat) {
        toast('Finish your reply or exit temporary chat before opening a capsule.', 'warn');
        return;
    }
    const capsule = getCapsules().find(c => String(c.id) === id);
    if (!capsule || Date.now() < Number(capsule.deliverAt))
        return;
    const deliveryId = 'capsule-' + id;
    const data = store();
    if (data.chats.some(c => c.id === deliveryId)) {
        setCapsules(getCapsules().filter(c => String(c.id) !== id));
        closeModal();
        openSavedChat(deliveryId);
        checkCapsules();
        return;
    }
    undoPendingSend();
    clearComposerAttachments();
    resetBranches();
    closeModal();
    chatId = deliveryId;
    _modeLocked = false;
    const ts = new Date().toISOString();
    chatMsgs = [{ role: 'user', text: capsule.text, tone: 'default', ts }];
    data.chats.push({ id: deliveryId, title: 'Time Capsule', msgs: [...chatMsgs], ts, updatedAt: Date.now(), tone: currentTone, mode: currentMode });
    save(data);
    setCapsules(getCapsules().filter(c => String(c.id) !== id));
    renderHistory();
    rebuildChatFromMsgs(chatMsgs, null);
    showChat();
    checkCapsules();
    const prompt = 'I just opened a Time Capsule, a message I wrote to my future self:\n\n' +
        capsule.text + '\n\nReflect on what I wrote and offer a brief, encouraging thought about growth.';
    if (navigator.onLine)
        callAI(prompt, null, false);
    else
        callLocalAI(prompt);
}
/* Live-updating countdown strings for time capsule items */
function capsuleCountdown(c) {
    const remain = c.deliverAt - Date.now();
    if (remain <= 0)
        return 'Ready to open';
    const d = Math.floor(remain / 86400000);
    const h = Math.floor((remain % 86400000) / 3600000);
    const m = Math.floor((remain % 3600000) / 60000);
    const s = Math.floor((remain % 60000) / 1000);
    if (d > 0)
        return `${d}d ${h}h`;
    if (h > 0)
        return `${h}h ${m}m`;
    if (m > 0)
        return `${m}m ${s}s`;
    return `${s}s`;
}
function capsuleDeliveryDate(c) {
    return new Date(c.deliverAt).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function capsuleProgress(c) {
    const total = c.deliverAt - c.createdAt;
    if (total <= 0)
        return 100;
    const elapsed = Date.now() - c.createdAt;
    return Math.min(100, Math.max(0, (elapsed / total) * 100));
}
function updateCapsuleCountdowns() {
    /* Update any open time capsule modal's countdown timers */
    const container = document.getElementById('tcCountdownContainer');
    if (!container || !user)
        return;
    const caps = getCapsules();
    container.querySelectorAll('[data-capsule-id]').forEach(el => {
        const capsule = caps.find(c => String(c.id) === el.dataset.capsuleId);
        if (!capsule) {
            el.remove();
            return;
        }
        const timeEl = el.querySelector('.tc-pending-time');
        const fillEl = el.querySelector('.tc-progress-fill');
        if (timeEl)
            timeEl.textContent = capsuleCountdown(capsule);
        el.querySelector('.tc-open-btn').hidden = Date.now() < Number(capsule.deliverAt);
        // @ts-ignore legacy classic-script port
        if (fillEl)
            fillEl.style.width = capsuleProgress(capsule) + '%';
    });
}
