/* ════════════════════════════════════════
   VISION — OCR (read text from an image)
   ════════════════════════════════════════ */
let _ocrSeq = 0;
async function runOcr(imgDataUrl, sourceMessageText) {
    if (!imgDataUrl) {
        toast('No image to read.');
        return;
    }
    if (!window.puter || typeof puter.ai?.img2txt !== 'function') {
        toast('OCR is unavailable right now.');
        return;
    }
    const seq = ++_ocrSeq;
    /* Closing the loading modal invalidates this request so its late result
       cannot pop up and steal focus later. */
    openModal('Read image text', '<div class="ocr-loading"><div class="spin"></div>Reading the image…</div>', () => { _ocrSeq++; });
    try {
        const out = await puter.ai.img2txt(imgDataUrl);
        if (seq !== _ocrSeq)
            return;
        const txt = (typeof out === 'string' ? out : (out && (out.text || out.message || out.toString()))) || '';
        openModal('Extracted text', `
      <div class="ocr-box">
        <textarea id="ocrText" class="ocr-text" readonly spellcheck="false"></textarea>
        <div class="share-actions"><button class="share-btn" id="ocrCopyBtn">Copy text</button></div>
      </div>`);
        const ta = $('ocrText');
        if (ta)
            ta.value = txt.trim() || '(no readable text found)';
        const btn = $('ocrCopyBtn');
        if (btn)
            btn.onclick = async () => { await navigator.clipboard.writeText(txt.trim()).catch(() => { }); toast('Copied!', 'ok'); };
    }
    catch (e) {
        if (seq !== _ocrSeq)
            return;
        devLog('OCR failed: ' + e.message, 'err');
        openModal('Read image text', `<p class="share-note">Couldn't read that image: ${esc(e.message)}</p>`);
    }
}
/* ════════════════════════════════════════
   SHARE CHAT VIA LINK
   Builds a static, read-only HTML snapshot, stores it in the user's
   Puter drive and hands back a long-lived signed URL.
   ════════════════════════════════════════ */
async function shareChat(id) {
    const account = user;
    const chat = store().chats.find(c => c.id === id);
    if (!chat)
        return;
    if (chat.sharePath && chat.shareUrl) {
        openShareModal(chat.title, chat.shareUrl, id);
        return;
    }
    if (!window.puter || typeof puter.fs?.write !== 'function') {
        toast('Sharing needs Puter — sign in again.');
        return;
    }
    toast('Creating share link…');
    const mdToHtml = t => {
        try {
            return renderMarkdown(t);
        }
        catch {
            return esc(t).replace(/\n/g, '<br>');
        }
    };
    const msgs = (chat.msgs || []).map(m => {
        const who = m.role === 'user' ? 'You' : 'Musa AI';
        let body = mdToHtml(m.text);
        if (m.image && m.image.url && /^https?:/i.test(m.image.url)) {
            body += `<img class="sh-img" src="${esc(m.image.url)}" alt="">`;
        }
        return `<div class="sh-msg ${m.role}"><div class="sh-who">${who}</div><div class="sh-body">${body}</div></div>`;
    }).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(chat.title)}</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0b0d10;color:#e6e8eb;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
header{position:sticky;top:0;backdrop-filter:blur(8px);background:rgba(11,13,16,.82);border-bottom:1px solid #23272e;padding:16px 20px}
header h1{margin:0;font-size:17px;font-weight:700}
header .sub{color:#8b929c;font-size:12px;margin-top:2px}
main{max-width:760px;margin:0 auto;padding:24px 20px 64px}
.sh-msg{margin:0 0 18px;display:flex;flex-direction:column;gap:6px}
.sh-msg.user{align-items:flex-end}
.sh-who{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#8b929c;font-weight:700}
.sh-msg.user .sh-who{color:#7aa2ff}
.sh-body{background:#15181d;border:1px solid #23272e;border-radius:12px;padding:12px 15px;max-width:100%;overflow-wrap:anywhere}
.sh-msg.user .sh-body{background:#1b2130;border-color:#2b3550}
.sh-body pre{background:#0b0d10;padding:12px;border-radius:8px;overflow:auto}
.sh-body code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.sh-body img,.sh-img{max-width:100%;border-radius:10px;margin-top:8px}
.sh-body a{color:#7aa2ff}
footer{text-align:center;color:#6b727c;font-size:12px;padding:28px 20px;border-top:1px solid #23272e}
</style></head>
<body>
<header><h1>${esc(chat.title)}</h1><div class="sub">Shared from Musa AI · read-only</div></header>
<main>${msgs || '<p style="color:#8b929c">This conversation is empty.</p>'}</main>
<footer>Musa AI</footer>
</body></html>`;
    try {
        const blob = new Blob([html], { type: 'text/html' });
        const key = 'share_' + projectCreateId();
        const path = `musa-ai/shares/${key}.html`;
        await puter.fs.write(path, blob, { createMissingParents: true });
        let url;
        try {
            url = await puter.fs.getReadURL(path, '365d');
            if (!url)
                throw new Error('A share link could not be created.');
        }
        catch (error) {
            await Promise.resolve(puter.fs.delete?.(path)).catch(() => { });
            throw error;
        }
        const dd = store();
        const cc = dd.chats.find(x => x.id === id);
        if (account !== user || !cc || cc.sharePath) {
            if (account === user) {
                await puter.fs.delete?.(path);
                if (cc?.sharePath && cc.shareUrl)
                    openShareModal(cc.title, cc.shareUrl, id);
            }
            return;
        }
        cc.shareUrl = url;
        cc.sharePath = path;
        cc.updatedAt = Date.now();
        save(dd);
        openShareModal(chat.title, url, id);
    }
    catch (e) {
        devLog('Share failed: ' + e.message, 'err');
        toast('Share failed: ' + e.message);
    }
}
async function revokeChatShare(id) {
    const account = user;
    const chat = store().chats.find(item => item.id === id);
    const path = chat?.sharePath;
    if (!path)
        return;
    if (!/^musa-ai\/shares\/share_[a-zA-Z0-9_-]+\.html$/.test(path) || typeof window.puter?.fs?.delete !== 'function') {
        throw new Error('Could not revoke this share link.');
    }
    await puter.fs.delete(path);
    if (account !== user)
        return;
    const data = store();
    const latest = data.chats.find(item => item.id === id);
    if (latest?.sharePath === path) {
        delete latest.sharePath;
        delete latest.shareUrl;
        latest.updatedAt = Date.now();
        save(data);
    }
}
function openShareModal(title, url, id) {
    openModal('Share chat', `
    <div class="share-box">
      <p class="share-note">Anyone with this link can view a read-only copy of “${esc(title)}”. The link stays valid for 365 days.</p>
      <input type="text" id="shareUrlInput" readonly value="${esc(url)}">
      <div class="share-actions">
        <button class="share-btn" id="shareCopyBtn">Copy link</button>
        <button class="share-btn ghost" id="shareOpenBtn">Open</button>
        <button class="share-btn ghost" id="shareRevokeBtn">Revoke link</button>
      </div>
    </div>`);
    $('shareCopyBtn').onclick = async () => {
        try {
            await navigator.clipboard.writeText(url);
            toast('Link copied!', 'ok');
        }
        catch {
            $('shareUrlInput').select();
            toast('Select and copy the link manually.', 'warn');
        }
    };
    $('shareOpenBtn').onclick = () => window.open(url, '_blank', 'noopener');
    $('shareRevokeBtn').onclick = async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await revokeChatShare(id);
            if (button.isConnected)
                closeModal();
            toast('Share link revoked', 'ok');
        }
        catch (error) {
            button.disabled = false;
            toast(error?.message || 'Could not revoke the link.', 'err');
        }
    };
}
/* ════════════════════════════════════════
   GLOBAL SEARCH (all chats, message-level)
   ════════════════════════════════════════ */
function highlightSnippet(text, q) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s)
        return '(no text)';
    let pos = q ? s.toLowerCase().indexOf(q) : -1;
    if (pos < 0)
        pos = 0;
    const start = Math.max(0, pos - 60);
    const chunk = s.slice(start, start + 200);
    const match = q ? chunk.toLowerCase().indexOf(q) : -1;
    const html = match === -1 ? esc(chunk) :
        esc(chunk.slice(0, match)) + '<mark>' + esc(chunk.slice(match, match + q.length)) + '</mark>' + esc(chunk.slice(match + q.length));
    return (start > 0 ? '…' : '') + html + (start + 200 < s.length ? '…' : '');
}
function savedThreads(chat) {
    const forks = Array.isArray(chat.branches) ? chat.branches : [];
    return [
        { branch: null, messages: chat.msgs || [] },
        ...forks.filter(branch => branch?.id && Array.isArray(branch.msgs)).map(branch => ({ branch, messages: branch.msgs })),
    ];
}
function renderGlobalSearch(q, projectId = null, chats = store().chats) {
    const box = $('gsResults');
    if (!box)
        return;
    q = q.trim().toLowerCase().replace(/\s+/g, ' ');
    const role = $('gsRole')?.value;
    const after = $('gsAfter')?.value;
    const since = after ? new Date(after + 'T00:00:00').getTime() : 0;
    const recent = !q && !role && !after;
    const matches = text => typeof text === 'string' && text.toLowerCase().replace(/\s+/g, ' ').includes(q);
    const results = [];
    for (const c of chats) {
        if (projectId && c.projectId !== projectId)
            continue;
        const time = new Date(c.updatedAt || c.ts || 0).getTime() || 0;
        if (recent || (!role && q && matches(c.title) && time >= since)) {
            results.push({ c, time, i: -1, branch: null, m: null });
        }
        if (recent)
            continue;
        for (const { branch, messages } of savedThreads(c)) {
            messages.forEach((m, i) => {
                if (!m?.text || (role && m.role !== role) || !matches(m.text))
                    return;
                const stamp = new Date(m.ts || time).getTime() || 0;
                if (stamp >= since)
                    results.push({ c, time: stamp, i, branch, m });
            });
        }
    }
    results.sort((a, b) => Number(!!a.m) - Number(!!b.m) || b.time - a.time);
    const count = $('gsCount');
    if (count)
        count.textContent = recent ? 'Recent chats' : results.length + (results.length === 1 ? ' result' : ' results');
    box.replaceChildren();
    box.scrollTop = 0;
    if (!results.length) {
        box.innerHTML = recent
            ? '<div class="gs-empty">Your saved conversations will appear here.</div>'
            : '<div class="gs-empty"><strong>No matches found</strong><span>Try fewer words or change the filters.</span></div>';
        return;
    }
    let cursor = 0;
    const appendPage = () => {
        const start = cursor;
        const page = results.slice(cursor, cursor + (recent ? 8 : 25));
        cursor += page.length;
        for (const { c, m, i, branch, time } of page) {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'gs-item';
            const title = (c.title || 'Untitled') + (branch ? ' · ' + branch.name : '');
            const icon = c.pinned ? 'M9 3h6v6l3 4v2H6v-2l3-4zM12 15v6' : 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2z';
            item.innerHTML = `<span class="gs-item-top">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>
        <span class="gs-chat">${m ? esc(title) : highlightSnippet(title, q)}</span>
        <span class="gs-time">${time ? esc(relativeTime(time)) : ''}</span></span>`;
            if (m)
                item.insertAdjacentHTML('beforeend', `<span class="gs-snippet"><strong>${m.role === 'user' ? 'You' : 'Musa AI'}</strong> · ${highlightSnippet(m.text, q)}</span>`);
            item.onclick = () => {
                if (typeof busy !== 'undefined' && busy) {
                    toast('Wait for the reply to finish before switching chats.');
                    return;
                }
                closeModal();
                if (m)
                    openChatAtMessage(c.id, i, branch?.id);
                else
                    openSavedChat(c.id);
            };
            box.append(item);
        }
        if (start)
            box.children[start]?.focus();
        if (cursor < results.length) {
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'gs-more';
            more.textContent = 'Show more';
            more.onclick = () => { more.remove(); appendPage(); };
            box.append(more);
        }
    };
    appendPage();
}
function openGlobalSearch(initial = '', projectId = null) {
    openModal(projectId ? 'Search project chats' : 'Search all chats', `
    <div class="gs-wrap">
      <div class="workspace-search gs-input-row" role="search" aria-label="Search all chats">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="search" id="gsInput" aria-label="Search titles and messages" placeholder="Search titles and messages…" value="${esc(initial)}" autocomplete="off">
        <button type="button" class="search-clear" aria-label="Clear search" ${initial ? '' : 'hidden'}>×</button>
      </div>
      <div class="search-refine"><select id="gsRole" aria-label="Filter by speaker"><option value="">Everyone</option><option value="user">You</option><option value="ai">Musa AI</option></select><label>Since <input type="date" id="gsAfter"></label></div>
      <div class="gs-summary"><span class="gs-count" id="gsCount" role="status"></span><button type="button" id="gsReset" hidden>Reset filters</button></div>
      <div class="gs-results" id="gsResults"></div>
    </div>`);
    const source = $('gsInput');
    if (!source)
        return;
    let group = source.closest('.gs-input-row');
    const enhanced = window.musaUiSearch?.(source);
    if (enhanced) {
        enhanced.classList.add('gs-input-row');
        group.replaceWith(enhanced);
        group = enhanced;
    }
    const inp = group.querySelector('input');
    inp.autocomplete = 'off';
    // Read local storage once per search session, never once per keystroke.
    const chats = store().chats.filter(chat => !projectId || chat.projectId === projectId);
    const clear = group.querySelector('.search-clear');
    const reset = $('gsReset');
    const results = $('gsResults');
    let timer;
    const render = () => {
        clearTimeout(timer);
        timer = undefined;
        if (!inp.isConnected)
            return;
        reset.hidden = !$('gsRole').value && !$('gsAfter').value;
        clear.hidden = !inp.value;
        renderGlobalSearch(inp.value, projectId, chats);
    };
    for (const id of ['gsRole', 'gsAfter'])
        $(id).onchange = render;
    reset.onclick = () => {
        $('gsRole').value = $('gsAfter').value = '';
        render();
        inp.focus();
    };
    inp.oninput = () => {
        clear.hidden = !inp.value;
        clearTimeout(timer);
        timer = setTimeout(render, 100);
    };
    clear.onclick = () => { inp.value = ''; render(); inp.focus(); };
    inp.onkeydown = event => {
        if (event.isComposing || !['Enter', 'ArrowDown'].includes(event.key))
            return;
        event.preventDefault();
        if (timer !== undefined)
            render();
        const first = results.querySelector('.gs-item');
        if (event.key === 'Enter')
            first?.click();
        else
            first?.focus();
    };
    results.onkeydown = event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key))
            return;
        event.preventDefault();
        const target = event.target;
        if (event.key === 'ArrowUp')
            (target.previousElementSibling || inp).focus();
        else
            target.nextElementSibling?.focus();
    };
    render();
    inp.focus();
}
/* Open a specific chat and flash the matching message. */
function openChatAtMessage(cid, idx, branchId) {
    const opened = openSavedChat(cid, branchId);
    if (!opened)
        return;
    renderHistory();
    requestAnimationFrame(() => {
        if (chatId !== cid || activeBranch !== (branchId || null))
            return;
        const rows = $('chat').querySelectorAll('.msg');
        const row = rows[opened.prefixLength + idx];
        if (row) {
            row.scrollIntoView({ block: 'center' });
            row.classList.add('pin-flash');
            setTimeout(() => row.classList.remove('pin-flash'), 1800);
        }
        else {
            $('chat').scrollTop = $('chat').scrollHeight;
        }
    });
}
/* Bucket a chat by age for the sidebar's date sections. */
function chatGroup(c) {
    if (c.pinned)
        return 'Pinned';
    return 'Chats';
}
/* ── Temporary: a live-only section ──────────────────────────────────────────
   Temporary conversations are never persisted, so the sidebar can't read them
   back from anywhere. Instead the running session gets its own group built
   straight from chatMsgs on every render: no id, no timestamp, nothing that
   could outlive a reload. Turn the app off and both the chat and this row are
   gone, which is exactly the promise. */
function tempSessionTitle() {
    const first = (chatMsgs || []).find(m => m && m.role === 'user' && m.text);
    return first ? titleText(first.text) : 'Temporary chat';
}
function tempHistoryRow(title) {
    const msgs = chatMsgs || [];
    const count = msgs.length;
    const started = (msgs[0] && msgs[0].ts) || null;
    const el = document.createElement('div');
    el.className = 'sb-item temp active';
    el.title = 'Temporary chat';
    el.innerHTML = `
    <span class="sb-item-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.1a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.1a2 2 0 0 0 .6 1.4L12 12l4.4-4.4A2 2 0 0 0 17 6.1V2"/></svg>
    </span>
    <div class="sb-titles">
      <div class="sb-title">${esc(title)}</div>
      <div class="sb-meta">
        <span>${count ? relativeTime(started) : 'not started'}</span>
        ${count ? '<span>' + count + ' msgs</span>' : ''}
      </div>
    </div>`;
    /* It is always the session you are already in — the row just takes you back. */
    el.onclick = () => { showChat(); closeSb(); };
    return el;
}
function tempGroupHeader() {
    const h = document.createElement('div');
    h.className = 'sb-group sb-group-temp';
    /* Just a quiet label, like any other sidebar section. No badges, no hint,
       no amber treatment — the home screen and header never reveal the mode. */
    h.innerHTML = `
    <span class="sb-temp-label">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.1a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.1a2 2 0 0 0 .6 1.4L12 12l4.4-4.4A2 2 0 0 0 17 6.1V2"/></svg>
      Temporary
    </span>`;
    return h;
}
/* Re-render the unfiltered recent-chat list. */
function refreshHistory() { renderHistory(); }
function showEmptyHistory(list, message) {
    const empty = window.musaUiElement?.('empty', 'sb-empty') || document.createElement('div');
    empty.classList.add('sb-empty');
    empty.setAttribute('role', 'status');
    empty.textContent = message;
    list.replaceChildren(empty);
}
function renderHistory() {
    const d = store();
    const list = $('histList');
    if (!list)
        return;
    renderFolderBar(Array.isArray(d.folders) ? d.folders : []);
    /* The Temporary group sits above everything else while a session is running,
       and survives search — it is a special area, not a saved conversation. */
    const tempEl = tempChat ? tempHistoryRow(tempSessionTitle()) : null;
    if (!user) {
        list.innerHTML = '';
        if (tempEl) {
            list.appendChild(tempGroupHeader());
            list.appendChild(tempEl);
        }
        return;
    }
    if (!d.chats.length && !tempEl) {
        showEmptyHistory(list, 'Your conversations will appear here.');
        return;
    }
    let sorted = [...d.chats].sort((a, b) => {
        if (a.pinned && !b.pinned)
            return -1;
        if (!a.pinned && b.pinned)
            return 1;
        // @ts-ignore legacy classic-script port
        return new Date(b.ts) - new Date(a.ts);
    });
    if (activeFolder !== null)
        sorted = sorted.filter(c => (c.folder || null) === activeFolder);
    if (!sorted.length && !tempEl) {
        showEmptyHistory(list, 'This folder is empty.');
        return;
    }
    list.innerHTML = '';
    if (tempEl) {
        list.appendChild(tempGroupHeader());
        list.appendChild(tempEl);
    }
    let lastGroup = '';
    sorted.forEach(c => {
        const group = chatGroup(c);
        if (group !== lastGroup) {
            const h = document.createElement('div');
            h.className = 'sb-group';
            h.textContent = group;
            list.appendChild(h);
            lastGroup = group;
        }
        const el = document.createElement('div');
        el.className = 'sb-item' + (c.id === chatId ? ' active' : '') + (c.pinned ? ' pinned' : '');
        el.dataset.id = c.id;
        el.title = c.title;
        const msgCount = c.msgs ? c.msgs.length : 0;
        /* A chat's mode is stamped at creation; untagged/legacy chats count as norm.
           Only non-default modes get a tag — "Everyday" is the norm and the noise
           isn't worth it on every row. */
        const chatMode = ['norm', 'dev', 'root'].includes(c.mode) ? c.mode : 'norm';
        const modeTag = chatMode === 'norm'
            ? ''
            : `<span class="sb-mode-tag ${chatMode}">${esc(chatMode === 'dev' ? 'Developer' : 'Research')}</span>`;
        const localTag = (c.msgs || []).some(m => m && (m.local || (m.model && isLocalModel(m.model))))
            ? '<span class="sb-mode-tag local">Offline</span>'
            : '';
        el.innerHTML = `
      <span class="sb-item-icon">${c.pinned
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>'
            : '<span class="sb-item-av">' + esc(titleText(c.title).charAt(0).toUpperCase()) + '</span>'}</span>
      <div class="sb-titles">
        <div class="sb-title">${esc(titleText(c.title))}</div>
        <div class="sb-meta"><span>${relativeTime(c.ts)}</span>${msgCount ? '<span>' + msgCount + ' msgs</span>' : ''}${modeTag}${localTag}</div>
      </div>`;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-haspopup', 'menu');
        el.setAttribute('aria-keyshortcuts', 'Shift+F10');
        if (c.id === chatId)
            el.setAttribute('aria-current', 'true');
        wireChatRowMenu(el, c);
        list.appendChild(el);
    });
}
const savedScroll = new Map();
$('chat').addEventListener('scroll', () => {
    if (chatId && !tempChat)
        savedScroll.set(JSON.stringify([user, chatId, activeBranch]), $('chat').scrollTop);
}, { passive: true });
function openSavedChat(id, branchId) {
    if (busy) {
        toast('Please wait for the current response to finish.');
        return;
    }
    const chat = store().chats.find(item => item.id === id);
    if (!chat) {
        refreshHistory();
        toast('This conversation is no longer available.');
        return;
    }
    const branch = branchId ? savedThreads(chat).find(item => item.branch?.id === branchId)?.branch : null;
    if (branchId && !branch) {
        toast('This branch is no longer available.');
        return;
    }
    if (tempChat)
        setTempChat(false);
    undoPendingSend();
    if (chatId !== id || activeBranch !== (branchId || null))
        clearPendingReplyState();
    if (chatId !== id || activeBranch !== (branchId || null))
        parkComposerAttachments();
    chatId = chat.id;
    activeProjectId = chat.projectId || null;
    activeBranch = branch?.id || null;
    chatMsgs = [...(chat.msgs || [])];
    const chatMode = ['norm', 'dev', 'root'].includes(chat.mode) ? chat.mode : 'norm';
    applyMode(chatMode, { resetChat: false, persist: false, remember: false, lock: true });
    if (branch)
        rebuildChatForBranch(branch);
    else
        rebuildChatFromMsgs(chatMsgs, null);
    const thread = $('chat');
    const wasInChat = !$('chatWrap').classList.contains('gone') && $('main').dataset.page === 'welcome';
    showChat();
    thread.scrollTop = savedScroll.get(JSON.stringify([user, id, activeBranch])) ?? thread.scrollHeight;
    if (wasInChat)
        animateChatSwitch();
    document.querySelectorAll('.sb-item[data-id]').forEach(row => {
        const current = row.dataset.id === id;
        row.classList.toggle('active', current);
        if (current)
            row.setAttribute('aria-current', 'true');
        else
            row.removeAttribute('aria-current');
    });
    loadBranchesFromStore();
    closeSb();
    return { prefixLength: branch ? Math.max(0, Math.min((chat.msgs || []).length, Number(branch.forkIndex) + 1)) : 0 };
}
/* Refresh the open conversation after a remote sync without disturbing its draft. */
function renderActiveChat() {
    if (tempChat || !chatId || busy)
        return;
    const c = store().chats.find(x => x.id === chatId);
    if (!c) {
        clearComposerAttachments();
        saveDraftText('');
        startNewChat();
        return;
    }
    const thread = $('chat');
    const top = thread.scrollTop;
    const atEnd = !_userScrolled && thread.scrollHeight - thread.clientHeight - top <= 4;
    if (activeBranch !== null) {
        // In branch view: reload branch data from store and rebuild
        const br = (c.branches || []).find(b => b.id === activeBranch);
        if (br) {
            const saved = JSON.stringify(br.msgs);
            const current = JSON.stringify(chatMsgs);
            if (saved !== current) {
                rebuildChatForBranch(br);
                thread.scrollTop = atEnd ? thread.scrollHeight : top;
            }
            loadBranchesFromStore();
            return;
        }
        openSavedChat(c.id);
        return;
    }
    // Main thread
    const msgs = c.msgs || [];
    /* Our in-memory thread can run ahead of the saved store — e.g. a freshly
       generated image that is painted instantly but only persisted to the cloud
       a moment later. If the store is just a prefix of what's on screen, keep the
       richer local copy instead of wiping the message that's still in flight. */
    if (msgs.length <= chatMsgs.length && msgs.every((m, i) => JSON.stringify(m) === JSON.stringify(chatMsgs[i])))
        return;
    chatMsgs = [...msgs];
    thread.innerHTML = '';
    renderSavedMessages(msgs);
    updatePinnedBar();
    if (typeof loadBranchesFromStore === 'function')
        loadBranchesFromStore();
    thread.scrollTop = atEnd ? thread.scrollHeight : top;
}
/* ════════════════════════════════════════
   CONTEXT MENU
   ════════════════════════════════════════ */
const ctx = $('ctxMenu');
function wireChatRowMenu(row, chat) {
    let timer;
    let start;
    let held = false;
    function cancelHold() {
        clearTimeout(timer);
        start = undefined;
    }
    row.addEventListener('pointerdown', event => {
        held = false;
        cancelHold();
        if (event.pointerType !== 'touch' || !event.isPrimary || event.target instanceof HTMLInputElement)
            return;
        start = event;
        timer = setTimeout(() => {
            if (row.isConnected)
                row.dispatchEvent(new MouseEvent('contextmenu', {
                    bubbles: true, cancelable: true, button: 2, clientX: event.clientX, clientY: event.clientY,
                }));
        }, 500);
    });
    row.addEventListener('pointermove', event => {
        if (start && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 10)
            cancelHold();
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
        row.addEventListener(type, cancelHold);
    row.addEventListener('contextmenu', event => {
        if (event.target instanceof HTMLInputElement)
            return;
        event.preventDefault();
        event.stopPropagation();
        const alreadyHeld = held && event.clientX !== 0 && event.clientY !== 0;
        const touchContext = !!start || (event instanceof PointerEvent && event.pointerType === 'touch');
        if (touchContext)
            held = true;
        cancelHold();
        if (alreadyHeld)
            return;
        closeToolsMenu();
        if (!touchContext && window.musaUiOpenContext) {
            closeCtx();
            const items = Array.from(ctx.querySelectorAll('.ctx-opt')).map(item => ({
                id: item.id, label: item.id === 'ctxPin' ? (chat.pinned ? 'Unpin chat' : 'Pin chat') : item.textContent.trim(),
            }));
            window.musaUiOpenContext(event, items, id => { ctxTarget = chat.id; $(id)?.click(); });
        }
        else {
            openCtx(event, chat.id);
        }
    });
    row.addEventListener('click', event => {
        if (held) {
            held = false;
            event.stopPropagation();
            return;
        }
        if (!(event.target instanceof HTMLInputElement))
            openSavedChat(chat.id);
    });
    row.addEventListener('keydown', event => {
        if (event.target !== row)
            return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openSavedChat(chat.id);
        }
        else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault();
            held = false;
            const bounds = row.getBoundingClientRect();
            row.dispatchEvent(new MouseEvent('contextmenu', {
                bubbles: true, cancelable: true, clientX: bounds.left + 12, clientY: bounds.bottom - 4,
            }));
            ctx.querySelector('.ctx-opt')?.focus();
        }
    });
}
function openCtx(event, id) {
    ctxTarget = id;
    ctx.classList.add('on');
    const left = Math.max(8, Math.min(event.clientX, window.innerWidth - ctx.offsetWidth - 8));
    const top = Math.max(8, Math.min(event.clientY, window.innerHeight - ctx.offsetHeight - 8));
    ctx.style.left = left + 'px';
    ctx.style.top = top + 'px';
}
function closeCtx() { ctx.classList.remove('on'); ctxTarget = null; }
document.addEventListener('click', e => { if (e.target instanceof Node && !ctx.contains(e.target))
    closeCtx(); });
document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !ctx.classList.contains('on'))
        return;
    if (ctxTarget && ctx.contains(document.activeElement)) {
        document.querySelector(`.sb-item[data-id="${CSS.escape(ctxTarget)}"]`)?.focus();
    }
    closeCtx();
});
function toggleChatPin(id) {
    const data = store();
    const chat = data.chats.find(item => item.id === id);
    if (!chat)
        return;
    chat.pinned = !chat.pinned;
    save(data);
    renderHistory();
}
$('ctxPin').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (id)
        toggleChatPin(id);
};
$('ctxRename').onclick = () => {
    const id = ctxTarget; /* save BEFORE closeCtx nullifies ctxTarget */
    closeCtx();
    if (!id)
        return;
    const item = document.querySelector(`.sb-item[data-id="${id}"]`);
    if (!item)
        return;
    const titleEl = item.querySelector('.sb-title'), old = titleEl.textContent;
    const inp = document.createElement('input');
    inp.className = 'sb-rename-input';
    inp.value = old;
    titleEl.replaceWith(inp);
    inp.focus();
    inp.select();
    function commit() {
        const nv = inp.value.trim() || old;
        const d = store(), idx = d.chats.findIndex(c => c.id === id);
        if (idx !== -1) {
            d.chats[idx].title = nv;
            d.chats[idx].updatedAt = Date.now();
            save(d);
        }
        renderHistory();
    }
    inp.onblur = commit;
    inp.onkeydown = e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            inp.blur();
        }
        if (e.key === 'Escape') {
            e.stopPropagation();
            inp.value = old;
            inp.blur();
        }
    };
};
$('ctxDuplicate').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (!id)
        return;
    const d = store();
    const src = d.chats.find(c => c.id === id);
    if (!src) {
        toast('Chat no longer exists.', 'err');
        return;
    }
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = String(Date.now()) + Math.random().toString(36).slice(2, 5);
    copy.title = (src.title || 'Chat') + ' (copy)';
    copy.pinned = false;
    delete copy.sharePath;
    delete copy.shareUrl;
    copy.ts = new Date().toISOString();
    copy.updatedAt = Date.now();
    d.chats.unshift(copy);
    save(d);
    renderHistory();
    toast('Chat duplicated', 'ok');
};
$('ctxMove').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (!id)
        return;
    openFolderPicker(id);
};
$('ctxMoveProject').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (id)
        openProjectPicker(id);
};
$('ctxShare').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (!id)
        return;
    shareChat(id);
};
function chatMarkdown(chat, level) {
    const title = '#'.repeat(level);
    let markdown = `${title} ${chat.title}\n\n`;
    for (const { branch, messages } of savedThreads(chat)) {
        if (branch)
            markdown += `${title}# ${branch.name} (from message ${Number(branch.forkIndex) + 1})\n\n`;
        for (const message of messages) {
            markdown += `**${message.role === 'user' ? 'You' : 'Musa AI'}:** ${message.text}\n\n`;
        }
    }
    return markdown;
}
function exportChat(id) {
    const d = store(), chat = d.chats.find(c => c.id === id);
    if (!chat)
        return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([chatMarkdown(chat, 1)], { type: 'text/markdown' }));
    a.download = chat.title.replace(/\s+/g, '_') + '.md';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Chat exported!', 'ok');
}
$('ctxExport').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (id)
        exportChat(id);
};
function confirmChatDeletion(id) {
    const account = user;
    const chat = store().chats.find(item => item.id === id);
    if (!chat)
        return;
    if (busy && chatId === id) {
        toast('Wait for the current reply to finish.', 'warn');
        return;
    }
    const suffix = chat.sharePath ? ' Its managed share link will also be revoked.' : '';
    openModal('Delete chat?', `<p>Delete “${esc(chat.title || 'Untitled chat')}” from your devices?${suffix}</p>
    <div class="share-actions"><button type="button" class="share-btn ghost" id="chatDeleteCancel">Cancel</button><button type="button" class="share-btn" id="chatDeleteConfirm">Delete chat</button></div>`);
    $('chatDeleteCancel').onclick = closeModal;
    $('chatDeleteConfirm').onclick = async (event) => {
        if (busy && chatId === id) {
            toast('Wait for the current reply to finish.', 'warn');
            return;
        }
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await revokeChatShare(id);
            if (account !== user)
                return;
            if (button.isConnected)
                closeModal();
            doDelete(id);
        }
        catch {
            button.disabled = false;
            toast('The share link could not be revoked. The chat was kept.', 'err');
        }
    };
}
$('ctxDelete').onclick = () => {
    const id = ctxTarget;
    closeCtx();
    if (id)
        confirmChatDeletion(id);
};
function doDelete(id) {
    for (const key of draftAttachments.keys()) {
        if (JSON.parse(key.replace('musa_draft_', ''))[1] === id)
            draftAttachments.delete(key);
    }
    if (chatId === id) {
        clearComposerAttachments();
        saveDraftText('');
    }
    tombstoneChat(id); // marks deleted everywhere + pushes to cloud
    if (chatId === id)
        startNewChat();
    renderHistory();
    devLog('Deleted chat ' + id);
}
/* ════════════════════════════════════════
   PROFILE MENU — the sidebar row opens the profile/settings modal
   ════════════════════════════════════════ */
const profileRowEl = $('profileRow');
if (profileRowEl)
    profileRowEl.onclick = e => { e.stopPropagation(); closeSb(); openProfile(); };
/* ════════════════════════════════════════
   WORKSPACE NAVIGATION
   ════════════════════════════════════════ */
// Phone navigation stays available on every workspace page.
$('phoneHome').onclick = () => {
    if ($('main').dataset.page === 'welcome')
        $('navHome').click();
    else
        returnFromWorkspace();
};
$('phoneProjects').onclick = () => $('navProjects').click();
$('phoneMore').onclick = $('sbToolsBtn').onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    closeToolsMenu();
    closeSb();
    showScreen('moreScreen');
};
function closeToolsMenu() {
    const menu = $('toolsSection'), btn = $('sbToolsBtn');
    if (!menu || !btn)
        return;
    menu.classList.remove('on');
    btn.classList.remove('open');
}
$('toolsSection').addEventListener('click', e => { if (e.target.closest('.pm-item'))
    closeToolsMenu(); });
document.addEventListener('click', e => {
    const menu = $('toolsSection'), btn = $('sbToolsBtn');
    if (!menu || !btn || !menu.classList.contains('on'))
        return;
    if (!btn.contains(e.target) && !menu.contains(e.target))
        closeToolsMenu();
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape')
        closeToolsMenu();
});
$('profSignOut').onclick = () => { if (closeProfile())
    signOutUser(); };
let signingOut = false;
async function signOutUser() {
    if (!user || signingOut)
        return;
    if ((attachments.length || (tempChat && $('inp').value.trim()) || busy) &&
        !confirm('Sign out? Temporary drafts, attachments and unfinished replies may be lost.'))
        return;
    signingOut = true;
    undoPendingSend();
    stopLiveSync();
    try {
        await sessionCheck((async () => {
            await puter.auth.signOut();
            if (await puter.auth.isSignedIn())
                throw new Error('Still signed in');
        })());
    }
    catch {
        signingOut = false;
        startLiveSync();
        toast('Sign-out could not be confirmed. Check your connection and retry.', 'err');
        return;
    }
    try {
        localStorage.removeItem('musa_user_id');
    }
    catch { }
    leaveAccount();
}
// Discard per-account in-memory state, including editor contents and open dialogs.
function leaveAccount() {
    stopLiveSync();
    undoPendingSend();
    signingOut = true;
    document.body.inert = true;
    document.body.style.visibility = 'hidden';
    window.location.reload();
}
window.addEventListener('storage', event => {
    if (user && event.key === 'musa_user_id' && event.newValue !== user)
        leaveAccount();
});
$('profExportAll').onclick = () => {
    const d = store();
    if (!d.chats.length) {
        toast('No chats to export');
        return;
    }
    let md = '# Musa AI — All Conversations\n\n';
    d.chats.forEach(c => {
        md += chatMarkdown(c, 2);
        md += '---\n\n';
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = 'musa_all_chats.md';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('All chats exported!', 'ok');
};
$('profExportJson').onclick = () => {
    if (downloadBackup())
        toast('Full backup downloaded', 'ok');
    refreshStorageUsage();
};
$('profImportJson').onclick = () => $('importFile').click();
$('importFile').onchange = async (e) => {
    const input = e.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file)
        return;
    if (file.size > 50 * 1024 * 1024) {
        toast('Backup is too large (limit 50 MB)', 'err');
        return;
    }
    try {
        const data = parseBackup(await file.text());
        const ok = confirm(`Merge ${data.chats.length} chats, ${data.folders.length} folders, and ${data.projects.length} projects? Newer copies are kept.`);
        if (!ok)
            return;
        const res = applyBackup(data);
        renderHistory();
        loadBranchesFromStore();
        renderActiveChat();
        refreshStorageUsage();
        toast(`Imported ${res.chats} chats and restored ${res.projects} projects${res.skippedProjects ? ` · ${res.skippedProjects} projects skipped` : ''}.`, 'ok');
    }
    catch (err) {
        toast(err && err.message ? err.message : 'Import failed', 'err');
    }
};
