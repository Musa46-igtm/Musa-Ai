/* ════════════════════════════════════════
   TONE & CHAOS
   ════════════════════════════════════════ */
/* Drives the tone dropdown and its chevron together — every option carrier
   animates its indicator the same way, so keep them in one place. */
function setToneDrop(open) {
    $('toneDrop').classList.toggle('on', !!open);
    $('toneBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
}
$('toneBtn').onclick = e => { e.stopPropagation(); setToneDrop(!$('toneDrop').classList.contains('on')); };
document.addEventListener('click', e => {
    if (!$('toneBtn').contains(e.target))
        setToneDrop(false);
});
$('toneDrop').addEventListener('click', e => {
    const opt = e.target.closest('.tone-opt');
    if (!opt)
        return;
    currentTone = opt.dataset.tone;
    setSetting('tone', currentTone); // push tone to cloud for cross-device sync
    document.querySelectorAll('.tone-opt').forEach(o => o.classList.remove('active'));
    opt.classList.add('active');
    $('toneIndicator').style.background = TONES[currentTone].color;
    setToneDrop(false);
    toast('Tone: ' + TONES[currentTone].label);
});
$('chaosToggleBtn').onclick = () => {
    chaosMode = !chaosMode;
    setSetting('chaos', chaosMode); // push chaos mode to cloud for cross-device sync
    $('chaosToggleBtn').classList.toggle('active', chaosMode);
    toast(chaosMode ? 'Chaos Mode ON' : 'Chaos Mode OFF');
};
/* Image generation mode — the next message describes an image to draw. */
function setImageMode(on) {
    imageMode = !!on;
    $('imageModeBtn').classList.toggle('active', imageMode);
    $('imageBanner').classList.toggle('on', imageMode);
    $('inp').placeholder = imageMode ? 'Describe an image to generate…' : 'Message Musa AI…';
    if (imageMode && chaosMode) {
        chaosMode = false;
        setSetting('chaos', false);
        $('chaosToggleBtn').classList.remove('active');
    }
    toast(imageMode ? 'Image Mode ON — describe what to create' : 'Image Mode OFF', imageMode ? 'ok' : undefined);
}
$('imageModeBtn').onclick = () => setImageMode(!imageMode);
/* Detect a plain-text request to CREATE an image, even when Image Mode was
   never toggled on. Deliberately conservative: questions, explanations, code
   requests and ambiguous phrasing fall through to the normal text model. */
function detectImageIntent(text) {
    if (!text)
        return false;
    const t = text.toLowerCase().trim();
    if (t.length > 240)
        return false;
    /* Explanations / how-tos / coding are not image requests. */
    if (/\b(how (do|to|can|would)|explain|tutorial|what is|what's|why (is|does)|prompt for|api for|library for|algorithm|write (me )?(a )?(code|script|function|program|poem|essay|story)|in (python|javascript|js|typescript|html|css|react|node|java|c\+\+|sql))\b/.test(t))
        return false;
    /* Requests for software / written content are not image requests. */
    if (/\b(game|app|website|web ?app|script|story|poem|essay|plan|list|summary|table|chart|graph|diagram|code|function|class|api|database|program|song|email|letter|report|book|novel|movie|film|chapter)\b/.test(t))
        return false;
    if (/\b(in|with) words\b/.test(t))
        return false;
    const genVerb = /\b(draw|paint|sketch|illustrate|render|generate|create|make|produce|design|imagine|visuali[sz]e)\b/;
    const imgNoun = /\b(image|images|picture|pictures|pic|pics|photo|photos|photograph|illustration|drawing|art|artwork|painting|poster|wallpaper|logo|icon|avatar|portrait|landscape|graphic|banner|sticker|thumbnail|concept art|mockup|render)\b/;
    /* "generate/draw a picture of ...", "make me a logo", etc. */
    if (genVerb.test(t) && imgNoun.test(t))
        return true;
    /* Noun-first requests: "a logo for a bakery", "an icon of a rocket". */
    if (/^(an?\s+)?(image|picture|pic|photo|illustration|drawing|painting|logo|poster|wallpaper|avatar|icon|portrait|sticker|banner)\b/.test(t) && t.split(/\s+/).length <= 14)
        return true;
    /* "show/give/send me an image of ..." */
    if (/\b(show|give|send|make)\s+me\s+(an?\s+)?(image|picture|pic|photo|illustration|drawing|logo|icon|poster|wallpaper|avatar)\b/.test(t))
        return true;
    /* Terse commands: "draw a cat", "paint a sunset", "logo for a coffee shop" */
    if (/^(draw|paint|sketch|illustrate|render|generate|create|design)\b/.test(t) && t.split(/\s+/).length <= 14) {
        if (imgNoun.test(t) || /\b(cat|dog|dragon|robot|city|sunset|landscape|character|scene|girl|boy|man|woman|animal|car|house|space|galaxy|mountain|beach|flower)\b/.test(t))
            return true;
    }
    return false;
}
/* ════════════════════════════════════════
   QUICK ACTIONS  (mode-aware + AI-suggested)
   ════════════════════════════════════════ */
$('quickActionsBtn').onclick = () => {
    const mode = currentMode;
    const modeTitle = modeLabel(mode);
    openModal('Quick Actions', `<div class="qa-intro">AI-crafted prompt ideas for <b>${modeTitle} Mode</b>. Tap generate, then pick one — it drops straight into the input.</div>
     <button class="qa-more" id="qaMoreBtn"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18 15l.7 1.9L20.6 18l-1.9.7L18 20.6l-.7-1.9L15.4 18l1.9-.7z"/></svg> Generate AI suggestions for ${modeTitle} mode</button>
     <div class="qa-ai-head" id="qaAiHead" style="display:none;">
       <span class="qa-spinner"></span> Generating for ${modeTitle} mode…
     </div>
     <div class="qa-suggest-list" id="qaSuggestList"></div>`);
    const moreBtn = $('qaMoreBtn');
    if (moreBtn)
        moreBtn.onclick = async () => {
            moreBtn.style.display = 'none';
            const head = $('qaAiHead');
            if (head)
                head.style.display = 'flex';
            try {
                const res = await aiChat([
                    { role: 'system', content: `You are a prompt-suggestion engine. The user is in ${modeTitle.toUpperCase()} MODE of an AI assistant. Suggest 4 short, practical prompt ideas that fit this mode. Return ONLY a JSON array of objects with keys "title" and "p" (p = the prompt text to prefill). No markdown, no preamble.` },
                    { role: 'user', content: 'Give me 4 fresh prompt ideas for this mode.' }
                ], { model: UTILITY_MODEL });
                let raw = '';
                if (typeof res === 'string')
                    raw = res;
                else if (res?.message?.content)
                    raw = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
                else if (res?.text)
                    raw = res.text;
                raw = raw.replace(/```json|```/g, '').trim();
                const m = raw.match(/\[[\s\S]*?\]/);
                if (m) {
                    const list = JSON.parse(m[0]);
                    if (Array.isArray(list) && list.length) {
                        const listEl = $('qaSuggestList');
                        list.forEach((item) => {
                            const row = document.createElement('button');
                            row.className = 'qa-suggest';
                            row.innerHTML = `<span class="qa-suggest-title">${esc(item.title || 'Prompt')}</span><span class="qa-suggest-use">Use<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg></span>`;
                            row.onclick = () => { closeModal(); setInput(item.p || ''); };
                            listEl.appendChild(row);
                        });
                    }
                }
            }
            catch (e) {
                devLog('Quick-action AI gen failed: ' + e.message, 'err');
            }
            if (head)
                head.style.display = 'none';
        };
};
function setInput(val) {
    const inp = $('inp');
    inp.value = val;
    inp.focus();
    inp.setSelectionRange(val.length, val.length);
    autoResize(inp);
    updateSendBtn();
}
/* ════════════════════════════════════════
   CONVERSATION BRANCHING
   ════════════════════════════════════════
   Data model per chat:
     branches: [{ id, name, forkIndex, msgs }]
   - forkIndex: index in the MAIN chatMsgs array after which this branch diverges
   - activeBranch: null = main thread, string = branch id
   - chatMsgs always holds the CURRENT thread (main or active branch)
   ════════════════════════════════════════ */
function resetBranches() {
    branches = [];
    activeBranch = null;
    branchCounter = 0;
    $('branchBar').classList.remove('on');
}
function renderBranchBar() {
    const bar = $('branchBar');
    if (branches.length === 0) {
        bar.classList.remove('on');
        return;
    }
    bar.classList.add('on');
    bar.innerHTML = '<span class="branch-label"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg> Branches:</span>';
    // Main thread pill
    const mainPill = document.createElement('div');
    mainPill.className = 'branch-pill' + (activeBranch === null ? ' active' : '');
    mainPill.title = 'Main thread';
    mainPill.innerHTML = `<span class="branch-pill-dot"></span> Main`;
    mainPill.onclick = () => switchToMain();
    bar.appendChild(mainPill);
    // Branch pills
    branches.forEach(br => {
        const pill = document.createElement('div');
        pill.className = 'branch-pill' + (activeBranch === br.id ? ' active' : '');
        pill.title = `Branch from message #${br.forkIndex + 1}`;
        pill.innerHTML = `<span class="branch-pill-dot"></span> ${esc(br.name)} <button class="branch-del" title="Delete branch">×</button>`;
        pill.querySelector('.branch-del').onclick = e => { e.stopPropagation(); deleteBranch(br.id); };
        pill.onclick = () => switchToBranch(br.id);
        bar.appendChild(pill);
    });
    // + New branch from current position button
    const addBtn = document.createElement('button');
    addBtn.className = 'branch-add';
    addBtn.title = 'New branch from last AI message';
    addBtn.textContent = '+';
    addBtn.onclick = () => forkFromLast();
    bar.appendChild(addBtn);
}
/* Create a branch from a specific message index in main thread */
function forkAtIndex(forkIndex) {
    saveCurrentThreadState();
    loadBranchesFromStore(); // refresh in-memory state from store
    const maxNum = branches.reduce((max, br) => {
        const n = parseInt((br.name || '').replace('Branch ', ''), 10);
        return isNaN(n) ? max : Math.max(max, n);
    }, 0);
    branchCounter = maxNum + 1;
    const br = {
        id: 'br_' + Date.now(),
        name: 'Branch ' + branchCounter,
        forkIndex,
        msgs: []
    };
    branches.push(br);
    activeBranch = br.id;
    chatMsgs = [...getMainMsgs().slice(0, forkIndex + 1)];
    rebuildChatForBranch(br);
    renderBranchBar();
    saveBranchesToStore();
    broadcastChange();
    toast(`Branch ${br.name} created`, 'ok', 3000, 'toast', { label: 'View', handler: () => switchToBranch(br.id) });
    broadcastToast(`Branch ${br.name} created`, 'ok');
    devLog('Forked at message index ' + forkIndex);
}
/* Fork from after the last AI message in the current view */
function forkFromLast() {
    if (busy) {
        toast('Wait for AI to finish first');
        return;
    }
    const mainMsgs = getMainMsgs();
    if (!mainMsgs.length) {
        toast('No messages to branch from yet');
        return;
    }
    forkAtIndex(mainMsgs.length - 1);
}
/* Fork from a specific message row — called from the Branch button in msg actions */
function forkAfterMessage(msgIndex) {
    if (busy) {
        toast('Wait for AI to finish first');
        return;
    }
    // msgIndex is the index in the EFFECTIVE message list (main or branch shared part)
    forkAtIndex(msgIndex);
}
/* Get the main thread messages (always stored in the chat's .msgs in store) */
function getMainMsgs() {
    if (!chatId)
        return [];
    const d = store();
    const chat = d.chats.find(c => c.id === chatId);
    return chat ? [...(chat.msgs || [])] : [];
}
/* Save branch data to store */
function saveBranchesToStore() {
    if (!chatId)
        return;
    const d = store();
    const i = d.chats.findIndex(c => c.id === chatId);
    if (i === -1)
        return;
    d.chats[i].branches = branches.map(br => ({ ...br }));
    d.chats[i].branchCounter = branchCounter;
    d.chats[i].updatedAt = Date.now(); // so branch changes sync across devices
    save(d);
}
/* Load branch data from store */
function loadBranchesFromStore() {
    if (!chatId) {
        resetBranches();
        return;
    }
    const d = store();
    const chat = d.chats.find(c => c.id === chatId);
    if (!chat) {
        resetBranches();
        return;
    }
    branches = chat.branches ? [...chat.branches] : [];
    branchCounter = chat.branchCounter || 0;
    /* Do NOT reset activeBranch here — it may have been pushed by another
       device via setSetting('activeBranch', ...) and applied in pullSettingsUsage.
       We only re-render the bar so the UI reflects whatever activeBranch is. */
    renderBranchBar();
}
/* Save the current working thread back to state before switching */
function saveCurrentThreadState() {
    if (!chatId)
        return;
    if (activeBranch === null) {
        // Save to main chat msgs
        const d = store();
        const i = d.chats.findIndex(c => c.id === chatId);
        if (i !== -1) {
            d.chats[i].msgs = [...chatMsgs];
            d.chats[i].updatedAt = Date.now();
            save(d);
        }
    }
    else {
        // Save to branch msgs
        const br = branches.find(b => b.id === activeBranch);
        if (br) {
            br.msgs = [...chatMsgs];
        }
        saveBranchesToStore();
    }
}
/* Switch to the main thread */
function switchToMain() {
    if (activeBranch === null)
        return;
    saveCurrentThreadState();
    activeBranch = null;
    setSetting('activeBranch', null); // sync to cloud
    chatMsgs = getMainMsgs();
    rebuildChatFromMsgs(chatMsgs, null);
    renderBranchBar();
    toast('Switched to main thread', '', 3000, 'toast', { label: 'Main', handler: switchToMain });
    broadcastToast('Switched to main thread');
    broadcastChange(); // instant same-browser sync
}
/* Switch to an existing branch */
function switchToBranch(brId) {
    if (activeBranch === brId)
        return;
    saveCurrentThreadState();
    loadBranchesFromStore(); // refresh from store so we don't use stale in-memory data
    const br = branches.find(b => b.id === brId);
    if (!br) {
        switchToMain();
        return;
    }
    activeBranch = brId;
    setSetting('activeBranch', activeBranch); // sync to cloud
    chatMsgs = [...br.msgs];
    rebuildChatForBranch(br);
    renderBranchBar();
    toast(`Switched to ${br.name}`, '', 3000, 'toast', { label: 'View', handler: () => { } });
    broadcastToast(`Switched to ${br.name}`);
    broadcastChange(); // instant same-browser sync
}
/* Delete a branch */
function deleteBranch(brId) {
    if (activeBranch === brId)
        switchToMain();
    branches = branches.filter(b => b.id !== brId);
    const maxNum = branches.reduce((max, br) => {
        const n = parseInt((br.name || '').replace('Branch ', ''), 10);
        return isNaN(n) ? max : Math.max(max, n);
    }, 0);
    branchCounter = maxNum;
    saveBranchesToStore();
    broadcastChange();
    renderBranchBar();
    toast('Branch deleted', 'ok');
    broadcastToast('Branch deleted', 'ok');
}
/* Rebuild the chat area to show shared prefix + branch-specific messages */
function rebuildChatForBranch(br) {
    const chat = $('chat');
    chat.innerHTML = '';
    const mainMsgs = getMainMsgs();
    const sharedMsgs = mainMsgs.slice(0, br.forkIndex + 1);
    // Render shared messages (dimmed to show they are the common root)
    sharedMsgs.forEach((m, i) => {
        renderMsg(m.text, m.role, false, m.img || null, m.tone || null, i, true, m.ts || null, m.model || null, m.image || null);
    });
    // Fork point marker
    const marker = document.createElement('div');
    marker.className = 'fork-marker';
    marker.innerHTML = `
    <div class="fork-marker-line"></div>
    <div class="fork-marker-badge">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>
      ${esc(br.name)} — branched here
    </div>
    <div class="fork-marker-line"></div>`;
    chat.appendChild(marker);
    // Render branch-specific messages
    chatMsgs = [...br.msgs];
    br.msgs.forEach((m, i) => {
        renderMsg(m.text, m.role, false, m.img || null, m.tone || null, i, false, m.ts || null, m.model || null, m.image || null);
    });
    scrollBot(false);
}
/* Rebuild chat area from a flat msg array (used when switching back to main) */
function rebuildChatFromMsgs(msgs, brId) {
    const chat = $('chat');
    chat.innerHTML = '';
    msgs.forEach((m, i) => {
        renderMsg(m.text, m.role, false, m.img || null, m.tone || null, i, false, m.ts || null, m.model || null, m.image || null);
    });
    scrollBot(false);
}
/* ════════════════════════════════════════
   GREETING & CHIPS
   ════════════════════════════════════════ */
function setGreeting() {
    const name = displayName();
    const greet = $('wGreet');
    const nameSpan = $('wName');
    if (name) {
        greet.innerHTML = 'Hi <span id="wName">' + esc(name) + '</span>, what’s new?';
        if (nameSpan)
            nameSpan.classList.add('greet-name');
        return;
    }
    const h = new Date().getHours();
    let g = 'Good night';
    if (h >= 5 && h < 12)
        g = 'Good morning';
    else if (h >= 12 && h < 17)
        g = 'Good afternoon';
    else if (h >= 17 && h < 21)
        g = 'Good evening';
    greet.innerHTML = g + '. How can I help?';
    if (nameSpan)
        nameSpan.classList.remove('greet-name');
}
/* Signed-in user’s first name, or nothing when not signed in. Mirrors the
   sidebar label so the greeting and sidebar agree. */
function displayName() {
    if (!user)
        return '';
    const id = user.username || user.email || '';
    if (!id)
        return '';
    return id.split('@')[0].split('.')[0];
}
/* Small home-screen marker for temporary mode. Kept in one place so every
   route back to the welcome screen stays in sync with the sidebar label. */
function syncWelcomeTempNote() {
    const note = $('welcomeTempNote');
    if (note)
        note.hidden = !tempChat;
}
/* ════════════════════════════════════════
   SCREEN TRANSITIONS
   ════════════════════════════════════════ */
const SCREENS = ['welcome', 'discoverScreen', 'libraryScreen'];
let activeLibraryTab = 'images';
function syncPrimaryNav(id) {
    const navIds = {
        welcome: 'navHome',
        discoverScreen: 'navDiscover',
        libraryScreen: 'navLibrary',
    };
    Object.entries(navIds).forEach(([screen, navId]) => {
        const item = $(navId);
        if (!item)
            return;
        const on = screen === id;
        item.classList.toggle('sb-nav-on', on);
        if (on)
            item.setAttribute('aria-current', 'page');
        else
            item.removeAttribute('aria-current');
    });
    document.querySelectorAll('.app-bottom-tab').forEach(item => {
        const on = item.dataset.screen === id;
        item.classList.toggle('on', on);
        if (on)
            item.setAttribute('aria-current', 'page');
        else
            item.removeAttribute('aria-current');
    });
}
function showWelcome() {
    const w = $('welcome'), c = $('chatWrap');
    SCREENS.forEach(s => { if (s !== 'welcome' && $(s))
        $(s).classList.add('gone'); });
    if (w)
        w.classList.remove('out', 'gone');
    if (c)
        c.classList.remove('in');
    setTimeout(() => { if ($('chatWrap'))
        $('chatWrap').classList.add('gone'); }, 470);
    document.body.classList.remove('on-surface');
    syncPrimaryNav('welcome');
    resetBranches();
    const pb = $('pinnedBar');
    if (pb) {
        pb.classList.remove('on');
        pb.innerHTML = '';
    }
    setGreeting();
    syncWelcomeTempNote();
    renderHistory();
    /* Hide the main composer — otherwise it stays live and clickable behind
       the welcome overlay (which is pointer-events:none). */
    document.body.classList.add('on-welcome');
    /* Initialize new welcome screen elements */
    initWelcomeComposer();
}
/* ═══════════════════════════════════════════════════════════════════
   SCREEN NAVIGATION — Home / Discover / Library (reference ui-2, ui-4, ui-5)
   ═══════════════════════════════════════════════════════════════════ */
function showScreen(id) {
    if (id === 'welcome') {
        if (busy) {
            toast('Wait for the current response to finish.', 'err');
            return;
        }
        if (chatId) {
            _modeLocked = false;
            chatId = null;
            chatMsgs = [];
            if ($('chat'))
                $('chat').innerHTML = '';
        }
        showWelcome();
        return;
    }
    if (!SCREENS.includes(id))
        return;
    SCREENS.forEach(s => {
        const el = $(s);
        if (el)
            el.classList.add('gone');
    });
    const target = $(id);
    if (target)
        target.classList.remove('gone');
    document.body.classList.remove('on-welcome');
    document.body.classList.add('on-surface');
    syncPrimaryNav(id);
    if (id === 'libraryScreen')
        renderLibrary();
}
const LIBRARY_ACTIONS = {
    images: {
        title: 'Create and customize images in any style',
        copy: 'Your generated images will be saved here.',
        label: 'Generate image',
        prompt: 'Generate an image of a serene landscape with mountains and a lake at sunrise.',
    },
    pages: {
        title: 'Make something worth keeping',
        copy: 'Ask Musa AI to write a guide, plan, or document.',
        label: 'Create a page',
        prompt: 'Write a clear, useful one-page guide about a topic I choose. Ask me what topic first.',
    },
    research: {
        title: 'Turn a question into a research brief',
        copy: 'Compare evidence, explain uncertainty, and organize what you learn.',
        label: 'Start research',
        prompt: 'Help me create a thorough research brief. Ask me which topic I want to explore first, then compare evidence and clearly flag uncertainty.',
    },
    podcasts: {
        title: 'Bring an idea to life as a podcast',
        copy: 'Draft a conversation-style script you can record and share.',
        label: 'Create a podcast script',
        prompt: 'Help me write an engaging podcast script. Ask me for the topic, audience, and preferred length first.',
    },
};
function makeLibraryEmpty(title, copy) {
    const empty = document.createElement('div');
    empty.className = 'lib-empty';
    const icon = document.createElement('span');
    icon.className = 'lib-empty-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = activeLibraryTab === 'research'
        ? '<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>'
        : activeLibraryTab === 'podcasts'
            ? '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
    const heading = document.createElement('strong');
    heading.textContent = title;
    const description = document.createElement('span');
    description.textContent = copy;
    empty.append(icon, heading, description);
    return empty;
}
function libraryChats(tab) {
    const chats = store().chats.filter(c => c && typeof c.id === 'string' && Array.isArray(c.msgs));
    const isPodcast = c => {
        const title = String(c.title || '');
        const opening = c.msgs.slice(0, 3).map(m => String(m && m.text || '')).join(' ');
        return /\bpodcast\b/i.test(title + ' ' + opening);
    };
    if (tab === 'research')
        return chats.filter(c => c.mode === 'root');
    if (tab === 'podcasts')
        return chats.filter(isPodcast);
    return chats.filter(c => c.mode !== 'root' && !isPodcast(c));
}
function openLibraryChat(id) {
    if (busy) {
        toast('Please wait for the current response to finish.', 'err');
        return;
    }
    const search = $('sbSearchInput');
    if (search)
        search.value = '';
    activeFolder = null;
    renderHistory();
    const list = $('histList');
    const rows = list ? list.querySelectorAll('.sb-item') : null;
    const row = rows ? Array.from(rows).find(item => item.dataset.id === id) : null;
    if (row)
        row.click();
    else
        toast('This conversation is no longer available.', 'err');
}
function renderLibrary(tab = activeLibraryTab) {
    const key = Object.prototype.hasOwnProperty.call(LIBRARY_ACTIONS, tab) ? tab : 'images';
    activeLibraryTab = key;
    const grid = $('libGrid');
    const title = $('libCtaTitle');
    const copy = $('libCtaCopy');
    const action = $('libActionLabel');
    const cta = LIBRARY_ACTIONS[key];
    if (!grid || !title || !copy || !action)
        return;
    document.querySelectorAll('[data-library-tab]').forEach(button => {
        const on = button.dataset.libraryTab === key;
        button.classList.toggle('on', on);
        button.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    grid.setAttribute('aria-labelledby', 'libTab' + key[0].toUpperCase() + key.slice(1));
    title.textContent = cta.title;
    copy.textContent = cta.copy;
    action.textContent = cta.label;
    grid.replaceChildren();
    if (key === 'images') {
        const images = getGallery();
        const saved = Array.isArray(images)
            ? images.filter(item => item && typeof item.url === 'string' && /^(https?:|data:image\/)/i.test(item.url))
            : [];
        if (!saved.length) {
            for (let i = 0; i < 4; i++) {
                const tile = document.createElement('div');
                tile.className = 'lib-skeleton';
                tile.setAttribute('aria-hidden', 'true');
                grid.appendChild(tile);
            }
            return;
        }
        saved.forEach(image => {
            const label = String(image.label || image.prompt || 'Generated image');
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'lib-image';
            card.title = label;
            const preview = document.createElement('img');
            preview.src = image.url;
            preview.alt = label;
            preview.loading = 'lazy';
            preview.decoding = 'async';
            const caption = document.createElement('span');
            caption.textContent = label;
            const unavailable = document.createElement('span');
            unavailable.className = 'lib-image-fallback';
            unavailable.textContent = 'Image unavailable';
            card.append(preview, caption, unavailable);
            preview.addEventListener('error', () => card.classList.add('failed'), { once: true });
            card.onclick = () => openImageViewer(preview.currentSrc || preview.src, label, image.url, image);
            grid.appendChild(card);
        });
        return;
    }
    if (key === 'podcasts') {
        const saved = libraryChats(key);
        if (!saved.length) {
            grid.appendChild(makeLibraryEmpty('Your podcast scripts will live here', 'Start a chat to draft a script, then find it here by its podcast title.'));
            return;
        }
    }
    const chats = libraryChats(key).sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
    if (!chats.length) {
        const emptyText = key === 'research'
            ? ['No research chats yet', 'Start a Deep Research conversation and it will appear here.']
            : ['Your pages and conversations will appear here', 'Create a guide, plan, or document and find the conversation here.'];
        grid.appendChild(makeLibraryEmpty(emptyText[0], emptyText[1]));
        return;
    }
    chats.forEach(chat => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'lib-chat';
        const heading = document.createElement('strong');
        heading.textContent = String(chat.title || 'Untitled conversation');
        const excerpt = document.createElement('span');
        const firstUserMessage = chat.msgs.find(message => message && message.role === 'user' && message.text);
        excerpt.textContent = firstUserMessage ? String(firstUserMessage.text).slice(0, 140) : 'Open this saved conversation';
        const meta = document.createElement('span');
        meta.className = 'lib-chat-meta';
        meta.textContent = relativeTime(chat.ts);
        card.append(heading, excerpt, meta);
        card.onclick = () => openLibraryChat(chat.id);
        grid.appendChild(card);
    });
}
function startLibraryPrompt() {
    if (busy) {
        toast('Wait for the current response to finish.', 'err');
        return;
    }
    const prompt = LIBRARY_ACTIONS[activeLibraryTab].prompt;
    if (activeLibraryTab === 'research' && currentMode !== 'root')
        setMode('root');
    showScreen('welcome');
    const input = $('welcomeInput');
    if (!input)
        return;
    input.value = prompt;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
}
function wireScreenNav() {
    const nav = (id, btn) => { if (btn)
        btn.onclick = e => { e.preventDefault(); showScreen(id); closeSb(); }; };
    nav('welcome', $('navHome'));
    nav('discoverScreen', $('navDiscover'));
    nav('libraryScreen', $('navLibrary'));
    document.querySelectorAll('.app-bottom-tab').forEach(button => {
        button.onclick = () => showScreen(button.dataset.screen);
    });
    const newChat = $('bottomNewChat');
    if (newChat)
        newChat.onclick = () => $('newChatBtn').click();
    ['discMenuBtn', 'libMenuBtn'].forEach(id => {
        const button = $(id);
        if (button)
            button.onclick = openSb;
    });
    const discoverCards = document.querySelectorAll('.disc-card[data-prompt]');
    discoverCards.forEach(card => {
        const choose = () => {
            if (busy) {
                toast('Wait for the current response to finish.', 'err');
                return;
            }
            const input = $('welcomeInput');
            if (!input)
                return;
            showScreen('welcome');
            input.value = card.dataset.prompt || '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
        };
        card.onclick = choose;
        card.onkeydown = e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                choose();
            }
        };
    });
    document.querySelectorAll('[data-library-tab]').forEach(button => {
        button.onclick = () => renderLibrary(button.dataset.libraryTab);
    });
    const libPlus = $('libPlus');
    if (libPlus)
        libPlus.onclick = startLibraryPrompt;
    const libAction = $('libGenImage');
    if (libAction)
        libAction.onclick = startLibraryPrompt;
    syncPrimaryNav('welcome');
    renderLibrary('images');
}
/* ══════════════════════════════════════════════════
   WELCOME SCREEN COMPOSER — ChatGPT-style centered input
   ══════════════════════════════════════════════════ */
function initWelcomeComposer() {
    const input = $('welcomeInput');
    const sendBtn = $('welcomeSendBtn');
    const attachBtn = $('welcomeAttachBtn');
    const micBtn = $('welcomeMicBtn');
    const suggestions = $('welcomeSuggestions');
    if (!input || !sendBtn)
        return;
    /* Auto-resize + enable/disable send button */
    input.oninput = () => {
        autoResize(input);
        sendBtn.disabled = !(input.value.trim().length > 0 || attachments.length > 0);
    };
    /* Enter to send (Shift+Enter for newline) */
    input.onkeydown = e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!busy && !sendBtn.disabled)
                doSend();
        }
    };
    /* Send button click */
    sendBtn.onclick = () => {
        if (!busy && !sendBtn.disabled)
            doSend();
    };
    /* Attach button — reuse file input */
    if (attachBtn) {
        attachBtn.onclick = () => $('fileInput').click();
    }
    /* Mic button — adapt voice input for welcome composer */
    if (micBtn) {
        micBtn.onclick = () => startWelcomeVoiceInput();
    }
    /* Render suggestion chips */
    renderWelcomeSuggestions();
    /* Focus the input */
    setTimeout(() => input.focus(), 100);
}
function renderWelcomeSuggestions() {
    const container = $('welcomeSuggestions');
    if (!container)
        return;
    const chips = CHIP_DATA[currentMode] || CHIP_DATA.norm;
    container.innerHTML = '';
    chips.forEach((chip, i) => {
        const el = document.createElement('button');
        el.className = 'suggestion-chip';
        el.style.animation = 'msgIn 0.3s var(--ease) both';
        el.style.animationDelay = (i * 60) + 'ms';
        el.setAttribute('role', 'listitem');
        el.innerHTML = `${chip.icon}<span>${esc(chip.title)}</span>`;
        el.onclick = () => {
            if (busy)
                return;
            const input = $('welcomeInput');
            if (input) {
                input.value = chip.p;
                autoResize(input);
                const sendBtn = $('welcomeSendBtn');
                if (sendBtn)
                    sendBtn.disabled = false;
                input.focus();
            }
        };
        container.appendChild(el);
    });
}
/* Voice input for welcome screen — mirrors main mic logic but targets welcomeInput */
let _welcomeVoiceBase = '';
let _welcomeRecogListening = false;
let _welcomeRecog = null;
function startWelcomeVoiceInput() {
    const input = $('welcomeInput');
    const micBtn = $('welcomeMicBtn');
    if (!input || !micBtn)
        return;
    if (!SpeechRecognition) {
        startWelcomePuterRecording();
        return;
    }
    if (_welcomeRecogListening) {
        try {
            _welcomeRecog.stop();
        }
        catch { }
        stopWelcomeVoiceInput(false);
        return;
    }
    if (!_welcomeRecog)
        _welcomeRecog = initRecognition('welcome');
    if (!_welcomeRecog) {
        startWelcomePuterRecording();
        return;
    }
    _welcomeRecogListening = true;
    _welcomeVoiceBase = input.value.trim();
    micBtn.classList.add('listening');
    autoResize(input);
    const sendBtn = $('welcomeSendBtn');
    if (sendBtn)
        sendBtn.disabled = !(_welcomeVoiceBase.length > 0 || attachments.length > 0);
    try {
        _welcomeRecog.start();
    }
    catch { /* already started */ }
    toast('Listening… tap mic again to stop', 'ok');
}
function stopWelcomeVoiceInput(errored) {
    _welcomeRecogListening = false;
    const micBtn = $('welcomeMicBtn');
    const input = $('welcomeInput');
    if (micBtn)
        micBtn.classList.remove('listening');
    if (input) {
        autoResize(input);
    }
    const sendBtn = $('welcomeSendBtn');
    if (sendBtn)
        sendBtn.disabled = !(input.value.trim().length > 0 || attachments.length > 0);
    if (errored)
        toast('Voice input stopped', 'err');
}
/* Record → Puter speech2txt for welcome screen */
let _welcomeMediaRec = null;
let _welcomeMediaStream = null;
let _welcomeMediaChunks = [];
let _welcomeTranscribing = false;
async function startWelcomePuterRecording() {
    const input = $('welcomeInput');
    const micBtn = $('welcomeMicBtn');
    if (!input || !micBtn)
        return;
    if (_welcomeTranscribing)
        return;
    if (_welcomeMediaRec && _welcomeMediaRec.state === 'recording') {
        try {
            _welcomeMediaRec.stop();
        }
        catch { }
        return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        toast('Voice input is not supported in this browser', 'err');
        return;
    }
    if (!window.puter || !puter.ai || typeof puter.ai.speech2txt !== 'function') {
        toast('Voice input is not supported in this browser', 'err');
        return;
    }
    try {
        _welcomeMediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    catch {
        toast('Microphone permission denied', 'err');
        return;
    }
    _welcomeVoiceBase = input.value.trim();
    _welcomeMediaChunks = [];
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find(t => { try {
        return MediaRecorder.isTypeSupported(t);
    }
    catch {
        return false;
    } }) || '';
    try {
        _welcomeMediaRec = new MediaRecorder(_welcomeMediaStream, mime ? { mimeType: mime } : undefined);
    }
    catch {
        try {
            _welcomeMediaStream.getTracks().forEach(t => t.stop());
        }
        catch { }
        toast('Could not start recording', 'err');
        return;
    }
    _welcomeMediaRec.ondataavailable = e => { if (e.data && e.data.size)
        _welcomeMediaChunks.push(e.data); };
    _welcomeMediaRec.onstop = async () => {
        try {
            _welcomeMediaStream.getTracks().forEach(t => t.stop());
        }
        catch { }
        const micBtn = $('welcomeMicBtn');
        if (micBtn)
            micBtn.classList.remove('listening');
        const blob = new Blob(_welcomeMediaChunks, { type: _welcomeMediaRec.mimeType || 'audio/webm' });
        if (!blob.size) {
            toast('No audio captured', 'err');
            return;
        }
        _welcomeTranscribing = true;
        const micBtn2 = $('welcomeMicBtn');
        if (micBtn2)
            micBtn2.classList.add('transcribing');
        try {
            const res = await puter.ai.speech2txt(blob, { provider: 'openai', response_format: 'text' });
            const text = typeof res === 'string' ? res : ((res && res.text) || '');
            if (text.trim()) {
                const input = $('welcomeInput');
                if (input) {
                    input.value = _welcomeVoiceBase + (_welcomeVoiceBase ? ' ' : '') + text.trim();
                    autoResize(input);
                    const sendBtn = $('welcomeSendBtn');
                    if (sendBtn)
                        sendBtn.disabled = false;
                    input.focus();
                }
            }
            else {
                toast('No speech detected — try again', 'err');
            }
        }
        catch (e) {
            devLog('Transcription failed: ' + (e && e.message || e), 'err');
            toast('Could not transcribe that — please try again', 'err');
        }
        finally {
            _welcomeTranscribing = false;
            const micBtn3 = $('welcomeMicBtn');
            if (micBtn3)
                micBtn3.classList.remove('transcribing');
        }
    };
    _welcomeMediaRec.start();
    const micBtn4 = $('welcomeMicBtn');
    if (micBtn4)
        micBtn4.classList.add('listening');
    toast('Recording… tap mic again to transcribe', 'ok');
}
/* Soft cross-fade around a full message-list swap (opening a saved chat),
   so the switch glides instead of flashing. */
function beginChatSwitch() { const b = $('chat'); if (b)
    b.classList.add('switching'); }
function showChat(anim = true) {
    const w = $('welcome'), c = $('chatWrap');
    SCREENS.forEach(s => { if ($(s))
        $(s).classList.add('gone'); });
    document.body.classList.remove('on-welcome');
    document.body.classList.remove('on-surface');
    syncPrimaryNav('welcome');
    if (w) {
        if (anim && !w.classList.contains('gone')) {
            w.classList.add('out');
            setTimeout(() => w.classList.add('gone'), 470);
        }
        else {
            w.classList.add('gone');
        }
    }
    if (c)
        c.classList.remove('gone');
    requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('in')));
}
/* ════════════════════════════════════════
   NEW CHAT
   ════════════════════════════════════════ */
$('newChatBtn').onclick = () => {
    if (busy) {
        toast('Wait for generation to finish.');
        return;
    }
    _modeLocked = false;
    chatId = null;
    chatMsgs = [];
    $('chat').innerHTML = '';
    showWelcome();
    closeSb();
};
/* ════════════════════════════════════════
   HISTORY RENDER
   ════════════════════════════════════════ */
/* ════════════════════════════════════════
   CHAT FOLDERS
   ════════════════════════════════════════ */
function getFolders() { const d = store(); if (!Array.isArray(d.folders))
    d.folders = []; return d.folders; }
function folderName(id) { return (getFolders().find(f => f.id === id) || {}).name || ''; }
function renderFolderBar() {
    const bar = $('folderBar');
    if (!bar)
        return;
    const folders = getFolders();
    bar.innerHTML = '';
    const add = (label, id, del) => {
        const chip = document.createElement('button');
        chip.className = 'sb-folder-chip' + (activeFolder === id ? ' active' : '');
        chip.innerHTML = `<span>${esc(label)}</span>` + (del ? '<svg class="fsd" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' : '');
        chip.onclick = e => { if (e.target.closest('.fsd'))
            return; setActiveFolder(id); };
        if (del)
            chip.querySelector('.fsd').onclick = e => { e.stopPropagation(); deleteFolder(id); };
        bar.appendChild(chip);
    };
    add('All', null, false);
    folders.forEach(f => add(f.name, f.id, true));
    const nb = document.createElement('button');
    nb.className = 'sb-folder-new';
    nb.title = 'New folder';
    nb.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    nb.onclick = () => createFolderPrompt();
    bar.appendChild(nb);
}
function setActiveFolder(id) {
    activeFolder = id;
    const lbl = $('histSectionLabel');
    if (lbl)
        lbl.textContent = id === null ? 'Recents' : ('Folder · ' + folderName(id));
    renderHistory($('sbSearchInput') ? $('sbSearchInput').value.trim().toLowerCase() : '');
}
function createFolder(name) {
    name = (name || '').trim();
    if (!name)
        return null;
    const d = store();
    if (!Array.isArray(d.folders))
        d.folders = [];
    const exists = d.folders.find(f => f.name.toLowerCase() === name.toLowerCase());
    if (exists)
        return exists.id;
    const f = { id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name };
    d.folders.push(f);
    save(d);
    return f.id;
}
function createFolderPrompt() {
    openModal('New folder', `<div class="fld-form"><input type="text" id="fldNameInput" placeholder="Folder name" maxlength="40"></div>`);
    const inp = $('fldNameInput');
    setTimeout(() => inp && inp.focus(), 30);
    inp.onkeydown = e => {
        if (e.key === 'Enter') {
            const id = createFolder(inp.value);
            if (id) {
                closeModal();
                setActiveFolder(id);
            }
        }
    };
}
function deleteFolder(id) {
    const f = getFolders().find(x => x.id === id);
    if (!f)
        return;
    if (!confirm(`Delete folder "${f.name}"? Chats inside are kept.`))
        return;
    const d = store();
    d.folders = d.folders.filter(x => x.id !== id);
    d.deletedFolders = d.deletedFolders || [];
    if (!d.deletedFolders.includes(id))
        d.deletedFolders.push(id);
    d.chats.forEach(c => { if (c.folder === id)
        delete c.folder; });
    save(d);
    if (activeFolder === id)
        activeFolder = null;
    renderHistory();
    toast('Folder deleted', 'ok');
}
function moveChatToFolder(chatId, folderId) {
    const d = store();
    const c = d.chats.find(x => x.id === chatId);
    if (!c)
        return;
    if (folderId)
        c.folder = folderId;
    else
        delete c.folder;
    c.updatedAt = Date.now();
    save(d);
    renderHistory();
    toast(folderId ? 'Moved to ' + folderName(folderId) : 'Removed from folder', 'ok');
}
function openFolderPicker(chatId) {
    const c = store().chats.find(x => x.id === chatId);
    if (!c)
        return;
    const folders = getFolders();
    const rows = folders.map(f => `
    <div class="fld-item${c.folder === f.id ? ' active' : ''}" data-fid="${f.id}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      <span>${esc(f.name)}</span>
    </div>`).join('');
    openModal('Move to folder', `
    <div class="fld-list">
      ${rows || '<div class="sb-empty" style="padding:8px 0">No folders yet — create one below.</div>'}
      <div class="fld-item" data-fid=""><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg><span>No folder</span></div>
    </div>
    <div class="fld-form" style="margin-top:10px"><input type="text" id="fldNameInput" placeholder="New folder name…" maxlength="40"></div>`);
    $('modalBody').querySelectorAll('.fld-item').forEach(el => {
        el.onclick = () => { closeModal(); moveChatToFolder(chatId, el.dataset.fid || null); };
    });
    const inp = $('fldNameInput');
    setTimeout(() => inp && inp.focus(), 30);
    inp.onkeydown = e => {
        if (e.key === 'Enter') {
            const id = createFolder(inp.value);
            if (id) {
                closeModal();
                moveChatToFolder(chatId, id);
            }
        }
    };
}
