"use strict";
/* ════════════════════════════════════════
   KEYBOARD SHORTCUTS
   ════════════════════════════════════════ */
document.addEventListener('keydown', e => {
    /* Never act on the page behind a modal, Settings or the onboarding tour. */
    if (typeof isOverlayOpen === 'function' && isOverlayOpen())
        return;
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandSearch();
        return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!busy) {
            startNewChat();
            $('inp').focus();
        }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        const workspace = $('main')?.dataset.page;
        if (workspace === 'discoverScreen' || workspace === 'libraryScreen') {
            $(workspace === 'discoverScreen' ? 'discSearch' : 'libSearch')?.focus();
        }
        else {
            $('inp')?.focus();
        }
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'f') {
        e.preventDefault();
        if (!busy)
            openGlobalSearch();
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFocusMode(!document.body.classList.contains('focus-mode'));
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
        e.preventDefault();
        $('menuBtn').click();
    }
});
/* Keyboard shortcuts help panel — opened via the header ? button or the
   "?" key (when not typing in the input). */
const SHORTCUTS = [
    { keys: '⌘/Ctrl + Shift + K', desc: 'Open Command Search' },
    { keys: '⌘/Ctrl + K', desc: 'Start a new chat' },
    { keys: '⌘/Ctrl + F', desc: 'Search all chats' },
    { keys: '⌘/Ctrl + Shift + F', desc: 'Toggle focus mode' },
    { keys: '⌘/Ctrl + B', desc: 'Toggle sidebar' },
    { keys: '⌘/Ctrl + /', desc: 'Focus the input box' },
    { keys: 'Enter', desc: 'Send message' },
    { keys: 'Shift + Enter', desc: 'New line in input' },
    { keys: 'Esc', desc: 'Close menus / modals' },
    { keys: 'Type /', desc: 'Open the slash-command menu' },
    { keys: '?', desc: 'Show this shortcuts panel' },
    { keys: 'Up / Down', desc: 'Navigate slash / quick suggestions' },
];
function openShortcuts() {
    openModal('Keyboard Shortcuts', `<div class="sc-list">${SHORTCUTS.map(s => `
      <div class="sc-row"><span class="sc-keys">${esc(s.keys)}</span><span class="sc-desc">${esc(s.desc)}</span></div>`).join('')}</div>
     <div class="sc-foot">Tip: type <b>/</b> in the box to see command suggestions, just like chatting with an assistant.</div>`);
}
$('shortcutsBtn').onclick = openShortcuts;
document.addEventListener('keydown', e => {
    const editing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    if (e.key === '?' && !editing && !isOverlayOpen() && !busy) {
        e.preventDefault();
        openShortcuts();
    }
});
/* ════════════════════════════════════════
   MESSAGE REACTIONS
   ════════════════════════════════════════
   Real counts, synced to the account like every other setting:
   musa_reactions_<user> = { "<key>": { "👍":1, "❤️":1 } }

   The key has to survive reindexing (retry / branch / regenerate shuffle the
   message positions), so it is chat + role + the message's own timestamp —
   never a positional index. Messages with no ts (very old ones) fall back to
   the legacy chatId_msgIndex key, and anything stored under that old key is
   migrated onto the stable key the first time the message is rendered.
   ════════════════════════════════════════ */
const REACTION_EMOJIS = ['👍', '❤️', '🔥', '💡', '😮', '🎯'];
function reactionKey(chatId, msg, idx) {
    if (msg && msg.ts)
        return chatId + '_' + (msg.role || 'ai') + '_' + msg.ts;
    return legacyReactionKey(chatId, idx);
}
function legacyReactionKey(chatId, idx) { return chatId + '_' + idx; }
function getReactions() {
    const k = userKey('reactions'), legacy = 'musa_reactions_' + (user || '');
    let raw = null;
    try {
        raw = localStorage.getItem(k);
        if (raw === null && legacy !== k)
            raw = localStorage.getItem(legacy);
    }
    catch { }
    try {
        const v = JSON.parse(raw || '{}');
        /* Timestamped wrapper lets a decrement win the cross-device merge. */
        if (v && typeof v === 'object' && v.items && typeof v.items === 'object')
            return v.items;
        return v || {};
    }
    catch {
        return {};
    }
}
function saveReactions(data) {
    try {
        setSetting('reactions', { ts: Date.now(), items: data });
    }
    catch {
        try {
            localStorage.setItem(userKey('reactions'), JSON.stringify({ ts: Date.now(), items: data }));
        }
        catch { }
    }
}
function renderReactionTray(tray, key) {
    tray.innerHTML = '';
    const data = getReactions();
    const mine = data[key] || {};
    REACTION_EMOJIS.forEach(e => {
        const count = Math.max(0, Number(mine[e]) || 0);
        if (!count)
            return;
        const pill = document.createElement('span');
        pill.className = 'reaction-pill mine';
        pill.title = 'Click to remove';
        pill.innerHTML = e + ' <span class="r-count">' + count + '</span>';
        pill.onclick = () => {
            const d = getReactions();
            if (d[key]) {
                if (Number(d[key][e]) > 1)
                    d[key][e] = Number(d[key][e]) - 1;
                else
                    delete d[key][e];
                if (!Object.keys(d[key]).length)
                    delete d[key];
            }
            saveReactions(d);
            renderReactionTray(tray, key);
        };
        tray.appendChild(pill);
    });
    // + button
    const addBtn = document.createElement('button');
    addBtn.className = 'reaction-add-btn';
    addBtn.type = 'button';
    addBtn.title = 'Add reaction';
    addBtn.setAttribute('aria-label', 'Add reaction');
    addBtn.setAttribute('aria-haspopup', 'menu');
    addBtn.setAttribute('aria-expanded', 'false');
    addBtn.textContent = '+';
    addBtn.onclick = e => { e.stopPropagation(); openReactionPicker(addBtn, key, tray); };
    tray.appendChild(addBtn);
}
let activePickerKey = null;
function openReactionPicker(anchor, key, tray) {
    // Remove any existing picker
    document.querySelectorAll('.reaction-picker').forEach(p => p.remove());
    document.querySelectorAll('.reaction-add-btn[aria-expanded="true"]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    if (activePickerKey === key) {
        activePickerKey = null;
        return;
    }
    activePickerKey = key;
    anchor.setAttribute('aria-expanded', 'true');
    const picker = document.createElement('div');
    picker.className = 'reaction-picker';
    picker.setAttribute('role', 'menu');
    picker.style.position = 'relative';
    const existing = getReactions()[key] || {};
    REACTION_EMOJIS.forEach(emoji => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = emoji;
        btn.title = emoji;
        btn.setAttribute('aria-label', emoji);
        if (existing[emoji]) {
            btn.classList.add('on');
            btn.title = emoji + ' — click to remove';
        }
        btn.onclick = e => {
            e.stopPropagation();
            const d = getReactions();
            if (!d[key])
                d[key] = {};
            if (d[key][emoji]) {
                delete d[key][emoji];
            }
            else {
                d[key][emoji] = 1;
            }
            if (!Object.keys(d[key]).length)
                delete d[key];
            saveReactions(d);
            renderReactionTray(tray, key);
            closeReactionPicker();
            anchor.focus();
        };
        picker.appendChild(btn);
    });
    // Position picker above add button
    anchor.style.position = 'relative';
    anchor.parentNode.style.position = 'relative';
    anchor.parentNode.appendChild(picker);
    picker.style.position = 'absolute';
    picker.style.bottom = '28px';
    picker.style.left = '0';
    picker.style.zIndex = '300';
    function closeReactionPicker() {
        picker.remove();
        activePickerKey = null;
        anchor.setAttribute('aria-expanded', 'false');
        document.removeEventListener('click', onOutside);
        document.removeEventListener('keydown', onKeyDown);
    }
    function onOutside() { closeReactionPicker(); }
    function onKeyDown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeReactionPicker();
            anchor.focus();
        }
    }
    // Click outside to close
    setTimeout(() => {
        document.addEventListener('click', onOutside);
        document.addEventListener('keydown', onKeyDown);
    }, 0);
}
/* Attach reaction tray to a message row. `legacyKey` is the old positional key
   (chatId_msgIndex) — anything stored there is moved onto the stable key so
   reactions stay pinned to the message even if the chat reindexes. */
function attachReactionTray(row, key, legacyKey) {
    const body = row.querySelector('.msg-body');
    if (!body)
        return;
    if (legacyKey && legacyKey !== key) {
        try {
            const d = getReactions();
            if (d[legacyKey]) {
                const target = d[key] || (d[key] = {});
                for (const em of Object.keys(d[legacyKey])) {
                    target[em] = Math.max(Number(target[em]) || 0, Number(d[legacyKey][em]) || 0);
                }
                delete d[legacyKey];
                saveReactions(d);
            }
        }
        catch { }
    }
    const tray = document.createElement('div');
    tray.className = 'reaction-tray';
    body.appendChild(tray);
    renderReactionTray(tray, key);
}
/* ════════════════════════════════════════
   MEMORY VIA CHAT
   ════════════════════════════════════════
   Patterns: "remember that X", "Musa remember X",
   "add to memory: X", "save to memory: X", "don't forget X"
   ════════════════════════════════════════ */
const MEMORY_PATTERNS = [
    /^(?:musa[,\s]+)?remember\s+(?:that\s+)?(.+)/i,
    /^(?:musa[,\s]+)?please\s+remember\s+(?:that\s+)?(.+)/i,
    /^add\s+(?:this\s+)?to\s+(?:my\s+)?memory[:\s]+(.+)/i,
    /^save\s+(?:this\s+)?to\s+(?:my\s+)?memory[:\s]+(.+)/i,
    /^(?:musa[,\s]+)?don['']t\s+forget[:\s]+(.+)/i,
    /^note(?:\s+that|\s+this)?[:\s]+(.+)/i,
    /^keep\s+(?:this\s+)?in\s+mind[:\s]+(.+)/i,
];
function tryExtractMemory(text) {
    const t = text.trim();
    for (const pat of MEMORY_PATTERNS) {
        const m = t.match(pat);
        if (m && m[1] && m[1].trim().length > 2)
            return m[1].trim();
    }
    return null;
}
function saveToMemory(item) {
    const existing = getMemory() || '';
    const lines = existing.split('\n').map(l => l.trim()).filter(Boolean);
    // Avoid duplicates
    if (lines.some(l => l.replace(/^[•\-\s]+/, '').toLowerCase() === item.toLowerCase()))
        return false;
    const newNotes = [...lines, '• ' + item].join('\n');
    setMemory(newNotes);
    return true;
}
/* ════════════════════════════════════════
   AUTOMATIC CROSS-CHAT MEMORY
   Learns durable facts from every exchange and keeps them until the user
   forgets them (or deletes the chat they came from).
   ════════════════════════════════════════ */
const AUTO_MEMORY_MAX = 300;
let memoryRevision = 0;
let _learningExchange = false;
let _backfillingMemory = false;
let _lastLearnToastAt = 0;
function getAutoMem() {
    const v = getSetting('autoMemory', { ts: 0, items: [] });
    if (Array.isArray(v))
        return { ts: 0, items: v };
    return { ts: (v && v.ts) || 0, items: Array.isArray(v && v.items) ? v.items : [] };
}
function setAutoMem(obj) {
    obj.ts = Date.now();
    try {
        setSetting('autoMemory', obj);
    }
    catch { }
}
/* Settings → Personalization: list learned facts with per-item forget. */
function renderLearnedMemList() {
    const list = $('memLearnedList');
    if (!list)
        return;
    const items = (getAutoMem().items) || [];
    const count = $('memLearnedCount');
    if (count)
        count.textContent = items.length
            ? items.length + ' fact' + (items.length === 1 ? '' : 's') + ' learned'
            : 'Nothing learned yet';
    if (!items.length) {
        list.innerHTML = '<div class="mem-empty">No learned facts yet — Musa picks these up automatically as you chat.</div>';
        return;
    }
    list.innerHTML = '';
    const titles = new Map(store().chats.map(chat => [chat.id, chat.title]));
    items.slice().reverse().forEach(entry => {
        const row = document.createElement('div');
        row.className = 'mem-item';
        const tx = document.createElement('span');
        tx.textContent = entry.text || '';
        if (entry.chatId && titles.has(entry.chatId)) {
            const source = document.createElement('small');
            source.className = 'memory-origin';
            source.textContent = 'From ' + (titles.get(entry.chatId) || 'Untitled chat');
            tx.append(source);
        }
        const del = document.createElement('button');
        del.className = 'mem-del';
        del.title = 'Forget this';
        del.textContent = '×';
        del.onclick = () => forgetAutoMemory(entry.text);
        del.setAttribute('aria-label', 'Forget ' + entry.text);
        const edit = document.createElement('button');
        edit.className = 'utility-pill';
        edit.type = 'button';
        edit.textContent = 'Edit';
        const account = user;
        edit.onclick = () => {
            const field = document.createElement('textarea');
            field.className = 'field-input';
            field.maxLength = 300;
            field.value = entry.text;
            field.setAttribute('aria-label', 'Edit memory');
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'utility-pill';
            cancel.textContent = 'Cancel';
            cancel.onclick = renderLearnedMemList;
            row.replaceChildren(field, cancel, edit);
            field.focus();
            edit.textContent = 'Save';
            edit.onclick = () => {
                if (account !== user)
                    return;
                const value = field.value.trim().replace(/\s+/g, ' ');
                const current = getAutoMem();
                const item = current.items.find(m => m.id === entry.id && m.text === entry.text);
                if (!item)
                    return renderLearnedMemList();
                if (!_memNorm(value) || current.items.some(m => m !== item && _memNorm(m.text) === _memNorm(value))) {
                    toast('Enter a unique memory.');
                    return;
                }
                memoryRevision++;
                item.text = value;
                setAutoMem(current);
                renderLearnedMemList();
            };
        };
        row.append(tx, edit, del);
        list.appendChild(row);
    });
}
function forgetAutoMemory(text) {
    memoryRevision++;
    const obj = getAutoMem();
    const n = _memNorm(text);
    obj.items = obj.items.filter(m => _memNorm(m.text) !== n);
    setAutoMem(obj);
    renderLearnedMemList();
    toast('Forgotten', 'ok');
}
const _memNorm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
/* Merge extracted facts into memory; returns how many were actually added. */
function addAutoMemories(facts, sourceChatId) {
    if (!Array.isArray(facts) || !facts.length)
        return 0;
    const obj = getAutoMem();
    const seen = new Set(obj.items.map(m => _memNorm(m.text)));
    let added = 0;
    facts.forEach(f => {
        const text = String(f || '').replace(/^[•\-\s]+/, '').replace(/\s+/g, ' ').trim();
        if (text.length < 6 || text.length > 300)
            return;
        const n = _memNorm(text);
        if (!n || seen.has(n))
            return;
        /* Near-duplicate: one fact is a sub-phrase of an existing one. */
        // @ts-ignore legacy classic-script port
        if ([...seen].some(e => e.length > 14 && n.length > 14 && (e.includes(n) || n.includes(e))))
            return;
        seen.add(n);
        obj.items.push({
            id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            text,
            chatId: sourceChatId || null,
            ts: Date.now(),
        });
        added++;
    });
    if (!added)
        return 0;
    if (obj.items.length > AUTO_MEMORY_MAX)
        obj.items = obj.items.slice(-AUTO_MEMORY_MAX);
    setAutoMem(obj);
    return added;
}
/* Remove everything learned from the given chat ids (called on delete). */
function purgeAutoMemoryForChats(ids) {
    const set = new Set((ids || []).filter(Boolean));
    if (!set.size)
        return;
    const obj = getAutoMem();
    const before = obj.items.length;
    obj.items = obj.items.filter(m => !m.chatId || !set.has(m.chatId));
    if (obj.items.length !== before)
        setAutoMem(obj);
}
const LEARN_SYS_PROMPT = 'You extract durable, reusable facts for a long-term memory store. ' +
    'Capture stable details about the user, their projects, preferences, goals, tools, decisions and recurring context. ' +
    'Ignore small talk, one-off questions, transient states, formatting, and anything already implied. ' +
    'Write each fact as a short standalone sentence (max ~25 words). ' +
    'Return ONLY a JSON array of strings. If nothing is worth remembering long-term, return [].';
function parseFacts(raw) {
    let s = typeof raw === 'string' ? raw
        : (raw?.message?.content ? (Array.isArray(raw.message.content) ? raw.message.content[0].text : raw.message.content)
            : (raw?.text || ''));
    s = String(s || '').replace(/```json|```/g, '').trim();
    const match = s.match(/\[[\s\S]*?\]/);
    if (!match)
        return [];
    try {
        const a = JSON.parse(match[0]);
        return Array.isArray(a) ? a : [];
    }
    catch {
        return [];
    }
}
async function extractFacts(text) {
    const res = await aiChat([
        { role: 'system', content: LEARN_SYS_PROMPT },
        { role: 'user', content: String(text).slice(0, 4000) },
    ], { model: UTILITY_MODEL });
    return parseFacts(res);
}
/* Called after each completed reply. Cheap (mini), throttled, fail-quiet. */
async function learnFromExchange(userText, aiText, sourceChatId) {
    if (_learningExchange)
        return;
    /* Temporary chats may not leak anything into persistent memory. */
    if (tempChat)
        return;
    /* Background memory is a preference the user can switch off. */
    if (!getSetting('memlearning', true))
        return;
    if (!user || !window.puter || !sourceChatId)
        return;
    const u = String(userText || '').trim();
    const a = String(aiText || '').trim();
    if (!u || !a)
        return;
    /* Skip trivial exchanges that can't hold durable facts. */
    if (u.length < 12 && a.length < 80)
        return;
    const account = user;
    const revision = memoryRevision;
    _learningExchange = true;
    try {
        const facts = await extractFacts(`User: ${u.slice(0, 2000)}\n\nAssistant: ${a.slice(0, 6000)}`);
        if (revision !== memoryRevision || account !== user || tempChat || !getSetting('memlearning', true) ||
            !store().chats.some(c => c.id === sourceChatId))
            return;
        const added = addAutoMemories(facts, sourceChatId);
        if (added > 0) {
            devLog(`Auto-memory: learned ${added} new fact(s)`, 'ok');
            /* Keep the toast rare so it stays a pleasant surprise. */
            if (Date.now() - _lastLearnToastAt > 90000) {
                _lastLearnToastAt = Date.now();
                toast(added === 1 ? 'Musa remembered something new' : `Musa remembered ${added} new things`, 'ok', 2200);
            }
        }
    }
    catch (e) {
        devLog('Auto-memory extraction failed: ' + ((e && e.message) || 'error'), 'warn');
    }
    finally {
        _learningExchange = false;
    }
}
/* One-time backfill: learn from conversations that already exist. */
async function learnFromPastChats(onProgress) {
    if (_backfillingMemory) {
        toast('Already learning from your chats…');
        return 0;
    }
    if (!user || !window.puter) {
        toast('Sign in to learn from chats', 'err');
        return 0;
    }
    // @ts-ignore legacy classic-script port
    const chats = [...store().chats].sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0)).slice(0, 30);
    if (!chats.length) {
        toast('No chats to learn from');
        return 0;
    }
    const account = user;
    const revision = memoryRevision;
    _backfillingMemory = true;
    let total = 0;
    try {
        for (let i = 0; i < chats.length; i++) {
            if (revision !== memoryRevision || account !== user)
                break;
            const c = chats[i];
            if (!store().chats.some(item => item.id === c.id))
                continue;
            const transcript = (c.msgs || [])
                .filter(m => m.text && m.role)
                .slice(-14)
                .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
                .join('\n');
            if (transcript.length < 60)
                continue;
            try {
                const facts = await extractFacts(transcript);
                if (revision !== memoryRevision || account !== user)
                    break;
                if (!store().chats.some(item => item.id === c.id))
                    continue;
                total += addAutoMemories(facts, c.id);
            }
            catch { /* keep going */ }
            if (onProgress)
                onProgress(i + 1, chats.length, total);
        }
        devLog(`Auto-memory backfill: learned ${total} fact(s) from ${chats.length} chat(s)`, 'ok');
        toast(total ? `Learned ${total} new thing${total === 1 ? '' : 's'}` : 'Nothing new to remember', 'ok', 3000);
    }
    finally {
        _backfillingMemory = false;
    }
    return total;
}
function forgetAllAutoMemories() {
    memoryRevision++;
    setAutoMem({ items: [] });
    toast('Learned memory cleared');
}
window.learnFromPastChats = learnFromPastChats;
window.forgetAllAutoMemories = forgetAllAutoMemories;
