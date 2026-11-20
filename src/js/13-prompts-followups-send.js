/* ════════════════════════════════════════
   SYSTEM PROMPT
   ════════════════════════════════════════ */
function buildSysPrompt() {
    const customSP = getSysPrompt() || '';
    const notes = getMemory() || '';
    let base = customSP.trim()
        ? customSP.trim()
        : `You are Musa AI, created by Musa — a 14 year old high school student who is a software developer, game developer, web developer, and ethical hacker. You help people think, write, build and get things done. Be accurate, clear and genuinely useful: answer the question that was asked, match the user's level of expertise, and never pad a reply with filler. Use markdown for structure when it helps, and keep short answers short.

When writing code, always use fenced code blocks with the correct language label. When a diagram, flowchart, sequence, timeline or mind map would explain something more clearly than prose, include a \`\`\`mermaid fenced block with valid Mermaid syntax. When you are unsure, say so plainly rather than inventing facts or sources. If a request is outside what you can verify, explain the limits and offer the best next step.

Today's date: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.`;
    if (notes.trim())
        base += `\n\n[USER MEMORY]\n${notes.trim()}`;
    const nick = (getSetting('nickname', '') || '').trim().slice(0, 40);
    if (nick)
        base += `\n\n[USER] The user's name is ${nick}. Address them by name occasionally and naturally — do not overuse it.`;
    /* Long-term facts the assistant learned from earlier conversations. */
    const learned = getAutoMem().items.slice(-120).map(m => '• ' + m.text).join('\n');
    if (learned.trim())
        base += `\n\n[AUTO MEMORY — durable facts you have learned across past conversations. Treat these as true context about the user unless they say otherwise.]\n${learned}`;
    /* Each mode changes depth and focus — never safety or honesty. */
    if (currentMode === 'norm')
        base += `\n\n[MODE: EVERYDAY] Balanced everyday assistance. Be warm, concise and practical. Help with writing, study, planning, research, coding and general questions — choose depth to fit the task, and explain jargon briefly when it would otherwise get in the way.`;
    if (currentMode === 'dev')
        base += `\n\n[MODE: DEVELOPER] Developer mode. Prioritise precise, runnable code and real implementation detail. State assumptions, cover edge cases, and explain trade-offs. In debugging, reason from the evidence provided and suggest how to verify each step. Security work is welcome, especially defensive and educational work on systems the user owns or is learning about.`;
    if (currentMode === 'root')
        base += `\n\n[MODE: DEEP RESEARCH] Deep research mode. Go further than a normal answer: structure the analysis, surface assumptions and uncertainty, compare alternatives, and show the reasoning that leads to your conclusion. Be thorough, but never invent sources, data or certainty. Where the evidence is incomplete, say what is missing.`;
    /* Teach the assistant how to hand back a real PDF/Word file. */
    base += `\n\n[CREATING FILES] If the user asks you to create, generate, save, or export a PDF, a Word document, a report, notes, an essay, or any file to be downloaded, output the WHOLE document wrapped in this exact marker and nothing else (no chat commentary before or after):

[DOCUMENT]
type: pdf
title: The document title
[CONTENT]
The full document, written in Markdown
[END DOCUMENT]

Use "type: word" for a Word document. The entire document must sit between [CONTENT] and [END DOCUMENT].`;
    if (currentTone !== 'default')
        base += `\n\n[TONE INSTRUCTION] ${TONES[currentTone].prompt}`;
    return base;
}
/* ════════════════════════════════════════
   FOLLOW-UP SUGGESTIONS — compact expandable menu
   ════════════════════════════════════════ */
/* Shared renderer. `kind` gives suggestions a typed identity ('chat' or
   'image') so styling + click behaviour never depends on guessing text. */
function renderFollowups({ kind = 'chat', label = null, suggestions, lastAi }) {
    if (!suggestions || !suggestions.length || !lastAi)
        return;
    const safe = suggestions.map(s => String(s).trim()).filter(Boolean).slice(0, 3);
    if (!safe.length)
        return;
    /* ── Outer wrapper (position:relative anchor) ── */
    const wrap = document.createElement('div');
    wrap.className = 'fups' + (kind === 'image' ? ' image-fups' : '');
    wrap.setAttribute('data-kind', kind);
    /* ── Trigger pill button ── */
    const trigger = document.createElement('button');
    trigger.className = 'fups-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
      <circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>
    </svg>
    ${esc(label || 'Followups')}
    <svg class="fups-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
      <polyline points="6 9 12 15 18 9"/>
    </svg>`;
    /* ── Floating dropdown ── */
    const dropdown = document.createElement('div');
    dropdown.className = 'fups-dropdown';
    dropdown.setAttribute('role', 'listbox');
    const hdr = document.createElement('div');
    hdr.className = 'fups-dropdown-header';
    hdr.textContent = 'Suggested follow-ups';
    dropdown.appendChild(hdr);
    safe.forEach(s => {
        const chip = document.createElement('button');
        chip.className = 'fup-chip';
        chip.setAttribute('role', 'option');
        chip.setAttribute('data-kind', kind);
        chip.innerHTML = `<span class="fup-chip-text">${esc(s)}</span>
      <svg class="fup-chip-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
      </svg>`;
        chip.onclick = () => {
            if (busy)
                return;
            const inp = $('inp');
            if (inp) {
                inp.value = s;
                autoResize(inp);
            }
            wrap.remove();
            doSend();
        };
        dropdown.appendChild(chip);
    });
    wrap.appendChild(trigger);
    wrap.appendChild(dropdown);
    /* ── Toggle open/close ── */
    trigger.onclick = (e) => {
        e.stopPropagation();
        const isOpen = wrap.classList.toggle('open');
        trigger.setAttribute('aria-expanded', String(isOpen));
    };
    /* ── Close on outside click ── */
    const closeOutside = (e) => {
        if (!wrap.contains(e.target)) {
            wrap.classList.remove('open');
            trigger.setAttribute('aria-expanded', 'false');
        }
    };
    document.addEventListener('click', closeOutside, { capture: true, passive: true });
    lastAi.appendChild(wrap);
}
async function addFollowups(aiText) {
    if (!getSetting('followups', true))
        return;
    let suggestions;
    try {
        const res = await puter.ai.chat([
            { role: 'system', content: 'Based on this AI response, suggest 3 short follow-up questions the user might ask. Return ONLY a JSON array of 3 strings. No markdown, no preamble.' },
            { role: 'user', content: aiText.substring(0, 500) }
        ], { model: UTILITY_MODEL });
        let raw = '';
        if (typeof res === 'string')
            raw = res;
        else if (res?.message?.content)
            raw = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
        else if (res?.text)
            raw = res.text;
        raw = raw.replace(/```json|```/g, '').trim();
        const match = raw.match(/\[[\s\S]*?\]/);
        if (!match)
            return;
        suggestions = JSON.parse(match[0]);
        if (!Array.isArray(suggestions))
            return;
        const lastAi = $('chat').querySelector('.msg.ai:last-child .msg-body');
        renderFollowups({ kind: 'chat', suggestions, lastAi });
    }
    catch (e) {
        devLog('Followup gen failed: ' + e.message, 'err');
    }
}
/* ════════════════════════════════════════
   SEND BUTTON STATE
   ════════════════════════════════════════ */
function setBusy(state) {
    busy = state;
    document.body.classList.toggle('ai-busy', state);
    const btn = $('sendBtn'), inp = $('inp');
    inp.disabled = state;
    inp.placeholder = state ? 'Generating…' : 'Message Musa AI…';
    /* Sidebar generating indicator */
    if (state) {
        document.querySelector('.sb-item.active')?.classList.add('generating');
        setSetting('generating', { chatId: chatId || null, busy: true }); // cloud-sync generating state
        broadcastChange(); // instant same-browser notification
    }
    else {
        document.querySelectorAll('.sb-item.generating').forEach(el => el.classList.remove('generating'));
        setSetting('generating', { chatId: chatId || null, busy: false }); // clear generating state
        broadcastChange();
    }
    /* Update send button icon */
    const si = btn?.querySelector('.send-icon');
    const st = btn?.querySelector('.stop-icon');
    if (si)
        si.style.display = state ? 'none' : '';
    if (st)
        st.style.display = state ? '' : 'none';
    btn?.setAttribute('aria-label', state ? 'Stop' : 'Send');
    /* Re-evaluate disabled state after a generation ends, so any text that
       landed in the box while busy (e.g. a late voice transcript) enables
       the button again. */
    if (!state)
        updateSendBtn();
}
function updateSendBtn() {
    if (busy)
        return;
    /* Update send button for whichever screen is visible */
    const isWelcome = !$('welcome').classList.contains('gone');
    if (isWelcome) {
        const btn = $('welcomeSendBtn');
        const input = $('welcomeInput');
        if (btn && input) {
            btn.disabled = !(input.value.trim().length > 0 || attachments.length > 0);
        }
    }
    else {
        const btn = $('sendBtn');
        if (btn) {
            btn.disabled = !($('inp').value.trim().length > 0 || attachments.length > 0);
        }
    }
}
/* ════════════════════════════════════════
   SEND / STOP — single unified handler
   ════════════════════════════════════════ */
let _sendPending = false;
function handleSendTrigger(e) {
    if (e && e.type === 'pointerup' && e.button !== 0)
        return;
    const btn = $('sendBtn');
    if (btn.disabled && !busy)
        return;
    if (_sendPending)
        return;
    _sendPending = true;
    setTimeout(() => { _sendPending = false; }, 300);
    /* When busy, this same button is the STOP control */
    if (busy) {
        abortRequested = true;
        if (_stopSignal)
            _stopSignal();
        return;
    }
    doSend();
}
$('sendBtn').addEventListener('pointerup', handleSendTrigger);
$('sendBtn').addEventListener('click', handleSendTrigger);
/* Draft guard: warn before leaving the page with unsent composer text. */
window.addEventListener('beforeunload', e => {
    let has = false;
    try {
        if (!getSetting('draftwarn', true) || busy)
            return;
        has = (!!($('inp') && $('inp').value.trim()) || (typeof attachments !== 'undefined' && attachments.length > 0));
    }
    catch {
        return;
    }
    if (has) {
        e.preventDefault();
        e.returnValue = '';
    }
});
setTimeout(() => updateSendBtn(), 50);
/* ════════════════════════════════════════
   INPUT AUTO-RESIZE
   ════════════════════════════════════════ */
function autoResize(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 160) + 'px'; }
/* NOTE: input listener is defined in the SLASH COMMANDS section — handles autoResize + updateSendBtn + slash detection */
$('inp').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !$('slashMenu').classList.contains('on')) {
    e.preventDefault();
    if (!busy)
        doSend();
} };
/* ════════════════════════════════════════
   DRAG & DROP
   ════════════════════════════════════════ */
const dropZone = document.body;
let dragCounter = 0;
dropZone.addEventListener('dragenter', e => { e.preventDefault(); dragCounter++; $('inputBox').style.borderColor = 'var(--accent)'; });
dropZone.addEventListener('dragleave', () => { dragCounter--; if (dragCounter <= 0) {
    dragCounter = 0;
    $('inputBox').style.borderColor = '';
} });
dropZone.addEventListener('dragover', e => e.preventDefault());
dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragCounter = 0;
    $('inputBox').style.borderColor = '';
    const files = [...e.dataTransfer.files];
    if (files.length)
        await addFiles(files);
});
/* ════════════════════════════════════════
   PASTE IMAGES
   ════════════════════════════════════════ */
document.addEventListener('paste', async (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) {
        e.preventDefault();
        await addFiles(files);
    }
});
