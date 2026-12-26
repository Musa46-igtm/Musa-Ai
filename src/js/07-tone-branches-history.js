/* ════════════════════════════════════════
   TONE & CHAOS
   ════════════════════════════════════════ */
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
    if (/\bmusa[\s-]*render\b/.test(t))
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
function compareBranch(branchId) {
    const branch = branches.find(item => item.id === branchId);
    if (!branch)
        return;
    const main = activeBranch === null ? chatMsgs : getMainMsgs();
    const fork = Math.max(0, Math.min(main.length, Number(branch.forkIndex) + 1));
    const alternate = activeBranch === branch.id ? chatMsgs : branch.msgs;
    openModal('Compare branches', `<div class="branch-review">
    <div class="branch-options" role="group" aria-label="Choose branch"></div>
    <p class="branch-context"></p>
    <div class="branch-columns"></div>
  </div>`);
    const root = document.querySelector('#modalBody .branch-review');
    root.querySelector('.branch-context').textContent = 'After message ' + fork + ' · ' +
        String(main[fork - 1]?.text || 'Attachment').slice(0, 128);
    const options = root.querySelector('.branch-options');
    for (const item of branches) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'utility-pill';
        chip.textContent = item.name;
        chip.setAttribute('aria-pressed', String(item.id === branch.id));
        chip.onclick = () => {
            if (item.id === branch.id)
                return;
            compareBranch(item.id);
            document.querySelector('.branch-options [aria-pressed=true]')?.focus();
        };
        options.append(chip);
    }
    for (const side of [
        { name: 'Main', messages: main.slice(fork), id: null },
        { name: branch.name, messages: alternate, id: branch.id }
    ]) {
        const column = document.createElement('section');
        const heading = document.createElement('button');
        heading.type = 'button';
        heading.className = 'branch-heading';
        heading.textContent = side.name + (side.id === activeBranch ? ' · Current' : ' ↗');
        heading.title = 'Open ' + side.name;
        heading.onclick = () => {
            if (busy) {
                toast('Wait for the current response to finish.');
                return;
            }
            closeModal();
            if (side.id === activeBranch)
                return;
            if (side.id === null)
                switchToMain();
            else
                switchToBranch(side.id);
        };
        column.append(heading);
        const thread = document.createElement('div');
        thread.tabIndex = 0;
        thread.setAttribute('role', 'region');
        thread.setAttribute('aria-label', side.name);
        for (const message of side.messages) {
            const author = document.createElement('strong');
            author.textContent = message.role === 'user' ? 'You' : 'Musa AI';
            const content = document.createElement('p');
            content.textContent = message.image?.label || message.image?.prompt || message.text || 'Attachment';
            thread.append(author, content);
        }
        if (!thread.children.length)
            thread.textContent = 'No messages after this point.';
        column.append(thread);
        root.querySelector('.branch-columns').append(column);
    }
}
function renderBranchBar() {
    const bar = $('branchBar');
    if (branches.length === 0) {
        bar.classList.remove('on');
        return;
    }
    bar.classList.add('on');
    bar.innerHTML = '<span class="branch-label"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg> Branches:</span>';
    const compare = document.createElement('button');
    compare.type = 'button';
    compare.className = 'branch-pill';
    compare.textContent = 'Compare';
    compare.onclick = () => compareBranch(activeBranch ?? branches[0].id);
    bar.append(compare);
    // Main thread pill
    const mainPill = document.createElement('button');
    mainPill.type = 'button';
    mainPill.className = 'branch-pill' + (activeBranch === null ? ' active' : '');
    mainPill.title = 'Main thread';
    mainPill.setAttribute('aria-pressed', String(activeBranch === null));
    mainPill.innerHTML = `<span class="branch-pill-dot"></span> Main`;
    mainPill.onclick = () => switchToMain();
    bar.appendChild(mainPill);
    // Branch pills
    branches.forEach(br => {
        const pill = document.createElement('div');
        pill.className = 'branch-pill' + (activeBranch === br.id ? ' active' : '');
        pill.title = `Branch from message #${br.forkIndex + 1}`;
        pill.innerHTML = `<button type="button" class="branch-select" aria-pressed="${activeBranch === br.id}"><span class="branch-pill-dot"></span>${esc(br.name)}</button><button type="button" class="branch-del" title="Delete branch" aria-label="Delete ${esc(br.name)}">×</button>`;
        pill.querySelector('.branch-del').onclick = e => { e.stopPropagation(); deleteBranch(br.id); };
        pill.querySelector('.branch-select').onclick = () => switchToBranch(br.id);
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
    undoPendingSend();
    parkComposerAttachments();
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
    restoreDraftText($('inp'));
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
    /* The selected branch belongs to the currently open conversation. */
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
    if (busy || activeBranch === null)
        return;
    undoPendingSend();
    parkComposerAttachments();
    saveCurrentThreadState();
    activeBranch = null;
    chatMsgs = getMainMsgs();
    rebuildChatFromMsgs(chatMsgs, null);
    restoreDraftText($('inp'));
    renderBranchBar();
    toast('Switched to main thread', '', 3000, 'toast', { label: 'Main', handler: switchToMain });
    broadcastToast('Switched to main thread');
    broadcastChange(); // instant same-browser sync
}
/* Switch to an existing branch */
function switchToBranch(brId) {
    if (busy || activeBranch === brId)
        return;
    saveCurrentThreadState();
    loadBranchesFromStore(); // refresh from store so we don't use stale in-memory data
    const br = branches.find(b => b.id === brId);
    if (!br) {
        switchToMain();
        return;
    }
    undoPendingSend();
    parkComposerAttachments();
    activeBranch = brId;
    chatMsgs = [...br.msgs];
    rebuildChatForBranch(br);
    restoreDraftText($('inp'));
    renderBranchBar();
    toast(`Switched to ${br.name}`, '', 3000, 'toast', { label: 'View', handler: () => { } });
    broadcastToast(`Switched to ${br.name}`);
    broadcastChange(); // instant same-browser sync
}
/* Delete a branch */
function deleteBranch(brId) {
    if (busy)
        return;
    if (activeBranch === brId)
        switchToMain();
    removeChatDrafts([chatId], brId);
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
function renderSavedMessages(msgs, shared = false) {
    msgs.forEach((m, i) => {
        renderMsg(m.text, m.role, false, m.img || null, m.tone || null, i, shared, m.ts || null, m.model || null, m.image || null, m.sources, m.searchQueries, true, !!m.pinned);
    });
}
/* Rebuild the chat area to show shared prefix + branch-specific messages */
function rebuildChatForBranch(br) {
    const chat = $('chat');
    chat.innerHTML = '';
    const mainMsgs = getMainMsgs();
    const sharedMsgs = mainMsgs.slice(0, br.forkIndex + 1);
    // Render shared messages (dimmed to show they are the common root)
    renderSavedMessages(sharedMsgs, true);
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
    renderSavedMessages(br.msgs);
    updatePinnedBar();
    scrollBot(false);
}
/* Rebuild chat area from a flat msg array (used when switching back to main) */
function rebuildChatFromMsgs(msgs, brId) {
    const chat = $('chat');
    chat.innerHTML = '';
    renderSavedMessages(msgs);
    updatePinnedBar();
    scrollBot(false);
}
/* ════════════════════════════════════════
   GREETING & CHIPS
   ════════════════════════════════════════ */
function welcomeTimeContext(date = new Date()) {
    const hour = date.getHours();
    const period = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    const phrase = period === 'night' ? 'tonight' : 'this ' + period;
    const greeting = period === 'night' ? 'Good evening' : period === 'morning' ? 'Good morning' : period === 'afternoon' ? 'Good afternoon' : 'Good evening';
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const periodIndex = { morning: 0, afternoon: 1, evening: 2, night: 3 }[period];
    const key = [date.getFullYear(), date.getMonth() + 1, date.getDate(), period].join('-');
    // Calendar days keep the deck stable across reloads in the same time slot.
    const dayNumber = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
    return { period, phrase, greeting, weekend, key, rotation: dayNumber + periodIndex * 3 };
}
function welcomeIcon(paths) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
}
const WELCOME_PROMPT_ICONS = {
    write: welcomeIcon('<path d="M13 5H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M7 15h3m-3 3h8"/><path d="m12 13 1-4 6-6 2 2-6 6Z"/>'),
    build: welcomeIcon('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18m-11 3-2 2 2 2m4-4 2 2-2 2M7 6.5h.01m3 0h.01"/>'),
    learn: welcomeIcon('<circle cx="15.5" cy="14.5" r="3.5"/><path d="m18 17 3 3M4 5h16M4 10h6m-6 5h4m-4 5h6"/>'),
    image: welcomeIcon('<path d="M13 20H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6M3 16l5-5 5 5m-1-1 3-3 2 2"/><circle cx="16.5" cy="8.5" r="1"/><path d="M18 15v6m-3-3h6"/>')
};
const WELCOME_TIME_PROMPTS = {
    morning: [
        { icon: WELCOME_PROMPT_ICONS.build, title: 'Plan my day with me', sub: 'Turn priorities into a realistic plan', p: 'Help me plan today. Ask for my top priorities, available time, and any fixed commitments, then make a flexible schedule.' },
        { icon: WELCOME_PROMPT_ICONS.learn, title: 'Explain a topic simply', sub: 'Clear steps and one useful example', p: 'Explain a topic I choose in plain language. Ask what I want to understand, then use one everyday example and check what still feels unclear.' },
        { icon: WELCOME_PROMPT_ICONS.image, title: 'Create an image', sub: 'Bring a visual idea to life', p: 'Create an image of a bright, calm workspace at sunrise, with warm natural light and a few thoughtful details.' },
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Draft a message', sub: 'Make it sound clear and natural', p: 'Help me write a clear message for something I need to handle today. Ask who it is for and what outcome I want before drafting.' },
        { icon: WELCOME_PROMPT_ICONS.build, title: 'Find a better way to work', sub: 'Improve one task or routine', p: 'Help me make one task I have today easier. Ask how I do it now, then suggest the smallest useful improvement.' }
    ],
    afternoon: [
        { icon: WELCOME_PROMPT_ICONS.build, title: 'Help me focus for an hour', sub: 'Choose one next step and get moving', p: 'Help me make progress on one thing this afternoon. Ask what matters most, break it into a first 25-minute step, and keep the plan realistic.' },
        { icon: WELCOME_PROMPT_ICONS.learn, title: 'Explain it without jargon', sub: 'Make a tricky idea easier to grasp', p: 'Explain a topic I choose without jargon. Start with the core idea, give one practical example, and tell me what people often misunderstand.' },
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Brainstorm a fresh angle', sub: 'Get unstuck on an idea', p: 'Help me find a fresh angle on a project. Ask what I am trying to achieve, then offer a few distinct approaches and their trade-offs.' },
        { icon: WELCOME_PROMPT_ICONS.learn, title: 'Summarize what matters', sub: 'Pull out key points and next steps', p: 'Help me summarize some information I will share. Pull out the main points, what is uncertain, and the next useful action.' },
        { icon: WELCOME_PROMPT_ICONS.image, title: 'Make a quick visual', sub: 'Turn an idea into an image', p: 'Create a clean, modern visual that explains a simple idea with one strong focal point and a restrained color palette.' }
    ],
    evening: [
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Reflect on today', sub: 'Capture a win and one lesson', p: 'Help me reflect on today without overthinking it. Ask about one thing that went well and one thing I would change, then summarize what I learned.' },
        { icon: WELCOME_PROMPT_ICONS.build, title: 'Get tomorrow ready', sub: 'Choose a calm first step', p: 'Help me prepare for tomorrow. Ask what is already on my calendar and what matters most, then suggest a short, achievable plan.' },
        { icon: WELCOME_PROMPT_ICONS.learn, title: 'Recap a recent game', sub: 'Scores, key moments, and context', p: 'Find a recent major game in the sport or league I name and give me a concise recap with the score, key moments, and why it mattered.' },
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Write a thoughtful note', sub: 'Say it warmly and clearly', p: 'Help me write a thoughtful note to someone. Ask what I want them to know and the tone I want, then draft something natural and specific.' },
        { icon: WELCOME_PROMPT_ICONS.image, title: 'Create an evening scene', sub: 'Set a mood with a visual', p: 'Create an image of a peaceful evening city scene after rain, with soft reflections, warm windows, and a cinematic but understated mood.' }
    ],
    night: [
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Clear my head', sub: 'Turn scattered thoughts into a next step', p: 'Help me sort through a few thoughts that are on my mind. Ask one gentle question at a time and help me find a small next step.' },
        { icon: WELCOME_PROMPT_ICONS.learn, title: 'Explore a late-night question', sub: 'Follow curiosity wherever it leads', p: 'I have a question I am curious about. Ask me what it is, then explain the answer clearly and point out what is still unknown.' },
        { icon: WELCOME_PROMPT_ICONS.image, title: 'Create a calm night scene', sub: 'Make a quiet visual escape', p: 'Create an image of a quiet moonlit landscape with deep blue tones, soft silver light, and a peaceful, spacious feeling.' },
        { icon: WELCOME_PROMPT_ICONS.build, title: 'Plan a gentle start tomorrow', sub: 'One simple first move', p: 'Help me choose one easy first step for tomorrow morning based on what I need to get done.' },
        { icon: WELCOME_PROMPT_ICONS.write, title: 'Explore a big question', sub: 'Think it through without rushing', p: 'Help me think through a big question I have. Ask what I think first, then explore a few perspectives and the strongest reasons behind them.' }
    ]
};
const WELCOME_WEEKEND_PROMPTS = [
    { icon: WELCOME_PROMPT_ICONS.build, title: 'Plan a low-key weekend', sub: 'Make room for something you enjoy', p: 'Help me plan a relaxed weekend. Ask what I enjoy, how much time I have, and what I need to get done before suggesting a few options.' },
    { icon: WELCOME_PROMPT_ICONS.image, title: 'Make a weekend postcard', sub: 'Turn a small moment into an image', p: 'Help me create an illustrated postcard about something I did this weekend. Ask about the moment, then turn it into a visual idea.' },
    { icon: WELCOME_PROMPT_ICONS.learn, title: 'Learn something for fun', sub: 'Pick a small topic to explore', p: 'Suggest a few things I could learn for fun in 20 minutes. Ask what I am curious about first.' }
];
const WELCOME_PROJECT_PROMPTS = [
    { icon: WELCOME_PROMPT_ICONS.build, title: 'Plan the next milestone', sub: 'Turn this project into a few clear next steps', p: 'Help me plan the next milestone for this project. Use the project context, ask about what is missing, and then suggest concrete next steps.' },
    { icon: WELCOME_PROMPT_ICONS.learn, title: 'Review the project notes', sub: 'Find gaps and open questions', p: 'Review the notes and materials available for this project. Point out open questions and gaps. If there are no materials yet, ask me what to review.' },
    { icon: WELCOME_PROMPT_ICONS.write, title: 'Draft a project update', sub: 'Summarize progress and what comes next', p: 'Help me draft a short project update. Use available context, ask about recent progress or blockers, and separate confirmed facts from plans.' },
];
let lastWelcomeStarter;
function welcomePromptSelection(date = new Date(), mode = currentMode, project = false, recent) {
    const context = welcomeTimeContext(date);
    const timed = WELCOME_TIME_PROMPTS[context.period];
    const pool = project ? WELCOME_PROJECT_PROMPTS
        : mode !== 'norm' ? (CHIP_DATA[mode] || CHIP_DATA.norm)
            : context.weekend ? [...WELCOME_WEEKEND_PROMPTS, ...timed] : timed;
    const start = ((context.rotation % pool.length) + pool.length) % pool.length;
    const rotated = [...pool.slice(start), ...pool.slice(0, start)];
    const available = rotated.filter(chip => chip.p !== recent?.prompt);
    const preferred = available.find(chip => chip.icon === recent?.icon);
    const ordered = preferred ? [preferred, ...available.filter(chip => chip !== preferred)] : available;
    const distinct = ordered.filter((chip, index) => ordered.findIndex(candidate => candidate.icon === chip.icon) === index);
    const chips = [...distinct, ...ordered.filter(chip => !distinct.includes(chip))].slice(0, 3);
    const previous = rotated.find(chip => chip.p === recent?.prompt);
    if (chips.length < 3 && previous)
        chips.push(previous);
    const deck = [...chips, ...rotated.filter(chip => !chips.includes(chip))];
    return { context, chips, deck };
}
function setGreeting(date = new Date()) {
    const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
    const nickname = String(getSetting('nickname', '') || '').trim();
    const fullName = profile?.fullName?.trim();
    const name = (fullName || nickname || profile?.username || (user ? user.split('@')[0] : ''))
        .trim().split(/\s+/)[0];
    const context = welcomeTimeContext(date);
    const questions = {
        morning: ['What would make today a good day?', 'What should we start with?'],
        afternoon: ['What could use a fresh look?', 'What would you like to move forward?'],
        evening: ['Want to reflect or start something new?', 'What’s worth exploring this evening?'],
        night: ['What are you curious about tonight?', 'Something on your mind tonight?'],
    }[context.period];
    const question = activeProjectId ? 'What’s next for this project?'
        : currentMode === 'dev' ? 'What are we building?'
            : currentMode === 'root' ? 'What should we dig into?'
                : context.weekend && context.period === 'morning' ? 'What sounds good this weekend?'
                    : context.weekend && context.period === 'afternoon' ? 'What would you enjoy doing today?'
                        : questions[Math.abs(context.rotation) % questions.length];
    $('wGreetSalutation').textContent = name ? context.greeting + ', ' + name + '. ' : '';
    $('wGreetQuestion').textContent = question;
}
function syncTemporaryWelcome() {
    const welcome = $('welcome');
    const panel = $('temporaryWelcome');
    if (!panel || !welcome)
        return;
    panel.hidden = !tempChat;
    welcome.classList.toggle('temporary-mode', tempChat);
    welcome.querySelector('.welcome-center').setAttribute('aria-labelledby', tempChat ? 'temporaryTitle' : 'wGreet');
    const picker = panel.querySelector('details');
    picker.open = false;
    picker.querySelector('input[value="on"]').checked = temporaryPersonalized;
    picker.querySelector('input[value="off"]').checked = !temporaryPersonalized;
    $('temporaryPersonalizationLabel').textContent = temporaryPersonalized ? 'Personalized' : 'Unpersonalized';
}
/* ════════════════════════════════════════
   SCREEN TRANSITIONS
   ════════════════════════════════════════ */
function draftKey() {
    if (!user || tempChat)
        return null;
    const owner = chatId && activeBranch ? [user, chatId, activeBranch] : [user, chatId || null];
    if (!chatId && activeProjectId)
        owner.push(activeProjectId);
    return 'musa_draft_' + JSON.stringify(owner);
}
// Remove saved text and parked files for deleted threads, including branches.
// Keys are account-scoped. A project draft has no chat id and must survive.
function removeChatDrafts(ids, branch) {
    if (!user || !ids.length)
        return;
    const removed = new Set(ids);
    const prefix = 'musa_draft_';
    function matches(key) {
        if (!key?.startsWith(prefix))
            return false;
        try {
            const [owner, id, fork] = JSON.parse(key.slice(prefix.length));
            return owner === user && !!id && removed.has(id) && (!branch || fork === branch);
        }
        catch {
            return false;
        }
    }
    for (const key of draftAttachments.keys())
        if (matches(key))
            draftAttachments.delete(key);
    try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (matches(key))
                localStorage.removeItem(key);
        }
    }
    catch {
        toast('Could not remove saved drafts on this device.', 'warn');
    }
}
function saveDraftText(value) {
    const key = draftKey();
    if (!key)
        return;
    try {
        if (value)
            localStorage.setItem(key, value);
        else
            localStorage.removeItem(key);
    }
    catch {
        warnQuota(true);
    }
}
function restoreDraftText(input) {
    if (typeof restoreComposerAttachments === 'function')
        restoreComposerAttachments();
    let value = '';
    const key = draftKey();
    try {
        if (key)
            value = localStorage.getItem(key) || '';
    }
    catch { }
    input.value = value;
    autoResize(input);
    updateSendBtn();
    document.querySelector('.draft-recovered')?.remove();
    if (!value)
        return;
    const hint = document.createElement('div');
    hint.className = 'draft-recovered';
    hint.append('Draft restored');
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.textContent = 'Discard';
    discard.onclick = () => {
        if (!key || draftKey() !== key || input.value !== value)
            return;
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        toast('Draft discarded', '', 6000, 'toast', {
            label: 'Undo',
            handler: () => {
                if (draftKey() !== key || input.value || busy) {
                    toast('Return to the original empty composer to restore this draft.');
                    return;
                }
                input.value = value;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.focus();
            },
        });
    };
    hint.append(discard);
    input.parentElement.parentElement.after(hint);
}
for (const input of [$('inp')]) {
    input.addEventListener('input', () => {
        saveDraftText(input.value);
        document.querySelector('.draft-recovered')?.remove();
    });
}
function showWelcome() {
    setWorkspacePage('welcome');
    if (typeof updateProjectContextUI === 'function')
        updateProjectContextUI();
    const sourcesPanel = document.querySelector('#sourcesPanel[open]');
    sourcesPanel?.close();
    setGreeting();
    const w = $('welcome'), c = $('chatWrap');
    if (w) {
        w.classList.remove('gone');
        w.inert = false;
    }
    if (c) {
        c.classList.add('gone');
        c.inert = true;
    }
    resetBranches();
    const pb = $('pinnedBar');
    if (pb) {
        pb.classList.remove('on');
        pb.innerHTML = '';
        delete pb.dataset.pinnedSig;
    }
    syncTemporaryWelcome();
    renderHistory();
    document.body.classList.add('on-welcome');
    initHomeComposer();
    restoreDraftText($('inp'));
}
/* ═══════════════════════════════════════════════════════════════════
   SCREEN NAVIGATION — Home / Discover / Library / Projects / More
   ═══════════════════════════════════════════════════════════════════ */
const SCREENS = ['welcome', 'discoverScreen', 'libraryScreen', 'projectsScreen', 'moreScreen'];
let workspaceReturn = null;
function setWorkspacePage(id) {
    if (id === 'welcome')
        workspaceReturn = null;
    const workspace = document.getElementById('main');
    if (workspace)
        workspace.dataset.page = id;
    workspace?.querySelectorAll(':scope > header, #chatWrap, .input-zone, #branchBar, #pinnedBar, #devPanel').forEach(el => {
        el.inert = id !== 'welcome';
    });
    for (const [name, page] of [['navHome', 'welcome'], ['navDiscover', 'discoverScreen'], ['navLibrary', 'libraryScreen'], ['navProjects', 'projectsScreen'], ['sbToolsBtn', 'moreScreen']]) {
        const isCurrent = id === page;
        for (const control of [$(name), document.querySelector(`#workspaceRail [data-target="${name}"]`)]) {
            if (!control)
                continue;
            control.classList.toggle('sb-nav-on', isCurrent);
            if (isCurrent)
                control.setAttribute('aria-current', 'page');
            else
                control.removeAttribute('aria-current');
        }
    }
    for (const [name, page] of [['phoneHome', 'welcome'], ['phoneProjects', 'projectsScreen'], ['phoneMore', 'moreScreen']]) {
        for (const control of [$(name), document.querySelector(`#phoneNav [data-destination="${name}"]`)]) {
            if (!control)
                continue;
            if (id === page)
                control.setAttribute('aria-current', 'page');
            else
                control.removeAttribute('aria-current');
        }
    }
    for (const page of SCREENS.slice(1))
        $(page)?.classList.toggle('gone', page !== id);
    if (id === 'moreScreen')
        syncMorePageCards();
}
function showScreen(id) {
    if (id === 'welcome') {
        if (busy)
            showChat();
        else if (chatId)
            startNewChat();
        else if (document.body.classList.contains('on-welcome'))
            $('inp').focus();
        else
            showWelcome();
        return;
    }
    if ($('main').dataset.page === 'welcome') {
        const thread = $('chat');
        const home = document.body.classList.contains('on-welcome');
        workspaceReturn = {
            home,
            chatId,
            branch: activeBranch,
            scrollTop: home ? 0 : thread.scrollTop,
            atEnd: !home && !_userScrolled && thread.scrollHeight - thread.clientHeight - thread.scrollTop <= 2,
        };
    }
    clearPendingReplyState();
    undoPendingSend();
    setWorkspacePage(id);
    $('welcome')?.classList.add('gone');
    document.body.classList.remove('on-welcome');
    document.getElementById(id)?.querySelector('.screen-title')?.focus();
}
function returnFromWorkspace() {
    const origin = workspaceReturn;
    if (!origin || origin.chatId !== chatId || origin.branch !== activeBranch) {
        showScreen('welcome');
        return;
    }
    // The conversation and composer stay mounted behind workspace pages.
    setWorkspacePage('welcome');
    document.body.classList.toggle('on-welcome', origin.home);
    if (origin.home) {
        $('welcome').classList.remove('gone');
        $(tempChat ? 'temporaryTitle' : 'wGreet').focus({ preventScroll: true });
    }
    else {
        const thread = $('chat');
        thread.scrollTop = origin.atEnd ? thread.scrollHeight : origin.scrollTop;
        thread.focus({ preventScroll: true });
    }
}
/* ══════════════════════════════════════════════════
   DISCOVER + LIBRARY — real content
   Discover is a curated set of idea cards, each with its own artwork and a
   prompt that actually starts the task. Library reads the user's own data:
   generated images from the gallery, documents found in chat history, and
   deep-research conversations.
   ══════════════════════════════════════════════════ */
const DISCOVER_ICONS = {
    write: '<path d="M4 20h4l12-12-4-4L4 16v4ZM14 6l4 4"/>',
    build: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
    learn: '<path d="M12 6c-3-2-6-2-10-1v13c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v13"/>',
    create: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/>',
};
let discoverCategory = 'all';
function discoverIllustration(kind, index) {
    const gradient = `discover-art-${index}`;
    const frame = (shapes, start = '#e9e9ff', end = '#c9d4ff') => `
    <svg viewBox="0 0 480 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs><linearGradient id="${gradient}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs>
      <rect width="480" height="240" rx="18" fill="url(#${gradient})"/>
      <circle cx="400" cy="35" r="76" fill="#fff" opacity=".22"/>
      ${shapes}
    </svg>`;
    switch (kind) {
        case 'mobility':
            return frame('<ellipse cx="243" cy="201" rx="118" ry="15" fill="#343f52" opacity=".13"/><path d="M161 184h172" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".75"/><path d="M237 71c-9 0-17 8-17 18s8 17 17 17 17-8 17-17-8-18-17-18Z" fill="#f3a77f"/><path d="m222 111-31 34 31 16 21-29 28 23 32-1" fill="none" stroke="#264b5d" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><path d="m191 145-24 34m104-24 37 31" fill="none" stroke="#f3a77f" stroke-width="12" stroke-linecap="round"/><path d="M205 118l-22 26m63-17 27-9" fill="none" stroke="#264b5d" stroke-width="10" stroke-linecap="round"/><path d="M332 78v42m-21-21h42" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".8"/>', '#d2f0e5', '#8bd5c5');
        case 'compare':
            return frame('<path d="M240 55v130m-92-99h184M240 72l-83 20m83-20 83 20" fill="none" stroke="#34445a" stroke-width="8" stroke-linecap="round"/><path d="m157 92-37 63h74l-37-63Zm166 0-37 63h74l-37-63Z" fill="#fff" opacity=".82" stroke="#34445a" stroke-width="5" stroke-linejoin="round"/><path d="M193 187h94m-77-15h60" stroke="#34445a" stroke-width="9" stroke-linecap="round"/><circle cx="157" cy="119" r="14" fill="#72c4a4"/><path d="m150 119 5 5 10-12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="323" cy="119" r="14" fill="#f0a184"/><path d="m318 114 10 10m0-10-10 10" stroke="#fff" stroke-width="4" stroke-linecap="round"/>', '#f7e6cc', '#eed0a6');
        case 'writing':
            return frame('<path d="M128 54h158l67 66v76H128z" fill="#fff" opacity=".94"/><path d="M286 54v67h67" fill="#e1e8fa"/><path d="M157 111h102m-102 24h142m-142 24h94" stroke="#9aabc7" stroke-width="8" stroke-linecap="round"/><path d="m283 170 50-57 18 16-50 57-25 9z" fill="#f3b84b"/><path d="m333 113 9-10 18 16-9 10z" fill="#e68170"/><path d="m283 170-7 25 25-9" fill="#34445a"/><path d="m102 80 7 18 18 7-18 7-7 18-7-18-18-7 18-7z" fill="#fff" opacity=".8"/>', '#f8e9c9', '#f0d7a4');
        case 'code':
            return frame('<rect x="107" y="55" width="266" height="142" rx="16" fill="#202c43"/><path d="M107 83h266" stroke="#52617b" stroke-width="3"/><circle cx="130" cy="69" r="5" fill="#f29b89"/><circle cx="148" cy="69" r="5" fill="#f0c56f"/><circle cx="166" cy="69" r="5" fill="#76c9aa"/><path d="m171 111-19 18 19 18m46-36 19 18-19 18m34-43-13 51" fill="none" stroke="#8bd2c4" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="320" cy="151" r="27" fill="#f2bc66"/><path d="m339 171 19 19" stroke="#f2bc66" stroke-width="9" stroke-linecap="round"/><path d="M132 100h20m-20 79h18" stroke="#a9b5cb" stroke-width="5" stroke-linecap="round"/>', '#d9e8f4', '#bdd7e5');
        case 'research':
            return frame('<rect x="123" y="69" width="98" height="112" rx="13" fill="#fff" opacity=".9"/><rect x="141" y="54" width="62" height="25" rx="7" fill="#6078a6"/><path d="M141 131h62v33h-62z" fill="#f1bc64"/><path d="M151 146h42" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M275 73v37l-39 65a15 15 0 0 0 13 22h71a15 15 0 0 0 13-22l-39-65V73" fill="#fff" opacity=".88" stroke="#526a91" stroke-width="7" stroke-linejoin="round"/><path d="M254 158h61l17 25h-96z" fill="#86cdb8"/><circle cx="274" cy="151" r="5" fill="#fff"/><circle cx="297" cy="166" r="4" fill="#fff"/><path d="M267 73h48" stroke="#526a91" stroke-width="9" stroke-linecap="round"/><circle cx="360" cy="67" r="9" fill="#f0b857"/>', '#dde7f7', '#c5d5ef');
        case 'image':
            return frame('<circle cx="315" cy="82" r="35" fill="#f3c76b"/><path d="M86 181 192 82l62 61 48-43 92 81z" fill="#6ba6a0"/><path d="m159 181 95-91 74 67 33-27 56 51z" fill="#3f7781"/><path d="M86 181h354v20H86z" fill="#fff" opacity=".35"/><path d="M131 77c-18 4-27 17-24 31 3 12 14 19 26 19 13 0 22-8 22-19 0-14-10-23-24-31Z" fill="#fff" opacity=".95"/><circle cx="130" cy="97" r="6" fill="#e98b75"/><circle cx="143" cy="107" r="6" fill="#f0c76e"/><circle cx="121" cy="112" r="6" fill="#75b9a2"/>', '#f8dfc7', '#f0c5ad');
        case 'quiz':
            return frame('<rect x="135" y="52" width="210" height="142" rx="17" fill="#fff" opacity=".94"/><circle cx="171" cy="88" r="17" fill="#7aaed1"/><path d="M168 82a5 5 0 1 1 8 4c-4 3-5 4-5 8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="171" cy="101" r="2.5" fill="#fff"/><path d="M205 81h105m-105 17h75" stroke="#a1aec4" stroke-width="7" stroke-linecap="round"/><rect x="158" y="128" width="164" height="22" rx="8" fill="#d9efe8"/><circle cx="174" cy="139" r="6" fill="#56ad8d"/><path d="m171 139 2 2 4-5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><path d="M189 139h112" stroke="#78bca3" stroke-width="5" stroke-linecap="round"/><rect x="158" y="159" width="164" height="18" rx="8" fill="#f4e3c9"/><circle cx="174" cy="168" r="5" fill="#dda857"/><path d="M189 168h89" stroke="#d8b576" stroke-width="5" stroke-linecap="round"/>', '#d9eff0', '#b9dfdc');
        case 'worksheet':
            return frame('<rect x="134" y="48" width="210" height="151" rx="14" fill="#fff" opacity=".95"/><path d="M167 83h143m-143 29h143m-143 29h106" stroke="#c1ccdc" stroke-width="6" stroke-linecap="round"/><rect x="165" y="69" width="16" height="16" rx="4" fill="#8ac4ae"/><rect x="165" y="98" width="16" height="16" rx="4" fill="#e9bd69"/><rect x="165" y="127" width="16" height="16" rx="4" fill="#91b4d7"/><path d="m271 178 39-46 17 14-39 46-22 7z" fill="#eaa766"/><path d="m310 132 9-10 17 14-9 10z" fill="#cf7c68"/><path d="m271 178-5 21 22-7" fill="#455a75"/>', '#f3e7d5', '#e7d3b9');
        case 'chart':
            return frame('<path d="M116 185V67m0 118h254" stroke="#52627d" stroke-width="6" stroke-linecap="round"/><rect x="151" y="135" width="39" height="50" rx="8" fill="#83b9aa"/><rect x="215" y="105" width="39" height="80" rx="8" fill="#efbf68"/><rect x="279" y="77" width="39" height="108" rx="8" fill="#7c9fce"/><path d="m149 104 60-29 61 15 70-41" fill="none" stroke="#dc826f" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="149" cy="104" r="7" fill="#fff" stroke="#dc826f" stroke-width="5"/><circle cx="209" cy="75" r="7" fill="#fff" stroke="#dc826f" stroke-width="5"/><circle cx="270" cy="90" r="7" fill="#fff" stroke="#dc826f" stroke-width="5"/><circle cx="340" cy="49" r="7" fill="#fff" stroke="#dc826f" stroke-width="5"/>', '#e4e9f4', '#cbd9ec');
        default:
            return frame('<circle cx="240" cy="120" r="54" fill="#fff" opacity=".7"/>');
    }
}
const DISCOVER_CARDS = [
    { category: 'learn', art: 'mobility', title: 'Loosen up with a leg workout', desc: 'A quick mobility routine to start your day.', prompt: 'Give me a quick 10-minute leg mobility routine to start my day, with clear instructions for each move.' },
    { category: 'learn', art: 'compare', title: 'Need a pro vs. con list?', desc: 'Weigh any decision with a structured comparison.', prompt: 'Create a structured pro vs. con list for a major life decision I need to make. Ask me clarifying questions first if needed.' },
    { category: 'write', art: 'writing', title: 'Creative writing prompts', desc: 'Story starters for your next project.', prompt: 'Give me 5 creative writing prompts for short stories, each in a different genre with a compelling opening line.' },
    { category: 'build', art: 'code', title: 'Debug this code', desc: 'Find and fix issues in your snippet.', prompt: "I'll paste a code snippet — please review it for bugs, performance issues, and suggest improvements with explanations." },
    { category: 'learn', art: 'research', title: 'Build a research brief', desc: 'Map a complex topic with sources and trade-offs.', prompt: 'Build a research brief on the state of solid-state batteries: key approaches, leading players, remaining technical barriers, and what to watch over the next three years.' },
    { category: 'create', art: 'image', title: 'Create an image', desc: 'Describe a scene and generate it in any style.', prompt: 'Create a serene landscape with mountains and a lake at sunset, photorealistic style.' },
    { category: 'learn', art: 'quiz', title: 'Take an interactive quiz', desc: 'Pick an answer and see the explanation in the reply.', prompt: 'Use Musa Render to make a three-question quiz on simultaneous equations.' },
    { category: 'write', art: 'worksheet', title: 'Fill out a planning worksheet', desc: 'Write your answers in the card and send them back.', prompt: 'Use Musa Render to make a screenplay worksheet with fields for the protagonist, their goal, and the twist.' },
    { category: 'build', art: 'chart', title: 'Explore an interactive chart', desc: 'Select a bar and ask Musa about it.', prompt: 'Use Musa Render to show a bar chart comparing the orbital periods in Earth years of Earth, Mars and Jupiter.' },
];
function renderDiscoverCards() {
    const host = $('discCards');
    if (!host)
        return;
    const query = ($('discSearch')?.value || '').trim().toLowerCase();
    const favorites = unwrapTs(getSetting('savedPrompts', []), 'v', []);
    const saved = new Set(Array.isArray(favorites) ? favorites : []);
    const toggle = $('savedPrompts');
    const savedOnly = toggle?.getAttribute('aria-pressed') === 'true';
    if (toggle)
        toggle.onclick = () => {
            toggle.setAttribute('aria-pressed', String(!savedOnly));
            renderDiscoverCards();
        };
    const matchingCards = DISCOVER_CARDS.map((card, i) => ({ card, i }))
        .filter(({ card }) => (!savedOnly || saved.has(card.prompt)) && (discoverCategory === 'all' || card.category === discoverCategory) &&
        (!query || [card.title, card.desc, card.prompt].some(value => value.toLowerCase().includes(query))));
    host.innerHTML = matchingCards
        .map(({ card, i }) => `<div class="prompt-wrap"><button type="button" class="disc-card" data-i="${i}" data-category="${card.category}">
      <span class="disc-reference">${discoverIllustration(card.art, i)}<span class="disc-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${DISCOVER_ICONS[card.category]}</svg></span></span>
      <span class="disc-body"><span class="disc-title">${esc(card.title)}</span><span class="disc-desc">${esc(card.desc)}</span></span>
      <svg class="disc-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h12m-5-5 5 5-5 5"/></svg>
    </button><button type="button" class="prompt-save" data-save="${i}" aria-label="Save ${esc(card.title)}" aria-pressed="${saved.has(card.prompt)}"><svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4Z"/></svg></button></div>`).join('');
    host.querySelectorAll('[data-save]').forEach(button => {
        button.onclick = () => {
            const prompt = DISCOVER_CARDS[Number(button.dataset.save)].prompt;
            if (saved.has(prompt))
                saved.delete(prompt);
            else
                saved.add(prompt);
            setSetting('savedPrompts', { ts: Date.now(), v: [...saved] });
            if (savedOnly) {
                renderDiscoverCards();
                toggle.focus();
            }
            else
                button.setAttribute('aria-pressed', String(saved.has(prompt)));
        };
    });
    host.querySelectorAll('.disc-card').forEach(el => {
        el.onclick = () => startPrompt(DISCOVER_CARDS[Number(el.dataset.i)].prompt);
    });
    if (!host.children.length)
        host.innerHTML = libEmpty(LIB_ICON.doc, savedOnly && !saved.size ? 'No saved prompts yet' : 'No matching prompts', savedOnly && !saved.size ? 'Use the bookmark on a prompt to save it here.' : 'Try another search.');
    const count = $('discResultCount');
    if (count)
        count.textContent = `${matchingCards.length} ${matchingCards.length === 1 ? 'prompt' : 'prompts'}`;
}
/* Hand a prompt to the home composer and switch to it. */
function startPrompt(prompt, mode = null) {
    if (busy) {
        toast('Wait for the current response to finish.');
        return;
    }
    const homeKey = user && !tempChat ? 'musa_draft_' + JSON.stringify([user, null]) : null;
    let draft = !chatId && !activeProjectId ? String($('inp')?.value || '') : '';
    try {
        if (homeKey)
            draft = localStorage.getItem(homeKey) || draft;
    }
    catch { }
    const useStarter = (append = false) => {
        startNewChat();
        if (mode)
            applyMode(mode, { resetChat: false });
        const input = $('inp');
        if (input && prompt) {
            const previousDraft = input.value;
            const previousAttachments = attachments.slice();
            const hadDraft = !!previousDraft.trim() || previousAttachments.length > 0;
            if (!append)
                clearComposerAttachments();
            const inserted = append && previousDraft.trim() && previousDraft.trim() !== prompt.trim()
                ? previousDraft.trimEnd() + '\n\n' + prompt : prompt;
            input.value = inserted;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
            if (hadDraft && !append)
                toast('Starter added', 'ok', 6500, 'toast', {
                    label: 'Undo',
                    handler: () => {
                        if (!document.body.classList.contains('on-welcome') || activeProjectId || input.value !== inserted)
                            return;
                        attachments = previousAttachments;
                        renderAttachPreview();
                        input.value = previousDraft;
                        input.dispatchEvent(new Event('input', { bubbles: true }));
                    },
                });
        }
        closeSb();
    };
    const hasFiles = homeKey ? !!draftAttachments.get(homeKey)?.length || (!chatId && !activeProjectId && attachments.length > 0)
        : !chatId && attachments.length > 0;
    if (prompt && ((draft.trim() && draft.trim() !== prompt.trim()) || hasFiles)) {
        openModal('Use this starter', `<p>You have an unsent home draft. Keep it and add the starter, or replace it.</p>
      <div class="share-actions"><button class="share-btn ghost" type="button" id="starterCancel">Cancel</button>
      <button class="share-btn ghost" type="button" id="starterAppend">Append to draft</button>
      <button class="share-btn" type="button" id="starterReplace">Replace draft</button></div>`);
        $('starterCancel').onclick = closeModal;
        $('starterAppend').onclick = () => { closeModal(); useStarter(true); };
        $('starterReplace').onclick = () => { closeModal(); useStarter(); };
        return;
    }
    useStarter();
}
function startResearch(prompt) { startPrompt(prompt, 'root'); }
/* Every document the model has produced, found in saved chat history. */
function collectDocs(d = store()) {
    const out = [];
    (d.chats || []).forEach(c => {
        savedThreads(c).forEach(({ messages, branch }) => {
            messages.forEach((m, i) => {
                if (m?.role === 'user') {
                    for (const match of String(m.text || '').matchAll(/^Attached document: (.+)$/gm)) {
                        out.push({ chatId: c.id, branchId: branch?.id, idx: i, title: match[1], type: 'Attachment', ts: m.ts || c.ts });
                    }
                }
                if (!m || m.role !== 'ai' || !m.text)
                    return;
                const doc = parseDocBlock(m.text);
                if (doc)
                    out.push({ chatId: c.id, branchId: branch?.id, idx: i, title: doc.title, type: doc.type, content: doc.content, ts: m.ts || c.ts });
            });
        });
    });
    out.sort((a, b) => new Date(b.ts || 0).getTime() - new Date(a.ts || 0).getTime());
    return out;
}
/* Link each saved research thread back to its latest research reply. */
function collectResearch(data = store()) {
    const results = [];
    for (const chat of data.chats || []) {
        for (const { messages, branch } of savedThreads(chat)) {
            let idx = messages.length - 1;
            while (idx >= 0 && !(messages[idx]?.role === 'ai' && messages[idx]?.text?.trim()
                && (chat.mode === 'root' || messages[idx]?.sources?.length)))
                idx--;
            if (idx >= 0)
                results.push({
                    id: chat.id, branchId: branch?.id, idx,
                    title: branch?.name || chat.title, ts: messages[idx].ts || chat.ts,
                    content: messages[idx].text,
                    kind: chat.mode === 'root' ? 'Deep research' : 'Web research'
                });
        }
    }
    return results.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
}
const LIB_ICON = {
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    research: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
};
const RESEARCH_STARTERS = [
    { title: 'Solid-state batteries', prompt: 'Build a research brief on the state of solid-state batteries: key approaches, leading players, remaining technical barriers, and what to watch over the next three years.' },
    { title: 'EV charging standards', prompt: 'Research and compare the major EV charging standards — CCS, NACS, CHAdeMO and MCS — covering adoption, charging speeds, and which regions back each.' },
    { title: 'AI chip supply chain', prompt: 'Map the AI chip supply chain end to end — design, fabrication, packaging and memory — and explain the bottlenecks and who controls each stage.' },
];
let libTab = 'images';
function libEmpty(icon, title, sub, starters = null) {
    const chips = starters
        ? `<div class="lib-starters">${starters.map((s, i) => `<button type="button" class="lib-starter" data-i="${i}">${esc(s.title)}</button>`).join('')}</div>`
        : '';
    return `<div class="lib-empty">${icon}<div class="lib-empty-title">${esc(title)}</div><div class="lib-empty-sub">${esc(sub)}</div>${chips}</div>`;
}
let librarySort = 'newest';
function sortLibrary(items, name) {
    const sorted = [...items];
    if (librarySort === 'oldest')
        sorted.reverse();
    else if (librarySort === 'name')
        sorted.sort((a, b) => name(a).localeCompare(name(b)));
    return sorted;
}
function collectLibraryImages(data) {
    const images = new Map();
    for (const image of getGallery()) {
        if (safeImgSrc(image?.url))
            images.set(image.url, image);
    }
    for (const chat of data.chats || []) {
        for (const { messages } of savedThreads(chat)) {
            for (const message of messages) {
                const url = safeImgSrc(message?.image?.url || message?.img);
                if (url && !images.has(url))
                    images.set(url, {
                        url, prompt: message.image?.prompt || message.image?.label || chat.title || 'Chat image',
                        ts: message.ts || chat.ts
                    });
            }
        }
    }
    return [...images.values()].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
}
function renderLibImages(grid, images) {
    const query = ($('libSearch')?.value || '').trim().toLowerCase();
    const list = images.filter(g => !query || String(g.prompt || '').toLowerCase().includes(query));
    grid.className = 'lib-grid lib-media';
    grid.innerHTML = '';
    if (!list.length) {
        if (query) {
            grid.innerHTML = libEmpty(LIB_ICON.image, 'No matching images', 'Try another search.');
            return;
        }
        grid.innerHTML = libEmpty(LIB_ICON.image, 'No images yet', 'Turn on Image Mode and describe something to create — your images will collect here.');
        return;
    }
    sortLibrary(list, (g) => String(g.prompt || '')).forEach(g => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lib-thumb';
        b.title = g.prompt || 'Generated image';
        b.innerHTML = `<img src="${esc(g.url)}" alt="${esc(g.prompt || 'Generated image')}" loading="lazy" decoding="async">`;
        b.onclick = () => openImageViewer(g.url, g.prompt || 'Generated image', g.url, { url: g.url, prompt: g.prompt });
        grid.appendChild(b);
    });
}
function collectCreations(data = store()) {
    const items = [];
    for (const chat of data.chats || []) {
        for (const { branch, messages } of savedThreads(chat)) {
            messages.forEach((msg, idx) => {
                if (msg?.role !== 'ai' || typeof msg.text !== 'string')
                    return;
                const origin = { chatId: chat.id, branchId: branch?.id, idx, ts: msg.ts || chat.ts };
                for (const card of parseRenderReply(msg.text)?.cards || []) {
                    items.push({ ...origin, type: 'Musa Render', title: card.title || card.type });
                }
                for (const match of msg.text.matchAll(/^ {0,3}```(mermaid|html|css|javascript|js)\s*\r?\n[\s\S]*?^ {0,3}```/gim)) {
                    const type = match[1].toLowerCase() === 'mermaid' ? 'Diagram' : match[1].toUpperCase() + ' preview';
                    items.push({ ...origin, type, title: chat.title || type });
                }
            });
        }
    }
    return items.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
}
function renderLibPages(grid, entries, creations = false) {
    const query = ($('libSearch')?.value || '').trim().toLowerCase();
    const docs = entries.filter(d => !query || (d.title + ' ' + d.type + ' ' + (d.content || '')).toLowerCase().includes(query));
    grid.className = 'lib-grid lib-list';
    grid.innerHTML = '';
    if (!docs.length) {
        if (creations) {
            grid.innerHTML = libEmpty(LIB_ICON.doc, query ? 'No matching creations' : 'No creations yet', query ? 'Try another search.' : 'Diagrams, code previews and Musa Render cards from your chats appear here.');
            return;
        }
        if (query) {
            grid.innerHTML = libEmpty(LIB_ICON.doc, 'No matching documents', 'Try another search.');
            return;
        }
        grid.innerHTML = libEmpty(LIB_ICON.doc, 'No documents yet', 'Ask Musa to write a report, letter or guide — every document you create shows up here.');
        return;
    }
    sortLibrary(docs, (doc) => String(doc.title || '')).forEach(doc => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'lib-row';
        row.innerHTML = `<span class="lib-row-ico">${LIB_ICON.doc}</span><span class="lib-row-main"><span class="lib-row-title">${esc(doc.title)}</span><span class="lib-row-sub">${esc(String(doc.type || 'pdf').toUpperCase())} · ${esc(relativeTime(doc.ts || Date.now()))}</span></span>`;
        row.onclick = () => openChatAtMessage(doc.chatId, doc.idx, doc.branchId);
        if (!doc.content) {
            grid.appendChild(row);
            return;
        }
        const entry = document.createElement('article');
        entry.className = 'lib-document-entry';
        row.title = 'Open chat';
        row.setAttribute('aria-label', 'Open chat for ' + doc.title);
        const actions = document.createElement('div');
        actions.className = 'lib-document-actions';
        actions.innerHTML = '<button type="button" class="share-btn ghost">Preview</button><button type="button" class="share-btn ghost">Download</button>';
        const [preview, download] = actions.querySelectorAll('button');
        preview.setAttribute('aria-label', 'Preview ' + doc.title);
        preview.onclick = () => {
            openModal(doc.title, buildDocCard(doc));
            const host = $('modalBody');
            wireDocCard(host, doc);
            host.querySelector('details').open = true;
        };
        download.setAttribute('aria-label', 'Download ' + doc.title);
        download.onclick = () => {
            const kind = normalizeDocType(doc.type);
            if (kind === 'pdf')
                downloadPdfDoc(doc.title, doc.content);
            else if (kind === 'odt')
                downloadOdtDoc(doc.title, doc.content);
            else
                downloadWordDoc(doc.title, doc.content);
        };
        entry.append(row, actions);
        grid.appendChild(entry);
    });
}
function renderLibResearch(grid, entries) {
    const query = ($('libSearch')?.value || '').trim().toLowerCase();
    const chats = entries.filter(c => !query || [c.title, c.content, c.kind].some(value => value?.toLowerCase().includes(query)));
    grid.className = 'lib-grid lib-list';
    grid.innerHTML = '';
    if (chats.length) {
        sortLibrary(chats, (c) => String(c.title || '')).forEach(c => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'lib-row';
            row.innerHTML = `<span class="lib-row-ico">${LIB_ICON.research}</span><span class="lib-row-main"><span class="lib-row-title">${esc(c.title || 'Research')}</span><span class="lib-row-sub">${c.kind} · ${esc(relativeTime(c.ts || Date.now()))}</span></span>`;
            row.onclick = () => openChatAtMessage(c.id, c.idx, c.branchId);
            grid.appendChild(row);
        });
        return;
    }
    if (query) {
        grid.innerHTML = libEmpty(LIB_ICON.research, 'No matching research', 'Try another search.');
        return;
    }
    grid.innerHTML = libEmpty(LIB_ICON.research, 'No research yet', 'Start a deep research task and the finished brief will appear here.', RESEARCH_STARTERS);
    grid.querySelectorAll('.lib-starter').forEach(b => {
        b.onclick = () => { const s = RESEARCH_STARTERS[+b.dataset.i]; if (s)
            startResearch(s.prompt); };
    });
}
function updateLibCta(tab) {
    const cta = $('libCta'), text = $('libCtaText'), label = $('libCtaLabel'), btn = $('libCtaBtn');
    if (!cta || !text || !label || !btn)
        return;
    if (tab === 'creations' || tab === 'pinned') {
        cta.style.display = 'none';
        return;
    }
    cta.style.display = 'flex';
    if (tab === 'pages') {
        text.textContent = 'Turn an idea into a polished document';
        label.textContent = 'Create a document';
        btn.onclick = () => startPrompt('Write a detailed report as a PDF about a topic I will describe.');
    }
    else if (tab === 'research') {
        text.textContent = 'Go deeper with a structured research brief';
        label.textContent = 'Start research';
        btn.onclick = () => startResearch('Build a research brief on a topic I will describe: ');
    }
    else {
        text.textContent = 'Create and customize images in any style';
        label.textContent = 'Generate image';
        btn.onclick = () => startPrompt('Create a serene landscape with mountains and a lake at sunset, photorealistic style.');
    }
}
function collectLibraryPins(data) {
    const pins = [];
    for (const chat of data.chats) {
        for (const { branch, messages } of savedThreads(chat)) {
            messages.forEach((message, idx) => {
                if (!message?.pinned)
                    return;
                pins.push({ id: chat.id, branchId: branch?.id, idx, title: chat.title || 'Untitled',
                    text: String(message.text || 'Attachment'), ts: message.ts || chat.ts });
            });
        }
    }
    return pins.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
}
function renderLibraryPins(grid, pins) {
    const query = ($('libSearch')?.value || '').trim().toLowerCase();
    const matches = pins.filter(pin => [pin.title, pin.text].some(value => value.toLowerCase().includes(query)));
    grid.className = 'lib-grid lib-list';
    grid.replaceChildren();
    if (!matches.length) {
        grid.innerHTML = libEmpty(LIB_ICON.doc, query ? 'No matching pins' : 'No pinned messages', query ? 'Try another search.' : 'Choose Pin from a message menu to save it here.');
        return;
    }
    for (const pin of sortLibrary(matches, (entry) => entry.title)) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'lib-row';
        row.innerHTML = `<span class="lib-row-ico">${ICON_PIN}</span><span class="lib-row-main"><span class="lib-row-title">${esc(pin.text.slice(0, 160))}</span><span class="lib-row-sub">${esc(pin.title)} · ${esc(relativeTime(pin.ts))}</span></span>`;
        row.onclick = () => openChatAtMessage(pin.id, pin.idx, pin.branchId);
        grid.append(row);
    }
}
function updateLibraryTabCounts(entries) {
    const counts = Object.fromEntries(Object.entries(entries).map(([key, items]) => [key, items.length]));
    document.querySelectorAll('.lib-tab-count[data-count]').forEach(el => {
        el.textContent = String(counts[el.dataset.count] || 0);
    });
}
function renderLibraryTab(tab) {
    const previousTab = libTab;
    libTab = tab || 'images';
    const tabsHost = $('libShadcnTabs');
    if (tabsHost && window.musaUiMountLibraryTabs) {
        try {
            window.musaUiMountLibraryTabs(tabsHost, libTab, renderLibraryTab);
            document.querySelector('.lib-tabs')?.classList.add('lib-tabs-enhanced');
        }
        catch (error) {
            /* The enhanced tabs are optional; never let a React mount failure make
               the core Library screen or its classic tabs unusable. */
            devLog(`Library tabs enhancement unavailable: ${error?.message || error}`, 'warn');
            tabsHost.replaceChildren();
            document.querySelector('.lib-tabs')?.classList.remove('lib-tabs-enhanced');
        }
    }
    document.querySelectorAll('.lib-tab').forEach(t => {
        const on = t.dataset.tab === libTab;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const grid = $('libGrid');
    if (!grid)
        return;
    // Derive counts and visible rows from the same account snapshot.
    const data = store();
    const entries = {
        images: collectLibraryImages(data), pages: collectDocs(data), creations: collectCreations(data),
        research: collectResearch(data), pinned: collectLibraryPins(data)
    };
    if (libTab === 'pages' || libTab === 'creations')
        renderLibPages(grid, entries[libTab], libTab === 'creations');
    else if (libTab === 'research')
        renderLibResearch(grid, entries.research);
    else if (libTab === 'pinned')
        renderLibraryPins(grid, entries.pinned);
    else
        renderLibImages(grid, entries.images);
    updateLibCta(libTab);
    updateLibraryTabCounts(entries);
    if (previousTab !== libTab && !prefersReducedMotion()) {
        grid.animate?.([{ opacity: 0.4 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    }
}
function wireScreenNav() {
    const nav = (id, btn) => { if (btn)
        btn.onclick = e => { e.preventDefault(); showScreen(id); closeSb(); }; };
    nav('welcome', $('navHome'));
    const navDiscover = $('navDiscover');
    if (navDiscover)
        navDiscover.onclick = e => { e.preventDefault(); renderDiscoverCards(); showScreen('discoverScreen'); closeSb(); };
    const navLibrary = $('navLibrary');
    if (navLibrary)
        navLibrary.onclick = e => {
            e.preventDefault();
            /* Switch first: optional rendering must never block navigation. */
            showScreen('libraryScreen');
            try {
                renderLibraryTab(libTab);
            }
            catch (error) {
                devLog(`Library render failed: ${error?.message || error}`, 'err');
            }
            closeSb();
        };
    $('welcomeDiscoverBtn').onclick = () => navDiscover?.click();
    $('welcomeLibraryBtn').onclick = () => navLibrary?.click();
    const discBack = $('discBack');
    if (discBack)
        discBack.onclick = () => { returnFromWorkspace(); closeSb(); };
    const libBack = $('libBack');
    if (libBack)
        libBack.onclick = () => { returnFromWorkspace(); closeSb(); };
    /* Discover screen — discPlus button starts a fresh chat */
    const discPlus = $('discPlus');
    if (discPlus)
        discPlus.onclick = () => startPrompt('');
    for (const [id, action] of [['discSearch', renderDiscoverCards], ['libSearch', () => renderLibraryTab(libTab)]]) {
        const source = document.getElementById(id);
        let group = source?.closest('.workspace-search');
        if (!source || !group)
            continue;
        if (window.musaUiSearch) {
            const enhanced = window.musaUiSearch(source);
            group.replaceWith(enhanced);
            group = enhanced;
        }
        const input = group.querySelector('input');
        const clear = group.querySelector('.search-clear');
        let pendingSearch = 0;
        input.addEventListener('input', () => {
            clear.hidden = !input.value;
            clearTimeout(pendingSearch);
            if (id === 'libSearch' && input.value)
                pendingSearch = window.setTimeout(action, 140);
            else
                action();
        });
        clear.onclick = () => {
            input.value = '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
        };
    }
    const sortHost = $('libSortHost');
    const setSort = value => { librarySort = value; renderLibraryTab(libTab); };
    if (sortHost && window.musaUiMountLibrarySort)
        window.musaUiMountLibrarySort(sortHost, setSort);
    else if ($('libSort'))
        $('libSort').onchange = e => setSort(e.target.value);
    const filters = document.querySelectorAll('#discFilters [data-category]');
    filters.forEach(button => {
        button.onclick = () => {
            discoverCategory = button.dataset.category || 'all';
            filters.forEach(filter => filter.setAttribute('aria-pressed', String(filter === button)));
            renderDiscoverCards();
        };
    });
    /* Discover cards — rendered from the curated set */
    renderDiscoverCards();
    /* Library tabs */
    document.querySelectorAll('.lib-tab').forEach(tab => {
        tab.onclick = () => renderLibraryTab(tab.dataset.tab);
    });
    /* Library plus button — also starts a new chat */
    const libPlus = $('libPlus');
    if (libPlus)
        libPlus.onclick = () => startPrompt('');
    /* Paint the default tab */
    renderLibraryTab('images');
}
/* Home keeps the starter deck in sync while the shared chat composer stays mounted. */
function initHomeComposer() {
    renderWelcomeSuggestions();
    renderAttachPreview();
    updateSendBtn();
}
function renderWelcomeSuggestions(shuffle = false) {
    const container = $('welcomeSuggestions');
    if (!container)
        return;
    const recent = !tempChat && lastWelcomeStarter?.account === user ? lastWelcomeStarter : undefined;
    const selection = welcomePromptSelection(new Date(), currentMode, !!activeProjectId, recent);
    const scope = [currentMode, selection.context.key, !!activeProjectId, tempChat, recent?.prompt].join('|');
    const offset = container.dataset.scope === scope ? Number(container.dataset.offset || 0) : 0;
    const deck = selection.deck;
    const next = shuffle ? (offset + Math.min(3, deck.length - 3)) % deck.length : offset;
    const chips = [...deck.slice(next), ...deck.slice(0, next)].slice(0, 3);
    const renderKey = scope + ':' + next;
    container.dataset.scope = scope;
    container.dataset.offset = String(next);
    if (container.dataset.renderKey === renderKey)
        return;
    container.dataset.renderKey = renderKey;
    container.dataset.mode = currentMode;
    container.innerHTML = '';
    chips.forEach(chip => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'suggestion-chip';
        button.innerHTML = `<span class="starter-icon" aria-hidden="true">${chip.icon}</span><span class="starter-copy"><strong>${esc(chip.title)}</strong><span>${esc(chip.sub)}</span></span>`;
        button.onclick = () => {
            if (busy)
                return;
            const input = $('inp');
            if (input.value.trim() && input.value !== chip.p) {
                toast('Clear your draft to use a different starter.');
            }
            else {
                if (user && !tempChat)
                    lastWelcomeStarter = { account: user, icon: chip.icon, prompt: chip.p };
                input.value = chip.p;
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            input.focus();
        };
        container.appendChild(button);
    });
    if (deck.length > chips.length) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'starter-refresh';
        more.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a9 9 0 0 1 15-5l3 3m0-6v6h-6M21 14a9 9 0 0 1-15 5l-3-3m0 6v-6h6"/></svg>More ideas';
        more.onclick = () => renderWelcomeSuggestions(true);
        container.append(more);
        if (shuffle)
            more.focus();
    }
}
function refreshWelcomeContext() {
    if (!document.body.classList.contains('on-welcome') || document.hidden)
        return;
    const input = $('inp');
    if (input && (input.value.trim() || document.activeElement === input || $('welcomeSuggestions')?.contains(document.activeElement)))
        return;
    setGreeting();
    renderWelcomeSuggestions();
}
let _welcomeClockTimer = 0;
if (typeof window !== 'undefined' && !_welcomeClockTimer) {
    _welcomeClockTimer = window.setInterval(refreshWelcomeContext, 60_000);
}
/* Soft cross-fade around a full message-list swap (opening a saved chat),
   so the switch glides instead of flashing. */
let chatSwitchAnimation;
function animateChatSwitch() {
    chatSwitchAnimation?.cancel();
    const thread = $('chat');
    if (document.body.classList.contains('reduce-motion') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches || !thread.animate)
        return;
    chatSwitchAnimation = thread.animate([{ opacity: .65, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}
function showChat() {
    setWorkspacePage('welcome');
    if (typeof updateProjectContextUI === 'function')
        updateProjectContextUI();
    const sourcesPanel = document.querySelector('#sourcesPanel[open]');
    sourcesPanel?.close();
    document.body.classList.remove('on-welcome');
    const welcome = $('welcome'), chat = $('chatWrap');
    if (welcome) {
        welcome.classList.add('gone');
        welcome.inert = true;
    }
    if (chat) {
        chat.classList.remove('gone');
        chat.inert = false;
    }
    restoreDraftText($('inp'));
    updateSendBtn();
}
/* ════════════════════════════════════════
   NEW CHAT
   ════════════════════════════════════════ */
function startNewChat(projectId = null) {
    if (busy) {
        toast('Wait for generation to finish.');
        return;
    }
    clearPendingReplyState();
    undoPendingSend();
    parkComposerAttachments();
    _modeLocked = false;
    chatId = null;
    chatMsgs = [];
    $('chat').innerHTML = '';
    activeBranch = null;
    activeProjectId = projectId && readProjectRecord(projectId) ? projectId : null;
    if (typeof updateProjectContextUI === 'function')
        updateProjectContextUI();
    showWelcome();
}
$('threadProfile').onclick = openProfile;
/* ════════════════════════════════════════
   HISTORY RENDER
   ════════════════════════════════════════ */
/* ════════════════════════════════════════
   CHAT FOLDERS
   ════════════════════════════════════════ */
function getFolders() { const d = store(); if (!Array.isArray(d.folders))
    d.folders = []; return d.folders; }
function folderName(id) { return (getFolders().find(f => f.id === id) || {}).name || ''; }
function renderFolderBar(folders) {
    const bar = $('folderBar');
    if (!bar)
        return;
    bar.innerHTML = '';
    const add = (label, id, del) => {
        const wrap = document.createElement('span');
        wrap.className = 'sb-folder-wrap';
        const chip = window.musaUiElement?.('button', 'sb-folder-chip') || document.createElement('button');
        chip.classList.add('sb-folder-chip');
        chip.classList.toggle('active', activeFolder === id);
        chip.setAttribute('aria-pressed', String(activeFolder === id));
        chip.textContent = label;
        if (id === null)
            chip.setAttribute('aria-label', 'All chats');
        chip.onclick = () => setActiveFolder(id);
        wrap.append(chip);
        if (del) {
            const remove = window.musaUiElement?.('button', 'sb-folder-remove') || document.createElement('button');
            remove.classList.add('sb-folder-remove');
            remove.textContent = '×';
            remove.setAttribute('aria-label', 'Delete folder ' + label);
            remove.onclick = () => deleteFolder(id);
            wrap.append(remove);
        }
        bar.append(wrap);
    };
    add('All', null, false);
    folders.forEach(f => add(f.name, f.id, true));
    const nb = document.createElement('button');
    nb.className = 'sb-folder-new';
    nb.title = 'New folder';
    nb.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    nb.onclick = () => createFolderPrompt();
    bar.appendChild(nb);
}
function setActiveFolder(id) {
    activeFolder = id;
    const lbl = $('histSectionLabel');
    if (lbl) {
        const title = lbl.querySelector('span');
        if (title)
            title.textContent = id === null ? 'Recent chats' : ('Folder · ' + folderName(id));
        else
            lbl.textContent = id === null ? 'Recent chats' : ('Folder · ' + folderName(id));
    }
    renderHistory();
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
