/* ════════════════════════════════════════
   RENDER MESSAGE
   ════════════════════════════════════════ */
/* msgIndex: the index of this message in the effective list (used for branch fork point)
   isShared: true when rendering a shared-root message in a branch view (dimmed, no retry/branch) */
function renderMsg(text, role, animate = true, imgDataUrl = null, msgTone = null, msgIndex = null, isShared = false, msgTs = null, msgModel = null, msgImage = null, msgSources, searchQueries) {
    const activeTone = msgTone || (role === 'ai' ? currentTone : null);
    const chat = $('chat');
    const row = document.createElement('div');
    row.className = 'msg ' + role + (isShared ? ' shared-root' : '');
    row.dataset.ts = msgTs || '';
    row.dataset.role = role;
    const isPinned = msgIndex !== null && !!(chatMsgs[msgIndex] && chatMsgs[msgIndex].pinned);
    if (isPinned)
        row.classList.add('pinned');
    /* Use the message's STORED timestamp when available so reloaded/re-rendered
       messages keep the time they were actually sent (not "now" on every refresh).
       Fall back to current time only for messages that have no stored ts. */
    const timeStr = msgTs
        ? new Date(msgTs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const modelTag = role === 'ai' ? `<span class="msg-model-tag">${esc(modelLabel(msgModel || selectedModel))}</span>` : '';
    /* Stored/synced messages can carry an unknown tone (old client, edited
       backup). Never let that throw and truncate the rest of the chat. */
    const toneDef = activeTone && TONES[activeTone];
    const toneTag = role === 'ai' && toneDef && activeTone !== 'default'
        ? `<span class="msg-tone-tag" style="background:${toneDef.color}33; color:${toneDef.color};">${toneDef.label}</span>`
        : '';
    /* Branch button — only shown on AI messages, only when on main thread (or not in a shared-root position) */
    const canBranch = role === 'ai' && !isShared && activeBranch === null && msgIndex !== null;
    const branchBtn = canBranch
        ? `<button class="msg-act act-branch" title="Branch from this message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>Branch</button>`
        : '';
    if (role === 'ai') {
        const isImage = !!(msgImage && msgImage.url);
        const docData = parseDocBlock(text);
        const isDoc = !!docData;
        /* A message that began the document wrapper but never finished it
           (aborted stream / malformed output) — show the cleaned body instead. */
        const docLike = !isDoc && (/\b\[DOCUMENT\]\b/i.test(text) || /\[END\s*DOCUMENT\]/i.test(text));
        if (isDoc)
            row.classList.add('msg-doc');
        /* Continue — only on the very latest text response, so it can append. */
        const canContinue = !isImage && !isDoc && !isShared && msgIndex !== null && msgIndex === chatMsgs.length - 1 && !isLikelyComplete(text);
        row.innerHTML = `
      <div class="msg-inner">
        <div class="ai-av"><svg viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg></div>
        <div class="msg-body">
          <div class="msg-meta"><span class="msg-name">Musa AI</span>${modelTag}${toneTag}<span class="msg-time">${timeStr}</span></div>
          <div class="msg-prose target${isImage ? ' is-image' : ''}"></div>
          <div class="mind-map-wrap"><canvas class="mm-canvas"></canvas></div>
          <div class="msg-actions">
            <button class="msg-act act-copy"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span class="copy-check" aria-hidden="true">✓</span><span class="copy-label">Copy</span></button>
            ${isShared ? '' : `<button class="msg-act act-regen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>Regenerate</button>`}
            ${canContinue ? `<button class="msg-act act-continue" title="Continue this response"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>Continue</button>` : ''}
            ${!(isImage || isDoc) || (!isShared && msgIndex !== null) || branchBtn ? `
            <details class="reply-more">
              <summary class="msg-act" aria-label="More reply actions" title="More reply actions">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
              </summary>
              <div class="reply-more-panel">
            ${(isImage || isDoc) ? '' : `<button class="msg-act act-speak"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>Speak</button>
            <button class="msg-act mm-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 9V3M12 21v-6M9 12H3M21 12h-6M18.36 5.64l-4.24 4.24M9.88 14.12l-4.24 4.24M18.36 18.36l-4.24-4.24M9.88 9.88l-4.24-4.24"/></svg>Mind Map</button>`}
            ${!isShared && msgIndex !== null ? `<button class="msg-act act-pin${isPinned ? ' active' : ''}">${ICON_PIN}${isPinned ? 'Unpin' : 'Pin'}</button>` : ''}
                ${branchBtn}
              </div>
            </details>` : ''}
          </div>
        </div>
      </div>`;
        const target = row.querySelector('.target');
        chat.appendChild(row);
        if (docData) {
            /* Render the document card immediately, no typing animation. */
            target.innerHTML = buildDocCard(docData);
            wireDocCard(target, docData);
        }
        else if (isImage) {
            target.innerHTML = buildImageCard(msgImage);
            wireImageCard(target, msgImage);
        }
        else if (docLike) {
            target.innerHTML = renderMarkdown(cleanPartialDoc(text));
            applyCode(target);
        }
        // @ts-ignore legacy classic-script port
        else if (animate) {
            typeText(target, text);
        }
        else {
            target.innerHTML = renderMarkdown(text);
            applyCode(target);
        }
        if (msgSources?.length)
            addSourcesButton(row, msgSources, searchQueries, msgTs);
        const q = s => row.querySelector(s);
        const btnCopy = q('.act-copy'), btnSpeak = q('.act-speak'), btnMM = q('.mm-btn'), btnPin = q('.act-pin');
        const btnRegen = isShared ? null : q('.act-regen');
        const btnBranch = canBranch ? q('.act-branch') : null;
        const btnContinue = canContinue ? q('.act-continue') : null;
        const more = row.querySelector('.reply-more');
        if (more) {
            const summary = more.querySelector('summary');
            more.addEventListener('focusout', e => {
                if (e.relatedTarget instanceof Node && !more.contains(e.relatedTarget))
                    more.open = false;
            });
            more.addEventListener('keydown', e => {
                if (e.key !== 'Escape' || !more.open)
                    return;
                e.stopPropagation();
                more.open = false;
                summary?.focus();
            });
            more.querySelector('.reply-more-panel').addEventListener('click', e => {
                if (!(e.target instanceof Element) || !e.target.closest('button'))
                    return;
                more.open = false;
                if (summary?.isConnected)
                    summary.focus();
            });
        }
        let copyTimer;
        if (btnCopy)
            btnCopy.onclick = async () => {
                const label = btnCopy.querySelector('.copy-label');
                try {
                    await navigator.clipboard.writeText(docData ? docData.content : (docLike ? cleanPartialDoc(text) : text));
                    clearTimeout(copyTimer);
                    btnCopy.classList.add('copied');
                    label.textContent = 'Copied';
                    toast('Copied!', 'ok');
                    copyTimer = setTimeout(() => {
                        btnCopy.classList.remove('copied');
                        label.textContent = 'Copy';
                    }, 1500);
                }
                catch {
                    toast('Could not copy this reply.', 'err');
                }
            };
        if (btnPin)
            btnPin.onclick = () => togglePin(msgIndex);
        if (btnContinue)
            btnContinue.onclick = () => continueMessage(msgIndex);
        if (btnSpeak)
            btnSpeak.onclick = () => speakText(text);
        if (btnMM)
            btnMM.onclick = async () => {
                const wrap = row.querySelector('.mind-map-wrap');
                if (wrap.classList.contains('on')) {
                    wrap.classList.remove('on');
                    btnMM.classList.remove('active');
                    return;
                }
                btnMM.classList.add('active');
                btnMM.innerHTML = `<div class="spin" style="margin-right:5px"></div>Generating…`;
                requestAnimationFrame(() => wrap.classList.add('on'));
                const concepts = await extractConceptsAI(text);
                btnMM.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 9V3M12 21v-6M9 12H3M21 12h-6M18.36 5.64l-4.24 4.24M9.88 14.12l-4.24 4.24M18.36 18.36l-4.24-4.24M9.88 9.88l-4.24-4.24"/></svg>Mind Map`;
                setTimeout(() => renderMindMap(wrap.querySelector('canvas'), concepts), 50);
            };
        if (btnRegen)
            btnRegen.onclick = () => {
                if (busy)
                    return;
                /* Image messages retry the image, not a text reply. */
                if (isImage && msgImage) {
                    const idx = msgIndex !== null ? msgIndex : chatMsgs.length - 1;
                    chatMsgs = chatMsgs.slice(0, idx);
                    row.remove();
                    saveChat().catch(e => devLog('saveChat failed: ' + (e && e.message || e), 'err'));
                    generateImage(msgImage.prompt, {
                        inputImage: msgImage.input,
                        quality: msgImage.quality,
                        kind: msgImage.kind,
                        label: msgImage.label,
                    });
                    return;
                }
                const lastUserIdx = chatMsgs.findLastIndex(m => m.role === 'user');
                if (lastUserIdx === -1)
                    return;
                const lastUser = chatMsgs[lastUserIdx];
                row.remove();
                /* Keep the user message so the regenerated reply still has the
                   original question (and image) as context. */
                chatMsgs = chatMsgs.slice(0, lastUserIdx + 1);
                callAI(lastUser.text, lastUser.img, true, lastUser.text);
            };
        if (btnBranch)
            btnBranch.onclick = () => {
                /* msgIndex is this AI message's index in chatMsgs (main thread) */
                const effectiveIndex = msgIndex !== null ? msgIndex : chatMsgs.length - 1;
                forkAfterMessage(effectiveIndex);
            };
        /* Reaction tray on AI messages */
        if (!isShared && msgIndex !== null && chatId) {
            attachReactionTray(row, reactionKey(chatId, chatMsgs[msgIndex], msgIndex), legacyReactionKey(chatId, msgIndex));
        }
    }
    else {
        let imgHtml = '';
        const safeImg = safeImgSrc(imgDataUrl);
        if (safeImg)
            imgHtml = `<img src="${safeImg}" style="max-width:240px;border-radius:10px;margin-bottom:8px;display:block;" alt="Attached image" />`;
        const canEdit = msgIndex !== null && activeBranch === null;
        const canOcr = !!safeImg;
        const userActs = (canEdit || canOcr || msgIndex !== null)
            ? `<div class="msg-actions">
          ${canEdit ? `<button class="msg-act act-edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Edit</button>
          <button class="msg-act act-copy-u"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy</button>` : ''}
          ${canOcr ? `<button class="msg-act act-ocr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>Read text</button>` : ''}
          ${msgIndex !== null ? `<button class="msg-act act-pin-u${isPinned ? ' active' : ''}">${ICON_PIN}${isPinned ? 'Unpin' : 'Pin'}</button>` : ''}
        </div>`
            : '';
        row.innerHTML = `
      <div class="msg-inner">
        <div class="msg-body">
          <div class="msg-prose">${imgHtml}${renderMarkdown(text)}</div>
          ${userActs}
        </div>
      </div>`;
        chat.appendChild(row);
        typesetMath(row.querySelector('.msg-prose'));
        /* Reaction tray on user messages too */
        if (msgIndex !== null && chatId) {
            attachReactionTray(row, reactionKey(chatId, chatMsgs[msgIndex], msgIndex), legacyReactionKey(chatId, msgIndex));
        }
        const editEl = row.querySelector('.act-edit');
        if (editEl)
            editEl.onclick = () => openEditMessage(msgIndex);
        const copyEl = row.querySelector('.act-copy-u');
        if (copyEl)
            copyEl.onclick = async () => { await navigator.clipboard.writeText(text).catch(() => { }); toast('Copied!', 'ok'); };
        const pinEl = row.querySelector('.act-pin-u');
        if (pinEl)
            pinEl.onclick = () => togglePin(msgIndex);
        const ocrEl = row.querySelector('.act-ocr');
        // @ts-ignore legacy classic-script port
        if (ocrEl)
            ocrEl.onclick = () => runOcr(imgDataUrl);
        scrollBot();
    }
    updatePinnedBar();
}
/* ════════════════════════════════════════
   PINNED MESSAGES
   ════════════════════════════════════════ */
function updatePinnedBar() {
    const bar = $('pinnedBar');
    if (!bar)
        return;
    const pins = chatMsgs.filter(m => m && m.pinned);
    const sig = String(pins.length);
    if (bar.dataset.pinnedSig === sig)
        return;
    bar.dataset.pinnedSig = sig;
    if (!pins.length) {
        bar.classList.remove('on');
        bar.innerHTML = '';
        return;
    }
    bar.classList.add('on');
    bar.innerHTML = `<span class="branch-label">${ICON_PIN} Pinned</span>`;
    const pill = document.createElement('div');
    pill.className = 'branch-pill';
    pill.innerHTML = `${ICON_PIN} ${pins.length} message${pins.length > 1 ? 's' : ''}`;
    pill.onclick = openPinnedModal;
    bar.appendChild(pill);
}
function togglePin(index) {
    const m = chatMsgs[index];
    if (!m)
        return;
    m.pinned = !m.pinned;
    document.querySelectorAll(`.msg[data-ts="${CSS.escape(m.ts || '')}"]`).forEach(r => {
        r.classList.toggle('pinned', !!m.pinned);
        const b = r.querySelector('.act-pin, .act-pin-u');
        if (b) {
            b.classList.toggle('active', !!m.pinned);
            b.lastChild.nodeValue = m.pinned ? 'Unpin' : 'Pin';
        }
    });
    updatePinnedBar();
    saveChat().catch(e => devLog('saveChat failed: ' + (e && e.message || e), 'err'));
    toast(m.pinned ? 'Pinned' : 'Unpinned', m.pinned ? 'ok' : undefined);
}
function snippetOf(text) {
    return String(text || '')
        .replace(/```[\s\S]*?```/g, ' [code] ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' [image] ')
        .replace(/[#*_>`~]/g, '')
        .replace(/\s+/g, ' ').trim().slice(0, 150) || '(no text)';
}
function openPinnedModal() {
    const pins = chatMsgs.map((m, i) => ({ m, i })).filter(x => x.m && x.m.pinned);
    if (!pins.length) {
        toast('No pinned messages');
        return;
    }
    const rows = pins.map(({ m, i }) => `
    <div class="pin-item" data-ts="${esc(m.ts || '')}" data-idx="${i}">
      <span class="pin-role ${m.role}">${m.role === 'user' ? 'You' : 'Musa AI'}</span>
      <span class="pin-snippet">${esc(snippetOf(m.text))}</span>
    </div>`).join('');
    openModal('Pinned messages', `<div class="pin-list">${rows}</div>`);
    $('modalBody').querySelectorAll('.pin-item').forEach(el => {
        el.onclick = () => { closeModal(); scrollToPinned(el.dataset.ts, +el.dataset.idx); };
    });
}
function scrollToPinned(ts, idx) {
    let row = ts ? $('chat').querySelector(`.msg[data-ts="${CSS.escape(ts)}"]`) : null;
    if (!row)
        row = $('chat').querySelectorAll('.msg')[idx];
    if (!row)
        return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.add('pin-flash');
    setTimeout(() => row.classList.remove('pin-flash'), 1600);
}
/* ════════════════════════════════════════
   CONTINUE A RESPONSE
   Asks the model to keep going from where it stopped and appends the new
   text to the same AI message (only offered on the latest response).
   ════════════════════════════════════════ */
/* Heuristic: does this reply look finished? Continue is only offered when it
   clearly stopped mid-flow (unclosed code fence, no terminal punctuation). */
function isLikelyComplete(text) {
    const raw = String(text || '').trim();
    if (!raw)
        return true;
    /* Odd number of code fences => an unfinished code block. */
    if (((raw.match(/```/g) || []).length) % 2 === 1)
        return false;
    /* A reply that ends on a closing fence is a finished code block. */
    if (/```\s*$/.test(raw))
        return true;
    if (/(\.\.\.|…)\s*$/.test(raw))
        return false;
    const t = raw.replace(/```\s*$/, '').trimEnd();
    if (!t)
        return true;
    const last = t.slice(-1);
    /* Clear sentence / expression terminators. */
    if (/[.!?)\]}"'”’»]/.test(last))
        return true;
    /* Clear signs it was cut mid-flow. */
    if (/[,;:\-*_>|(\[{]/.test(last))
        return false;
    /* Non-ASCII ending (emoji etc.) and short one-liners ("Yes", "42") read as done. */
    if (last.charCodeAt(0) > 127)
        return true;
    if (t.length < 40 && !t.includes('\n'))
        return true;
    /* A final list item or table row is usually complete without punctuation. */
    const lastLine = t.slice(t.lastIndexOf('\n') + 1).trim();
    if (/^([-*+]|\d+[.)]|#{1,6}\s|\|)/.test(lastLine))
        return true;
    /* Ends on a bare word/number with nothing after it: assume truncation. */
    return false;
}
async function continueMessage(index) {
    if (busy || window.__aiRunning) {
        toast('Please wait for the current response.');
        return;
    }
    const m = chatMsgs[index];
    if (!m || m.role !== 'ai')
        return;
    if (index !== chatMsgs.length - 1) {
        toast('You can only continue the latest response.');
        return;
    }
    const row = $('chat').querySelectorAll('.msg')[index];
    const prose = row ? row.querySelector('.msg-prose') : null;
    const btn = row ? row.querySelector('.act-continue') : null;
    window.__aiRunning = true;
    abortRequested = false;
    setBusy(true);
    if (btn) {
        btn.disabled = true;
        btn.classList.add('loading');
        btn.innerHTML = '<div class="spin" style="width:12px;height:12px"></div>Continuing…';
    }
    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const _signal = controller ? controller.signal : undefined;
    _stopSignal = () => { if (controller)
        try {
            controller.abort();
        }
        catch { } };
    try {
        const messages = [
            { role: 'system', content: buildSysPrompt() },
            ...chatMsgs.slice(0, index + 1).map(x => ({ role: x.role === 'user' ? 'user' : 'assistant', content: x.text })),
            { role: 'user', content: 'Continue your previous response from exactly where it stopped. Do not repeat anything you already wrote and do not add any preamble — just carry straight on.' },
        ];
        const res = await aiChat(messages, { model: selectedModel, signal: _signal, stream: true });
        let add = '';
        if (res && typeof res[Symbol.asyncIterator] === 'function') {
            for await (const part of res) {
                const t = part?.text;
                if (typeof t !== 'string' || !t)
                    continue;
                add += t;
                if (prose)
                    prose.innerHTML = renderMarkdown(m.text.replace(/\s+$/, '') + '\n\n' + add);
            }
        }
        else if (typeof res === 'string')
            add = res;
        else if (res?.message?.content)
            add = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
        else if (res?.text)
            add = res.text;
        add = (add || '').trim();
        if (!add) {
            toast('Nothing more to add.');
            return;
        }
        m.text = m.text.replace(/\s+$/, '') + '\n\n' + add;
        if (prose) {
            prose.innerHTML = renderMarkdown(m.text);
            applyCode(prose);
        }
        await saveChat();
        toast('Continued', 'ok');
    }
    catch (e) {
        if (!(e && e.name === 'AbortError')) {
            devLog('Continue failed: ' + (e && e.message || e), 'err');
            toast('Could not continue: ' + ((e && e.message) || 'error'));
        }
        if (prose) {
            prose.innerHTML = renderMarkdown(m.text);
            applyCode(prose);
        }
    }
    finally {
        _stopSignal = null;
        window.__aiRunning = false;
        setBusy(false);
        /* Response may now be finished — drop the button; otherwise restore it. */
        if (btn && btn.isConnected) {
            if (isLikelyComplete(m.text)) {
                btn.remove();
            }
            else {
                btn.disabled = false;
                btn.classList.remove('loading');
                btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>Continue';
            }
        }
    }
}
/* ════════════════════════════════════════
   EDIT & RESEND A MESSAGE
   Truncates the thread at the edited message and re-runs the send flow
   with the new text (reattaching the original image, if any).
   ════════════════════════════════════════ */
function openEditMessage(index) {
    if (busy) {
        toast('Wait for the current response to finish', 'err');
        return;
    }
    const msg = chatMsgs[index];
    if (!msg)
        return;
    openModal('Edit message', `
    <div class="edit-msg-wrap">
      ${safeImgSrc(msg.img) ? `<img class="edit-msg-img" src="${safeImgSrc(msg.img)}" alt="Attached image" />` : ''}
      <textarea id="editMsgArea" class="edit-msg-area" rows="4">${esc(msg.text)}</textarea>
      <div class="edit-msg-acts">
        <button class="edit-msg-cancel" id="editMsgCancel">Cancel</button>
        <button class="edit-msg-save" id="editMsgSave">Save &amp; resend</button>
      </div>
    </div>`);
    const area = $('editMsgArea');
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
    $('editMsgCancel').onclick = closeModal;
    $('editMsgSave').onclick = () => {
        const newText = area.value.trim();
        if (!newText) {
            toast('Message cannot be empty', 'err');
            return;
        }
        const img = msg.img || null;
        closeModal();
        applyEditAndResend(index, newText, img);
    };
}
function applyEditAndResend(index, text, img) {
    chatMsgs = chatMsgs.slice(0, index);
    $('chat').innerHTML = '';
    chatMsgs.forEach((m, i) => renderMsg(m.text, m.role, false, m.img, m.tone, i, false, m.ts || null, m.model || null, m.image || null, m.sources, m.searchQueries));
    if (typeof loadBranchesFromStore === 'function')
        loadBranchesFromStore();
    attachments = img ? [{ file: null, dataUrl: img, name: 'image.png' }] : [];
    renderAttachPreview();
    $('inp').value = text;
    autoResize($('inp'));
    updateSendBtn();
    doSend();
}
/* ════════════════════════════════════════
   AI CONCEPT EXTRACTION
   ════════════════════════════════════════ */
async function extractConceptsAI(text) {
    try {
        const res = await aiChat([
            { role: 'system', content: 'You are a concept extractor. Extract 5-7 key conceptual terms from the text. Return ONLY a JSON array of strings, e.g. ["Concept A","Concept B"].' },
            { role: 'user', content: text.substring(0, 1000) }
        ], { model: UTILITY_MODEL });
        let raw = typeof res === 'string' ? res : (res?.message?.content || res?.text || '[]');
        const match = raw.match(/\[[\s\S]*?\]/);
        raw = match ? match[0] : raw.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch (e) {
        devLog('Concept AI failed, using fallback', 'err');
        return [...new Set(text.match(/\b([A-Z][a-z]{4,}|[a-z]{7,})\b/g) || [])].slice(0, 6);
    }
}
