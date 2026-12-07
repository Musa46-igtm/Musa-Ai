"use strict";
/* ════════════════════════════════════════
   UTILITIES
   ════════════════════════════════════════ */
/* Legacy allowlist-free cleaner. Kept as an offline/failed-vendor fallback so
   the app still renders safely if DOMPurify is unavailable. DOMPurify (vendored
   under ./vendor) is the primary path: it understands mXSS, SVG/MathML
   namespaces, and URI smuggling that this walker cannot. */
function sanitizeHtmlFallback(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    const blocked = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON']);
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT);
    const remove = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (blocked.has(node.tagName)) {
            remove.push(node);
            continue;
        }
        for (const attr of [...node.attributes]) {
            const name = attr.name.toLowerCase();
            const value = attr.value.trim();
            if (name.startsWith('on') || name === 'srcdoc') {
                node.removeAttribute(attr.name);
            }
            else if ((name === 'href' || name === 'src' || name === 'xlink:href') &&
                /^(javascript|data:text\/html)/i.test(value.replace(/[\u0000-\u0020]+/g, ''))) {
                // URL parsers ignore tabs/newlines anywhere in a URL; compare a stripped copy.
                node.removeAttribute(attr.name);
            }
        }
        if (node.tagName === 'A')
            node.setAttribute('rel', 'noopener noreferrer');
    }
    remove.forEach(node => node.remove());
    return template.innerHTML;
}
let _purifyHooked = false;
function sanitizeHtml(html) {
    const raw = String(html || '');
    const purifier = window.DOMPurify;
    if (!purifier || typeof purifier.sanitize !== 'function') {
        return sanitizeHtmlFallback(raw);
    }
    if (!_purifyHooked && typeof purifier.addHook === 'function') {
        _purifyHooked = true;
        purifier.addHook('afterSanitizeAttributes', node => {
            if (node.tagName === 'A')
                node.setAttribute('rel', 'noopener noreferrer');
        });
    }
    return purifier.sanitize(raw, {
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
        FORBID_ATTR: ['srcdoc'],
        ALLOW_DATA_ATTR: true,
    });
}
/* Mermaid emits SVG with its own <style> blocks — the regular markdown
   sanitizer forbids those, so use DOMPurify's SVG profile here. */
function sanitizeSvg(svg) {
    const p = window.DOMPurify;
    if (p && typeof p.sanitize === 'function') {
        return p.sanitize(String(svg || ''), { USE_PROFILES: { svg: true, svgFilters: true } });
    }
    return sanitizeHtmlFallback(svg);
}
/* One source of truth for "is a blocking dialog open?" — used so global
   shortcuts never act on the page behind a modal / Settings / onboarding. */
function isOverlayOpen() {
    const el = id => $(id);
    const modal = el('modalOverlay');
    const prof = el('profileModal');
    const onboard = el('onboardOverlay');
    return !!(modal && modal.style.display !== 'none') ||
        !!(prof && prof.classList.contains('on')) ||
        !!(onboard && onboard.classList.contains('on'));
}
function renderMarkdown(text) {
    const raw = window.marked ? marked.parse(String(text || '')) : esc(text).replace(/\n/g, '<br>');
    return sanitizeHtml(raw);
}
/* Lazily pull in a same-origin script the first time a feature needs it. The
   promise is shared so concurrent callers (e.g. several diagrams in one reply)
   never inject the file twice. Cached by the service worker after first use. */
const _scriptPromises = Object.create(null);
function loadScriptOnce(src) {
    if (_scriptPromises[src])
        return _scriptPromises[src];
    _scriptPromises[src] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => {
            delete _scriptPromises[src];
            s.remove();
            reject(new Error('Could not load ' + src));
        };
        document.head.appendChild(s);
    });
    return _scriptPromises[src];
}
/* KaTeX is only needed when a message actually contains maths. Load the CSS
   and both scripts once on demand; callers keep rendering raw text if it fails. */
let _katexPromise = null;
function ensureKaTeX() {
    if (typeof window.renderMathInElement === 'function')
        return Promise.resolve();
    if (_katexPromise)
        return _katexPromise;
    _katexPromise = (async () => {
        if (!document.querySelector('link[data-musa-katex]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = './vendor/katex/katex.min.css';
            link.dataset.musaKatex = '1';
            document.head.appendChild(link);
        }
        await loadScriptOnce('./vendor/katex/katex.min.js');
        await loadScriptOnce('./vendor/katex/auto-render.min.js');
    })().catch(e => { _katexPromise = null; throw e; });
    return _katexPromise;
}
/* ── Dialog + focus helpers ────────────────────────────────────────────────
   Overlays in this app are divs toggled by display/class. These helpers give
   them real dialog behaviour without changing how they look: remember where
   focus came from, move it inside, keep Tab contained, and restore it on
   close. ARIA attributes live in index.html; this keeps them in sync. */
const _dialogStack = [];
const _FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
function focusablesIn(root) {
    if (!root)
        return [];
    return [...root.querySelectorAll(_FOCUSABLE)]
        .filter(el => el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}
function dialogOpen(el) {
    if (!el)
        return;
    let returnTo = document.activeElement;
    const existing = _dialogStack.findIndex(d => d.el === el);
    if (existing !== -1) {
        returnTo = _dialogStack[existing].returnTo;
        _dialogStack.splice(existing, 1);
    }
    if (!el.hasAttribute('tabindex'))
        el.setAttribute('tabindex', '-1');
    el.setAttribute('aria-hidden', 'false');
    _dialogStack.push({ el, returnTo });
    requestAnimationFrame(() => {
        const first = focusablesIn(el)[0];
        try {
            (first || el).focus({ preventScroll: true });
        }
        catch { }
    });
}
function dialogClose(el) {
    if (!el)
        return;
    const i = _dialogStack.findIndex(d => d.el === el);
    if (i !== -1) {
        const { returnTo } = _dialogStack.splice(i, 1)[0];
        if (returnTo && returnTo !== document.body && typeof returnTo.focus === 'function') {
            try {
                returnTo.focus({ preventScroll: true });
            }
            catch { }
        }
    }
    el.setAttribute('aria-hidden', 'true');
}
/* Motion helper — the CSS layer handles the animation; this only decides
   whether it is appropriate to run. */
function prefersReducedMotion() {
    try {
        if (document.body.classList.contains('reduce-motion'))
            return true;
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    catch {
        return false;
    }
}
/* Keep Tab inside whichever dialog is on top of the stack. Runs in capture
   phase so it wins over any handler inside the dialog. */
document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !_dialogStack.length)
        return;
    const top = _dialogStack[_dialogStack.length - 1].el;
    const items = focusablesIn(top);
    if (!items.length) {
        e.preventDefault();
        try {
            top.focus({ preventScroll: true });
        }
        catch { }
        return;
    }
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
        if (active === first || !top.contains(active)) {
            e.preventDefault();
            last.focus();
        }
    }
    else if (active === last || !top.contains(active)) {
        e.preventDefault();
        first.focus();
    }
}, true);
/* Icon-only buttons usually carry a title but no accessible name. Copy the
   title across when there is no other label, so screen readers announce them. */
function ensureAccessibleNames(root = document) {
    (root || document).querySelectorAll('button, a[href], [role="button"]').forEach(el => {
        if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby'))
            return;
        if ((el.textContent || '').trim())
            return;
        const label = el.getAttribute('title');
        if (label)
            el.setAttribute('aria-label', label);
    });
}
function markToastLive(t, type) {
    const assertive = type === 'err' || type === 'error' || type === 'red';
    t.setAttribute('role', assertive ? 'alert' : 'status');
    t.setAttribute('aria-live', assertive ? 'assertive' : 'polite');
    t.setAttribute('aria-atomic', 'true');
}
function toast(msg, type = '', dur = 3000, _source = 'toast', action = null) {
    broadcastToast(msg, type); // mirror to same-browser tabs instantly
    if (window.musaUiToast) {
        window.musaUiToast(String(msg), type, dur, action?.label && action?.handler ? action : undefined);
        return;
    }
    if (action && action.label && action.handler) {
        document.querySelectorAll('.toast').forEach(t => { t.classList.remove('on'); t.remove(); });
        const t = document.createElement('div');
        t.className = 'toast' + (type ? ' ' + type : '');
        markToastLive(t, type);
        const label = document.createElement('span');
        label.textContent = msg;
        t.appendChild(label);
        t.style.pointerEvents = 'auto';
        t.style.cursor = 'pointer';
        const act = document.createElement('span');
        act.className = 'toast-action';
        act.textContent = action.label;
        act.addEventListener('click', e => { e.stopPropagation(); action.handler(); });
        t.appendChild(act);
        t.addEventListener('click', () => { action.handler(); });
        document.body.appendChild(t);
        requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('on')));
        setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 420); }, dur);
    }
    else {
        document.querySelectorAll('.toast').forEach(t => { t.classList.remove('on'); t.remove(); });
        const t = document.createElement('div');
        t.className = 'toast' + (type ? ' ' + type : '');
        markToastLive(t, type);
        t.textContent = msg;
        t.style.pointerEvents = 'none';
        document.body.appendChild(t);
        requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('on')));
        setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 420); }, dur);
    }
}
/* ════════════════════════════════════════
   DEV LOG + NOTIFICATION LOG
   ════════════════════════════════════════ */
/* Notifications removed from Musa-Ai per 2026-07-16 whitelist. Dev log stays local-only. */
function devLog(msg, type = '', _source = 'devlog') {
    const isDev = currentMode === 'dev' || currentMode === 'root';
    /* Warnings and errors are recorded in EVERY mode. They used to be dropped
       entirely outside dev mode, so a failure that happened during a normal chat
       (e.g. an unavailable Puter API) was gone by the time you opened Dev Log.
       The panel still only appears in dev/root — nothing is shown to ordinary
       users, it just isn't lost. */
    const important = type === 'warn' || type === 'err' || type === 'error';
    if (!isDev && !important)
        return;
    if (isDev)
        broadcastDevLog(msg, type); // mirror to same-browser tabs instantly
    const entry = { msg, type, ts: Date.now() };
    const log = getDevLog();
    log.unshift(entry);
    if (log.length > 500)
        log.length = 500;
    setDevLog(log);
    const p = $('devLogList');
    if (!p)
        return;
    const line = document.createElement('div');
    line.className = 'd-line dev-log ' + (type || '');
    const d = new Date(entry.ts);
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    line.innerHTML = `<span class="d-time">${escapeHtml(time)}</span><span class="d-msg">${escapeHtml(msg)}</span>${type ? `<span class="d-type">${escapeHtml(type)}</span>` : ''}`;
    p.insertBefore(line, p.firstChild);
    p.scrollTop = 0;
}
function getDevLog() { return getSetting('devlog', []); }
function setDevLog(v) {
    /* A full localStorage must never throw out of devLog() — that would reject
       the agent loop and cascade through its error handler. */
    try {
        localStorage.setItem(userKey('devlog'), JSON.stringify(v));
    }
    catch { }
}
function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
/* Dev log helpers */
function renderDevLogFromStore() {
    const log = getDevLog();
    const p = $('devLogList');
    if (!p)
        return;
    const q = ($('devSearchInput')?.value || '').trim().toLowerCase();
    p.innerHTML = '';
    const filtered = q ? log.filter(e => (e.msg + ' ' + (e.type || '')).toLowerCase().includes(q)) : log;
    if (!filtered.length) {
        p.innerHTML = '<div class="dev-log" style="color:var(--text-3)">No entries</div>';
        return;
    }
    const frag = document.createDocumentFragment();
    filtered.slice(0, 200).forEach(e => {
        const d = new Date(e.ts);
        const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const line = document.createElement('div');
        line.className = 'd-line dev-log ' + (e.type || '');
        line.innerHTML = `<span class="d-time">${escapeHtml(time)}</span><span class="d-msg">${escapeHtml(e.msg)}</span>${e.type ? `<span class="d-type">${escapeHtml(e.type)}</span>` : ''}`;
        frag.appendChild(line);
    });
    p.appendChild(frag);
}
function exportDevLog() {
    const log = getDevLog();
    if (!log.length) {
        toast('Dev log is empty', 'err');
        return;
    }
    const lines = log.map(e => {
        const d = new Date(e.ts);
        const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `[${time}] [${(e.type || 'info').toUpperCase()}] ${e.msg}`;
    }).join('\n');
    const blob = new Blob([lines], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'devlog_' + new Date().toISOString().slice(0, 10) + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Dev log exported', 'ok');
}
function clearDevLog() {
    setDevLog([]);
    renderDevLogFromStore();
    bumpCloudVersion();
    cloudPush(userKey('devlog'), []);
    toast('Dev log cleared', 'ok');
}
/* MODE SYSTEM */
/* Apply a mode to the app. `resetChat` clears the open conversation and
   returns to the welcome screen (used for user-initiated switches);
   `persist` pushes the choice to local storage + cloud (skip when merely
   mirroring a change that originated on another device). */
function applyMode(m, { resetChat = true, persist = true, remember = persist, lock = false } = {}) {
    if (!['norm', 'dev', 'root'].includes(m))
        m = 'norm';
    currentMode = m;
    _modeLocked = !!lock;
    if (remember) {
        try {
            localStorage.setItem('musa_mode_' + (user || 'anon'), m);
        }
        catch { }
    }
    if (persist)
        setSetting('mode', m); // push mode to cloud for cross-device sync
    updateModeUI(m);
    if (resetChat) {
        chatId = null;
        chatMsgs = [];
        if ($('chat'))
            $('chat').innerHTML = '';
        showWelcome();
    }
    return m;
}
function setMode(m) {
    if (currentMode === m) {
        closeSb();
        return;
    }
    /* Never switch modes mid-generation — the in-flight stream would land in
       the freshly-cleared conversation. */
    if (busy) {
        toast('Wait for the current response to finish, then switch modes.', 'err');
        closeSb();
        return;
    }
    /* Switching modes starts a fresh chat (matches the original behaviour).
       The open chat keeps its own mode stamped in storage, so re-opening it
       later auto-restores that mode — it is never hijacked by the active one. */
    applyMode(m, { resetChat: true, persist: true });
    /* One log entry per actual mode switch (kept out of updateModeUI, which
       runs on boot/sync/chat-open and would spam the log). */
    if (m === 'dev' || m === 'root')
        devLog('Entered ' + m.toUpperCase() + ' mode', 'ok');
    /* Drop any pending attachments so the new mode starts from a clean slate. */
    attachments = [];
    renderAttachPreview();
    if (typeof updateSendBtn === 'function')
        updateSendBtn();
    const labels = { norm: 'Everyday mode', dev: 'Developer mode — code and systems', root: 'Deep Research mode — thorough analysis' };
    toast(labels[m] || modeLabel(m));
    closeSb();
}
