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
   Commit a single workspace frame from the visible viewport and, on Chromium,
   the docked keyboard's geometry. Composer motion only controls its own size.
   ════════════════════════════════════════ */
(function setupKeyboardAwareViewport() {
    const vv = window.visualViewport;
    const keyboard = navigator.virtualKeyboard;
    const root = document.documentElement;
    const body = document.body;
    const field = $('inp');
    const composer = $('inputBox');
    const thread = $('chat');
    const mobile = matchMedia('(max-width: 767px) and (pointer: coarse)');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const originalOverlay = keyboard?.overlaysContent ?? false;
    const editable = 'textarea, select, input:not([type]), input:is([type="text"], [type="search"], [type="email"], [type="password"], [type="tel"], [type="url"], [type="number"]), [contenteditable]:not([contenteditable="false"])';
    let raf = 0;
    let pendingTimer = 0;
    let restingBottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight);
    let appliedTop = NaN;
    let appliedHeight = NaN;
    let keyboardOpen = false;
    let composerOwnedKeyboard = false;
    let swipeDismissed = false;
    let bottomAnchor = null;
    let drag = null;
    let collapsedByScroll = false;
    let visualProgress = 0;
    let previewFrame = 0;
    const inChat = () => $('main').dataset.page === 'welcome' && !body.classList.contains('on-welcome');
    const canCollapse = () => !field.value && !attachments.length &&
        !composer.querySelector('#micBtn:is(.listening, .transcribing), #toneDrop.on, .musa-composer-tools-trigger[aria-expanded="true"]');
    const reduceMotion = () => motion.matches || body.classList.contains('reduce-motion');
    const writeProgress = (progress) => {
        visualProgress = progress;
        composer.style.setProperty('--dismiss-progress', String(progress));
    };
    const driveProgress = window.musaComposerProgress?.(writeProgress) ??
        ((progress, _immediate, done) => { writeProgress(progress); done?.(); });
    const setExpanded = () => {
        drag = null;
        cancelAnimationFrame(previewFrame);
        previewFrame = 0;
        collapsedByScroll = false;
        driveProgress(0, true);
        composer.classList.remove('keyboard-adapting');
        composer.style.removeProperty('--dismiss-progress');
    };
    const preview = () => {
        previewFrame = 0;
        if (!drag || !canCollapse() || reduceMotion())
            return;
        composer.classList.add('keyboard-adapting');
        const direction = drag.distance >= 0 ? 1 : -1;
        const travel = direction * Math.max(0, Math.abs(drag.distance) - 8) / 88;
        driveProgress(Math.max(0, Math.min(1, drag.origin + travel)), true);
    };
    const settle = (collapse) => {
        cancelAnimationFrame(previewFrame);
        previewFrame = 0;
        const eligible = canCollapse();
        const target = collapse && eligible ? 1 : 0;
        collapsedByScroll = target === 1;
        body.classList.toggle('kb-dismissed', target === 0);
        if (eligible)
            composer.classList.add('keyboard-adapting');
        driveProgress(target, reduceMotion() || !eligible, () => {
            if (target === 0 || !keyboardOpen) {
                composer.classList.remove('keyboard-adapting');
                composer.style.removeProperty('--dismiss-progress');
            }
        });
    };
    const captureAnchor = () => {
        if (keyboardOpen)
            return;
        bottomAnchor = inChat() && thread.scrollHeight - thread.scrollTop - thread.clientHeight <= 6
            ? { chat: chatId, branch: activeBranch, top: thread.scrollTop }
            : null;
    };
    const releaseBottomIfMoved = () => {
        if (bottomAnchor && thread.scrollTop < bottomAnchor.top - 2 &&
            thread.scrollHeight - thread.scrollTop - thread.clientHeight > 6)
            bottomAnchor = null;
    };
    const holdBottom = () => {
        releaseBottomIfMoved();
        if (bottomAnchor && (keyboardOpen || pendingTimer) && inChat() &&
            bottomAnchor.chat === chatId && bottomAnchor.branch === activeBranch) {
            thread.scrollTop = thread.scrollHeight;
            bottomAnchor.top = thread.scrollTop;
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
        setExpanded();
        body.classList.remove('kb-dismissed');
        clearPending();
        body.classList.add('kb-pending');
        pendingTimer = window.setTimeout(clearPending, 500);
    };
    const apply = () => {
        raf = 0;
        const native = window.musaAndroidKeyboard;
        if (!native && vv && Math.abs(vv.scale - 1) > .01)
            return;
        const enabled = !!native || mobile.matches;
        const viewportTop = enabled && !native ? vv?.offsetTop ?? 0 : 0;
        const viewportHeight = native ? Math.max(1, window.innerHeight - native.overlap) : vv?.height ?? window.innerHeight;
        const active = document.activeElement;
        const editing = !!active?.closest(editable);
        if (!keyboardOpen && !pendingTimer && !editing && !keyboard?.boundingRect.height) {
            restingBottom = viewportTop + viewportHeight;
        }
        const frame = mobileKeyboardFrame(viewportTop, viewportHeight, vv?.width ?? window.innerWidth, restingBottom, enabled && !native ? keyboard?.boundingRect : undefined);
        if (appliedHeight !== frame.height) {
            root.style.setProperty('--app-h', frame.height + 'px');
            appliedHeight = frame.height;
        }
        if (appliedTop !== frame.top) {
            root.style.setProperty('--app-top', frame.top + 'px');
            appliedTop = frame.top;
        }
        body.classList.toggle('composer-keyboard-aware', enabled);
        const wasOpen = keyboardOpen;
        keyboardOpen = native ? native.overlap > 0 : enabled && (frame.docked || (wasOpen ? frame.inset > 28 : editing && frame.inset >= 80));
        body.classList.toggle('kb-open', keyboardOpen);
        if (keyboardOpen) {
            if (active === field)
                composerOwnedKeyboard = true;
            if (pendingTimer)
                clearPending();
        }
        if (wasOpen && !keyboardOpen) {
            if (enabled && !swipeDismissed && composerOwnedKeyboard) {
                drag = null;
                // The system hide button can leave the textarea focused.
                if (!native && canCollapse())
                    settle(true);
                else
                    setExpanded();
                body.classList.remove('kb-dismissed');
                collapsedByScroll = false;
            }
            else if (!drag && collapsedByScroll && visualProgress >= .999) {
                composer.classList.remove('keyboard-adapting');
                composer.style.removeProperty('--dismiss-progress');
            }
            closeSlashMenu();
            bottomAnchor = null;
            composerOwnedKeyboard = false;
            swipeDismissed = false;
        }
        if (!enabled) {
            body.classList.remove('kb-dismissed');
            if (drag || visualProgress > 0)
                setExpanded();
        }
    };
    const schedule = () => { if (!raf)
        raf = requestAnimationFrame(apply); };
    const syncKeyboardMode = () => {
        // Chromium can provide docked keyboard geometry without scrolling the viewport.
        if (keyboard) {
            try {
                keyboard.overlaysContent = !window.musaAndroidKeyboard && (mobile.matches || originalOverlay);
            }
            catch { /* use browser resizing */ }
        }
        schedule();
    };
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    keyboard?.addEventListener('geometrychange', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('musa-native-keyboard-frame', () => {
        if (raf)
            cancelAnimationFrame(raf);
        apply();
    });
    window.addEventListener('musa-native-keyboard-history-drag', () => {
        bottomAnchor = null;
        pauseChatFollow();
    });
    window.addEventListener('orientationchange', () => {
        restingBottom = window.innerHeight;
        bottomAnchor = null;
        schedule();
    });
    mobile.addEventListener('change', syncKeyboardMode);
    syncKeyboardMode();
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
    field.addEventListener('input', () => {
        if (mobile.matches && !canCollapse())
            setExpanded();
    });
    composer.addEventListener('click', event => {
        if (!mobile.matches || keyboardOpen || !(event.target instanceof Element) ||
            event.target.closest('button, input, textarea, [role="button"]'))
            return;
        HTMLElement.prototype.focus.call(field, { preventScroll: true });
    });
    field.addEventListener('blur', () => {
        clearPending();
        if (!keyboardOpen) {
            bottomAnchor = null;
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
        if (window.musaAndroidKeyboard?.interactive || !mobile.matches || !inChat() || event.touches.length !== 1 ||
            !(event.target instanceof Element) || event.target.closest(interactiveContent))
            return;
        const ownsKeyboard = keyboardOpen && document.activeElement === field;
        if (!ownsKeyboard && (!canCollapse() || (!collapsedByScroll && !body.classList.contains('kb-dismissed'))))
            return;
        const touch = event.touches[0];
        drag = {
            id: touch.identifier, x: touch.clientX, y: touch.clientY, lastY: touch.clientY,
            at: event.timeStamp, speed: 0, origin: visualProgress, peak: 0, distance: 0,
        };
        // Interrupt an in-flight spring at the visible progress.
        if (composer.classList.contains('keyboard-adapting'))
            driveProgress(visualProgress, true);
    }, { passive: true });
    const finishDrag = (cancelled) => {
        if (!drag)
            return;
        const { distance, peak } = drag;
        drag = null;
        if (Math.abs(distance) < 8 && !composer.classList.contains('keyboard-adapting'))
            return;
        if (cancelled || keyboardOpen && document.activeElement === field) {
            settle(collapsedByScroll);
            return;
        }
        // Reversing travel restores the composer without focusing the textarea.
        if (distance < -24 || peak - distance > 24)
            settle(false);
        else if (distance > 28)
            settle(true);
        else
            settle(collapsedByScroll);
    };
    thread.addEventListener('touchmove', event => {
        if (!drag)
            return;
        const touch = event.touches[0];
        if (event.touches.length !== 1 || touch.identifier !== drag.id ||
            Math.abs(touch.clientX - drag.x) > Math.max(16, Math.abs(touch.clientY - drag.y))) {
            finishDrag(true);
            return;
        }
        const distance = touch.clientY - drag.y;
        const delta = touch.clientY - drag.lastY;
        const elapsed = Math.max(8, event.timeStamp - drag.at);
        drag.speed = drag.speed * .35 + (delta / elapsed) * .65;
        drag.lastY = touch.clientY;
        drag.at = event.timeStamp;
        drag.distance = distance;
        drag.peak = Math.max(drag.peak, distance);
        if (Math.abs(distance) > 8) {
            bottomAnchor = null;
            if (distance > 8 && thread.scrollTop > 0)
                pauseChatFollow();
        }
        if (!previewFrame)
            previewFrame = requestAnimationFrame(preview);
        const threshold = Math.max(32, 52 - Math.max(0, drag.speed) * 20);
        if (keyboardOpen && document.activeElement === field && delta > 0 && distance >= threshold) {
            swipeDismissed = true;
            if (keyboard?.boundingRect.height) {
                try {
                    keyboard.hide?.();
                }
                catch { /* blur is the native fallback */ }
            }
            field.blur();
        }
    }, { passive: true });
    thread.addEventListener('touchend', () => finishDrag(false), { passive: true });
    thread.addEventListener('touchcancel', () => finishDrag(true), { passive: true });
    thread.addEventListener('wheel', () => { bottomAnchor = null; }, { passive: true });
    thread.addEventListener('scroll', releaseBottomIfMoved, { passive: true });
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
