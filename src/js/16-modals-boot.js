/* ════════════════════════════════════════
   MODAL SYSTEM
   ════════════════════════════════════════ */
function openModal(title, bodyHtml, onClose = null) {
    /* A context menu or tools dropdown opened just before a keyboard-triggered
       modal would otherwise float above the backdrop and stay clickable. */
    try {
        closeCtx();
    }
    catch { }
    try {
        closeToolsMenu();
    }
    catch { }
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = bodyHtml;
    const ov = $('modalOverlay');
    if (ov._closeTimer) {
        clearTimeout(ov._closeTimer);
        ov._closeTimer = null;
    }
    ov.classList.remove('closing');
    ov.style.display = 'flex';
    ov._onClose = onClose || null;
    dialogOpen(ov);
}
function closeModal() {
    const ov = $('modalOverlay');
    if (ov.style.display === 'none' || ov.classList.contains('closing'))
        return;
    if (ov._onClose) {
        const fn = ov._onClose;
        ov._onClose = null;
        fn();
    }
    dialogClose(ov);
    const finish = () => {
        ov.classList.remove('closing');
        ov.style.display = 'none';
        $('modalBody').innerHTML = '';
    };
    if (prefersReducedMotion()) {
        finish();
        return;
    }
    ov.classList.add('closing');
    ov._closeTimer = setTimeout(() => { ov._closeTimer = null; finish(); }, 160);
}
$('modalClose').onclick = closeModal;
$('modalOverlay').onclick = e => { if (e.target === $('modalOverlay'))
    closeModal(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('modalOverlay').style.display !== 'none')
    closeModal(); });
/* NOTE: memory + custom-instructions editing lives in
   Settings → Personalization. The Tools menu keeps only unique tools. */
/* ════════════════════════════════════════
   FONT SIZE
   ════════════════════════════════════════ */
let _fontSize = parseInt(localStorage.getItem('musa_fontsize') || '15');
function applyFontSize(sz) {
    _fontSize = Math.max(12, Math.min(20, sz));
    document.documentElement.style.setProperty('--prose-size', _fontSize + 'px');
    // @ts-ignore legacy classic-script port
    document.querySelectorAll('.msg-prose').forEach(el => el.style.fontSize = _fontSize + 'px');
    // @ts-ignore legacy classic-script port
    localStorage.setItem('musa_fontsize', _fontSize);
}
applyFontSize(_fontSize);
function openFontModal() {
    openModal('Font Size', `<p style="font-size:13px;color:var(--text-2);margin-bottom:20px;">Adjust the chat message text size.</p>
    <div style="display:flex;align-items:center;gap:16px;margin-bottom:24px;">
      <button onclick="applyFontSize(_fontSize-1);document.getElementById('fsVal').textContent=_fontSize+'px';" style="width:36px;height:36px;background:var(--bg-3);border:1px solid var(--border-md);border-radius:50%;color:var(--text-0);font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;">−</button>
      <span id="fsVal" style="flex:1;text-align:center;font-size:22px;font-weight:700;">${_fontSize}px</span>
      <button onclick="applyFontSize(_fontSize+1);document.getElementById('fsVal').textContent=_fontSize+'px';" style="width:36px;height:36px;background:var(--bg-3);border:1px solid var(--border-md);border-radius:50%;color:var(--text-0);font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;">+</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      ${[12, 13, 14, 15, 16, 18].map(s => `<button onclick="applyFontSize(${s});document.getElementById('fsVal').textContent='${s}px';" style="flex:1;min-width:48px;background:var(--bg-3);border:1px solid var(--border-md);border-radius:var(--r-sm);padding:8px;font-size:13px;color:var(--text-0);cursor:pointer;">${s}px</button>`).join('')}
    </div>
    <button onclick="closeModal();toast('Font size saved!','ok');" style="width:100%;margin-top:16px;background:var(--accent);color:var(--bg-0);border:none;border-radius:var(--r-md);padding:11px;font-size:14px;font-weight:600;cursor:pointer;">Done</button>`);
    syncProfileUI();
}
/* ════════════════════════════════════════
   KEYBOARD SHORTCUTS MODAL
   ════════════════════════════════════════ */
$('sbShortcutsBtn').onclick = () => {
    closeSb();
    openShortcuts(); // one shared list — both entry points show the same bindings
};
/* ════════════════════════════════════════
   TIME CAPSULE MODAL
   ════════════════════════════════════════ */
function buildTimeCapsuleModal() {
    const pending = getCapsules();
    const pendingHtml = pending.length ? `
    <div style="margin-bottom:18px;">
      <div style="font-size:11px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px;">Pending Capsules (${pending.length})</div>
      <div id="tcCountdownContainer">
      ${pending.map(c => {
        const pct = capsuleProgress(c);
        const delivDate = capsuleDeliveryDate(c);
        const preview = c.text.length > 52 ? c.text.slice(0, 52) + '…' : c.text;
        return `<div class="tc-pending-item" data-capsule-id="${esc(String(c.id))}">
          <div class="tc-pending-top">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--amber)" stroke-width="2"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <span class="tc-pending-text" title="${esc(c.text)}">${esc(preview)}</span>
            <span class="tc-pending-time">${capsuleCountdown(c)}</span>
            <button type="button" class="tc-del-btn" aria-label="Cancel capsule" title="Cancel capsule">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="tc-progress-track">
            <div class="tc-progress-fill" style="width:${pct}%"></div>
          </div>
          <div class="tc-delivery-date">Scheduled for ${delivDate}</div>
          <button type="button" class="tc-open-btn" ${Date.now() < Number(c.deliverAt) ? 'hidden' : ''}>Open capsule</button>
        </div>`;
    }).join('')}
      </div>
    </div>` : '';
    return `<p class="tc-help">Your capsule will be ready to open here at the scheduled time.</p>${pendingHtml}
    <div style="font-size:11px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px;">New Capsule</div>
    <textarea id="tcArea" aria-label="Message to your future self" style="width:100%;height:110px;background:var(--bg-3);border:1px solid var(--border-md);border-radius:var(--r-md);padding:12px;color:var(--text-0);font-size:14px;resize:none;outline:none;margin-bottom:12px;font-family:var(--font);" placeholder="Write a message to your future self…"></textarea>
    <div style="margin-bottom:6px;">
      <label for="tcDelay" style="font-size:11px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.07em;display:block;margin-bottom:6px;">Ready in</label>
      <select id="tcDelay" style="width:100%;background:var(--bg-3);border:1px solid var(--border-md);color:var(--text-0);padding:9px 12px;border-radius:var(--r-sm);outline:none;font-size:14px;" onchange="window._updateTcPreview()">
        <option value="30000">30 seconds (test)</option>
        <option value="1800000">30 minutes</option>
        <option value="3600000">1 hour</option>
        <option value="86400000" selected>1 day</option>
        <option value="259200000">3 days</option>
        <option value="604800000">1 week</option>
        <option value="1209600000">2 weeks</option>
        <option value="2592000000">1 month</option>
        <option value="7776000000">3 months</option>
        <option value="15552000000">6 months</option>
        <option value="31536000000">1 year</option>
        <option value="94608000000">3 years</option>
      </select>
    </div>
    <div id="tcDeliveryPreview" style="font-size:11px;color:var(--text-3);margin-bottom:14px;padding:0 2px;"></div>
    <button id="tcSealBtn" style="width:100%;background:var(--accent);color:var(--bg-0);border:none;border-radius:var(--r-md);padding:12px;font-size:14px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
      Seal Capsule
    </button>`;
}
$('sbTimeCapsuleBtn').onclick = () => {
    closeSb();
    openModal('Time Capsule', buildTimeCapsuleModal());
    _wireCapsuleModal();
};
function _wireCapsuleModal() {
    document.getElementById('tcCountdownContainer')?.querySelectorAll('[data-capsule-id]').forEach(row => {
        const id = row.dataset.capsuleId;
        row.querySelector('.tc-open-btn').onclick = () => openReadyCapsule(id);
        row.querySelector('.tc-del-btn').onclick = () => {
            setCapsules(getCapsules().filter(c => String(c.id) !== id));
            checkCapsules();
            $('modalBody').innerHTML = buildTimeCapsuleModal();
            _wireCapsuleModal();
            $('tcArea')?.focus();
        };
    });
    /* Delivery date preview */
    window._updateTcPreview = function () {
        const sel = document.getElementById('tcDelay');
        const prev = document.getElementById('tcDeliveryPreview');
        if (!sel || !prev)
            return;
        const delay = parseInt(sel.value);
        const deliverAt = new Date(Date.now() + delay);
        prev.textContent = 'Delivers: ' + deliverAt.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };
    window._updateTcPreview();
    const sealBtn = document.getElementById('tcSealBtn');
    if (!sealBtn)
        return;
    sealBtn.onclick = () => {
        const text = document.getElementById('tcArea').value.trim();
        const delay = parseInt(document.getElementById('tcDelay').value);
        if (!text) {
            toast('Write something first!', 'err');
            return;
        }
        const now = Date.now();
        const caps = getCapsules();
        caps.push({ id: now, text, createdAt: now, deliverAt: now + delay });
        setCapsules(caps);
        const deliverAt = new Date(now + delay);
        const delivLabel = deliverAt.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        toast('Capsule sealed! Arrives ' + delivLabel, 'ok');
        closeModal();
    };
}
;
/* ════════════════════════════════════════
   CLEAR ALL CHATS
   ════════════════════════════════════════ */
/* NOTE: delete-all lives in Settings → Data controls → Danger zone. */
/* ════════════════════════════════════════
   ON-SCREEN KEYBOARD AWARENESS
   Size the app to the VISIBLE viewport so the composer's bottom edge rides
   along with the soft keyboard (WhatsApp-style) instead of hiding behind it.
   visualViewport is the only thing that reports the keyboard across iOS and
   Android, so we drive a --app-h variable from it on every change.
   ════════════════════════════════════════ */
(function setupKeyboardAwareViewport() {
    const vv = window.visualViewport;
    if (!vv)
        return;
    const root = document.documentElement;
    const body = document.body;
    const field = $('inp');
    const composer = $('inputBox');
    const thread = $('chat');
    const mobile = matchMedia('(max-width: 767px) and (pointer: coarse)');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    let pendingTimer = 0;
    let restingHeight = window.innerHeight;
    let keyboardOpen = false;
    let previousViewportBottom = window.innerHeight;
    let composerOwnedKeyboard = false;
    let swipeDismissed = false;
    let composerSettle;
    let composerEngaged = false;
    let bottomAnchor = null;
    let drag = null;
    let dismissProgress = 0;
    const clearDismissPreview = () => {
        drag = null;
        dismissProgress = 0;
        composer.classList.remove('keyboard-dragging');
        composer.style.removeProperty('--dismiss-progress');
    };
    const inChat = () => $('main').dataset.page === 'welcome' && !body.classList.contains('on-welcome');
    const captureAnchor = () => {
        if (keyboardOpen)
            return;
        bottomAnchor = inChat() && thread.scrollHeight - thread.scrollTop - thread.clientHeight <= 6
            ? { chat: chatId, branch: activeBranch }
            : null;
    };
    const holdBottom = () => {
        if (bottomAnchor && (keyboardOpen || pendingTimer) && inChat() &&
            bottomAnchor.chat === chatId && bottomAnchor.branch === activeBranch) {
            thread.scrollTop = thread.scrollHeight;
        }
    };
    const clearPending = () => {
        window.clearTimeout(pendingTimer);
        pendingTimer = 0;
        body.classList.remove('kb-pending');
    };
    const prepareKeyboard = () => {
        if (!mobile.matches || keyboardOpen)
            return;
        composerSettle?.cancel();
        composerEngaged = true;
        restingHeight = Math.max(window.innerHeight, vv.height);
        clearPending();
        body.classList.add('kb-pending');
        pendingTimer = window.setTimeout(clearPending, 500);
    };
    const apply = () => {
        raf = 0;
        if (Math.abs(vv.scale - 1) > .01)
            return;
        const viewportHeight = Math.round(vv.height);
        const viewportTop = mobile.matches ? Math.round(vv.offsetTop) : 0;
        const viewportBottom = viewportTop + viewportHeight;
        root.style.setProperty('--app-h', viewportHeight + 'px');
        root.style.setProperty('--app-top', viewportTop + 'px');
        body.classList.toggle('composer-keyboard-aware', mobile.matches);
        if (!keyboardOpen && !pendingTimer && !composerEngaged)
            restingHeight = window.innerHeight;
        const inset = Math.max(0, Math.max(restingHeight, window.innerHeight) - vv.height);
        const wasOpen = keyboardOpen;
        keyboardOpen = mobile.matches && (wasOpen ? inset > 28 : inset >= 80);
        body.classList.toggle('kb-open', keyboardOpen);
        if (keyboardOpen) {
            const preview = !!(drag || swipeDismissed) && !motion.matches && !body.classList.contains('reduce-motion');
            composer.classList.toggle('keyboard-dragging', preview);
            if (preview) {
                composer.style.setProperty('--dismiss-progress', String(dismissProgress));
            }
            else {
                composer.style.removeProperty('--dismiss-progress');
            }
            if (document.activeElement === field)
                composerOwnedKeyboard = true;
            body.classList.remove('kb-dismissed');
            clearPending();
        }
        if (wasOpen && !keyboardOpen) {
            // Some browsers report only the final frame of the native keyboard animation.
            // Smooth that last layout step for a chat swipe.
            const step = viewportBottom - previousViewportBottom;
            if (swipeDismissed && step > 40 && inChat() && !motion.matches && !body.classList.contains('reduce-motion')) {
                composerSettle?.cancel();
                composerSettle = composer.animate([{ translate: '0 -' + step + 'px' }, { translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.2,.75,.25,1)' });
            }
            const active = document.activeElement;
            body.classList.toggle('kb-dismissed', mobile.matches && composerOwnedKeyboard && !swipeDismissed && (active === field || active === body));
            closeSlashMenu();
            bottomAnchor = null;
            composerEngaged = false;
            composerOwnedKeyboard = false;
            swipeDismissed = false;
            clearDismissPreview();
        }
        if (!mobile.matches)
            body.classList.remove('kb-dismissed');
        previousViewportBottom = viewportBottom;
    };
    const schedule = () => { if (!raf)
        raf = requestAnimationFrame(apply); };
    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', () => {
        restingHeight = window.innerHeight;
        bottomAnchor = null;
        schedule();
    });
    mobile.addEventListener('change', schedule);
    field.addEventListener('touchstart', event => {
        if (mobile.matches && event.touches.length === 1)
            captureAnchor();
    }, { capture: true, passive: true });
    field.addEventListener('focus', () => {
        if (!mobile.matches)
            return;
        if (keyboardOpen) {
            composerOwnedKeyboard = true;
            return;
        }
        if (!composer.classList.contains('opening'))
            captureAnchor();
        prepareKeyboard();
    });
    field.addEventListener('click', () => {
        if (pendingTimer || keyboardOpen || document.activeElement !== field)
            return;
        prepareKeyboard();
    });
    field.addEventListener('blur', () => {
        clearPending();
        if (!keyboardOpen) {
            bottomAnchor = null;
            composerEngaged = false;
        }
    });
    document.addEventListener('focusin', event => {
        if (event.target instanceof HTMLElement && event.target !== field &&
            event.target.matches('input, textarea, select, [contenteditable="true"]')) {
            body.classList.remove('kb-dismissed');
            composerOwnedKeyboard = false;
        }
    });
    // Keep focus during incidental taps in the thread so the OS keyboard stays open.
    $('main').addEventListener('mousedown', event => {
        if (!keyboardOpen || document.activeElement !== field || !(event.target instanceof Element))
            return;
        if (!event.target.closest('button, a, input, textarea, select, label, summary, [contenteditable], [tabindex]:not(#chat), [role="button"], .input-zone')) {
            event.preventDefault();
        }
    });
    // Follow viewport and composer size changes only while the latest message was in view.
    let threadHeight = thread.clientHeight;
    new ResizeObserver(() => {
        const height = thread.clientHeight;
        if (height < threadHeight)
            holdBottom();
        threadHeight = height;
    }).observe(thread);
    const interactiveContent = 'button, a, input, textarea, [role="button"], [contenteditable], pre, .diagram-canvas, .mind-map-wrap';
    thread.addEventListener('touchstart', event => {
        bottomAnchor = null;
        if (!swipeDismissed)
            clearDismissPreview();
        if (swipeDismissed || !keyboardOpen || document.activeElement !== field || event.touches.length !== 1 ||
            !(event.target instanceof Element) || event.target.closest(interactiveContent))
            return;
        const touch = event.touches[0];
        drag = { id: touch.identifier, x: touch.clientX, y: touch.clientY, lastY: touch.clientY, at: event.timeStamp, speed: 0, readyAt: null };
    }, { passive: true });
    thread.addEventListener('touchmove', event => {
        if (!drag)
            return;
        const touch = event.touches[0];
        if (event.touches.length !== 1 || touch.identifier !== drag.id) {
            clearDismissPreview();
            return;
        }
        const distance = touch.clientY - drag.y;
        if (distance < -12 || Math.abs(touch.clientX - drag.x) > Math.max(16, distance)) {
            clearDismissPreview();
            return;
        }
        const delta = touch.clientY - drag.lastY;
        const elapsed = Math.max(8, event.timeStamp - drag.at);
        drag.speed = drag.speed * .35 + (delta / elapsed) * .65;
        drag.lastY = touch.clientY;
        drag.at = event.timeStamp;
        dismissProgress = Math.min(1, Math.max(0, (distance - 8) / 92));
        schedule();
        // Let the scroll stay under the finger once the gesture is recognized.
        // A deliberate reversal can still cancel before release.
        if (drag.readyAt !== null) {
            drag.readyAt = Math.max(drag.readyAt, distance);
            if (distance < drag.readyAt - 24)
                drag.readyAt = null;
        }
        else if (delta > 0 && distance >= Math.max(34, 106 - Math.max(0, drag.speed) * 72)) {
            drag.readyAt = distance;
        }
    }, { passive: true });
    thread.addEventListener('touchend', () => {
        const shouldDismiss = drag && drag.readyAt !== null && keyboardOpen && document.activeElement === field;
        drag = null;
        if (shouldDismiss) {
            swipeDismissed = true;
            schedule();
            field.blur();
        }
        else {
            clearDismissPreview();
        }
    }, { passive: true });
    thread.addEventListener('touchcancel', clearDismissPreview, { passive: true });
    thread.addEventListener('wheel', () => { bottomAnchor = null; }, { passive: true });
    apply();
})();
/* ════════════════════════════════════════
   BOOT
   ════════════════════════════════════════ */
boot();
/* Give icon-only controls an accessible name from their tooltip. */
ensureAccessibleNames();
setInterval(checkCapsules, 10000);
/* Live countdown ticker: update capsule countdowns every second */
setInterval(updateCapsuleCountdowns, 1000);
/* Usage meter reset-time string: update every minute */
setInterval(renderUsageMeter, 60000);
/* Rate limit chip countdown: update every 30 seconds */
setInterval(updateRateLimitChip, 30000);
/* Keep the wide editor linked to the active draft. */
function expandComposer() {
    if (busy)
        return;
    const input = $('inp');
    const owner = chatId;
    openModal('Edit message', '<textarea class="expanded-draft" aria-label="Message draft"></textarea><button type="button" class="msg-act" id="saveExpandedDraft">Done</button>');
    const editor = document.querySelector('.expanded-draft');
    const toolbar = document.createElement('div');
    toolbar.className = 'draft-toolbar';
    editor.before(toolbar);
    const attach = document.createElement('button');
    attach.type = 'button';
    attach.className = 'msg-act';
    attach.textContent = 'Attach file';
    attach.onclick = () => $('fileInput').click();
    toolbar.append(attach);
    const preview = document.createElement('div');
    preview.id = 'expandedAttachPreview';
    preview.className = 'attachment-preview';
    editor.after(preview);
    renderAttachmentList(preview);
    for (const [label, marker] of [['Bold', '**'], ['Italic', '*'], ['Code', '`']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'msg-act';
        button.textContent = label;
        button.onclick = () => {
            const start = editor.selectionStart, end = editor.selectionEnd;
            editor.setRangeText(marker + editor.value.slice(start, end) + marker, start, end);
            editor.focus();
            editor.setSelectionRange(start + marker.length, end + marker.length);
            editor.dispatchEvent(new Event('input'));
        };
        toolbar.append(button);
    }
    const count = document.createElement('small');
    toolbar.append(count);
    const updateCount = () => {
        const words = editor.value.match(/\S+/g)?.length || 0;
        count.textContent = words + (words === 1 ? ' word' : ' words');
    };
    editor.value = input.value;
    updateCount();
    editor.onkeydown = event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            closeModal();
        }
    };
    editor.oninput = () => {
        updateCount();
        if (owner !== chatId)
            return;
        input.value = editor.value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    $('saveExpandedDraft').onclick = closeModal;
    editor.focus();
}
$('expandComposerBtn').onclick = expandComposer;
function openCommandSearch() {
    const composer = $('inp');
    function insert(text) {
        composer.setRangeText(text, composer.selectionStart, composer.selectionEnd, 'end');
        composer.dispatchEvent(new Event('input', { bubbles: true }));
        composer.focus();
    }
    const prompts = getSetting('commandPrompts', []);
    const saved = Array.isArray(prompts) ? prompts.filter(p => typeof p === 'string') : [];
    const models = aiConfigured() ? aiProviderModels(getAIConfig().provider) : _models;
    const actions = [
        { label: 'New chat', keys: 'conversation', run: startNewChat },
        { label: 'Search chats', keys: 'history messages', run: () => openGlobalSearch() },
        { label: 'Settings', keys: 'appearance theme accent density', run: openProfile },
        { label: 'Personalization', keys: 'memory instructions', run: () => openCommandSettings('personal') },
        { label: 'Connections', keys: 'provider model api nvidia puter', run: () => openCommandSettings('connection') },
        { label: 'Data controls', keys: 'export import backup storage', run: () => openCommandSettings('data') },
        { label: 'Gallery', keys: 'images', run: openGallery },
        { label: 'Choose model', keys: 'models selector', run: openModelDrop },
        { label: 'Keyboard shortcuts', keys: 'keys help', run: openShortcuts },
        { label: 'Expand composer', keys: 'write draft editor', run: expandComposer },
        { label: 'Save current draft as prompt', keys: 'save template', run: () => {
                const value = composer.value.trim();
                if (!value || tempChat) {
                    toast('Write a draft in a regular chat first.');
                    return;
                }
                setSetting('commandPrompts', [...new Set([value, ...saved])]);
                toast('Prompt saved');
            } },
    ];
    const entries = [
        ...actions.map(action => ({ ...action, kind: 'Action' })),
        ...store().chats.map(chat => ({ label: String(chat.title || 'Untitled chat'), keys: 'conversation', kind: 'Chat', run: () => openSavedChat(chat.id) })),
        ...saved.map(value => ({ label: value.slice(0, 80), keys: value.toLowerCase(), kind: 'Saved prompt', run: () => insert(value) })),
        ...activeToolList().map(tool => ({ label: tool.label, keys: tool.name + ' ' + tool.description.toLowerCase(), kind: 'Tool', run: () => insert('Use ' + tool.label + ' to ') })),
        ...models.map(m => ({ label: String(m.name || m.id), keys: String(m.id).toLowerCase(), kind: 'Model', run: () => {
                if (aiConfigured())
                    setAIConfig({ ...getAIConfig(), model: m.id });
                applyModelUI(m.id);
                setSetting('model', m.id);
            } })),
    ];
    if (window.musaUiMountCommand) {
        let dispose = () => { };
        openModal('Command search', '<div id="musaCommandHost"></div>', () => dispose());
        dispose = window.musaUiMountCommand($('musaCommandHost'), entries, entry => {
            closeModal();
            entry.run();
        });
        return;
    }
    openModal('Command search', '<div class="gs-input-row"><input id="commandQuery" aria-label="Search chats, models, prompts, and tools" placeholder="Search chats, models, prompts, tools…" autocomplete="off"></div><div id="commandResults" class="command-results"></div>');
    const input = $('commandQuery'), results = $('commandResults');
    function update() {
        const terms = input.value.toLowerCase().trim().split(/\s+/);
        results.replaceChildren();
        const ranked = entries.map(action => {
            const name = action.label.toLowerCase();
            let score = 0;
            for (const term of terms) {
                if (!term)
                    continue;
                if (name.startsWith(term))
                    score += 12;
                else if (name.includes(term))
                    score += 8;
                else if (action.keys.includes(term))
                    score += 4;
                else {
                    let matched = 0;
                    for (const char of name)
                        if (char === term[matched])
                            matched++;
                    if (matched !== term.length)
                        return { action, score: -1 };
                    score++;
                }
            }
            return { action, score };
        }).filter(item => item.score >= 0).sort((a, b) => b.score - a.score);
        for (const { action } of ranked.slice(0, 40)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'msg-act';
            button.textContent = action.label;
            const kind = document.createElement('small');
            kind.textContent = action.kind;
            button.append(kind);
            button.onclick = () => { closeModal(); action.run(); };
            results.append(button);
        }
        if (!results.childElementCount)
            results.textContent = 'No matching actions or chats.';
    }
    input.oninput = update;
    input.onkeydown = event => {
        if (event.isComposing)
            return;
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            results.querySelector('button')?.focus();
            return;
        }
        if (event.key !== 'Enter')
            return;
        event.preventDefault();
        results.querySelector('button')?.click();
    };
    results.onkeydown = event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key))
            return;
        event.preventDefault();
        const button = document.activeElement;
        const next = event.key === 'ArrowUp' ? button.previousElementSibling || input : button.nextElementSibling;
        next?.focus();
    };
    update();
    input.focus();
}
$('desktopCommandBtn').onclick = openCommandSearch;
$('desktopSettingsBtn').onclick = openProfile;
function openCommandSettings(page) {
    openProfile();
    document.querySelector('#profNav [data-page="' + page + '"]')?.click();
    $('pg-' + page)?.scrollIntoView({ block: 'start' });
}
$('commandSearchBtn').onclick = openCommandSearch;
