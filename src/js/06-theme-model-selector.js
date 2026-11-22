/* ════════════════════════════════════════
   THEME
   ════════════════════════════════════════ */
/* Theme choice is 'dark' | 'light' | 'system' (follows the device). */
function storedThemeChoice() {
    const s = getSetting('theme', { v: 'dark', ts: 0 });
    const v = (s && s.v) || 'dark';
    return ['dark', 'light', 'system'].includes(v) ? v : 'dark';
}
function effectiveTheme(choice) {
    if (choice === 'system') {
        try {
            return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        catch {
            return 'dark';
        }
    }
    return choice;
}
/* Theme flips must be instant. A long conversation has hundreds of elements
   with colour/background transitions; animating them all at once — on top of
   a full-page View Transition snapshot — is what makes switching feel laggy.
   The .theme-switching class suppresses those transitions for one paint. */
function applyThemeAttribute(theme) {
    const body = document.body;
    if (body.getAttribute('data-theme') === theme)
        return;
    body.classList.add('theme-switching');
    body.setAttribute('data-theme', theme);
    const done = () => body.classList.remove('theme-switching');
    requestAnimationFrame(() => requestAnimationFrame(done));
    setTimeout(done, 200); // background tabs suspend rAF
}
async function setThemeChoice(choice, silent = false) {
    if (!['dark', 'light', 'system'].includes(choice))
        choice = 'dark';
    applyThemeAttribute(effectiveTheme(choice));
    const payload = { v: choice, ts: Date.now() };
    setSetting('theme', payload); // update localStorage via per-user key
    await cloudPush(userKey('theme'), payload); // AWAIT the cloud write
    bumpCloudVersion(); // bump rev AFTER theme is confirmed in cloud
    if (!silent)
        toast(choice === 'system' ? 'Following system theme' : (choice === 'dark' ? 'Dark mode' : 'Light mode'));
    try {
        syncProfileUI();
    }
    catch { }
}
async function toggleTheme() {
    const cur = storedThemeChoice();
    const eff = document.body.getAttribute('data-theme') || 'dark';
    await setThemeChoice(cur === 'system' ? (eff === 'dark' ? 'light' : 'dark') : (cur === 'dark' ? 'light' : 'dark'));
}
/* Follow the OS while the choice is System. */
try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (storedThemeChoice() === 'system')
            applyThemeAttribute(effectiveTheme('system'));
    });
}
catch { }
$('themeBtn').onclick = toggleTheme;
/* Focus mode hides the desktop sidebar so the conversation gets the whole
   window. It is a per-device ergonomic switch, but it persists per user and
   rides along with the other synced preferences. */
function setFocusMode(on, silent = false, persist = true) {
    const active = !!on;
    document.body.classList.toggle('focus-mode', active);
    if (persist)
        setSetting('focusmode', active);
    if (active && typeof closeSb === 'function')
        closeSb();
    const lbl = $('focusMenuItemLabel');
    if (lbl)
        lbl.textContent = active ? 'Exit focus mode' : 'Focus mode';
    const btn = $('moreFocusBtn');
    if (btn)
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (!silent)
        toast(active ? 'Focus mode on' : 'Focus mode off');
}
/* Header overflow menu — keeps the top bar to model · mode · temp · more. */
(function initMoreMenu() {
    const btn = $('moreBtn'), menu = $('moreMenu');
    if (!btn || !menu)
        return;
    const close = () => { menu.classList.remove('on'); btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = e => {
        e.stopPropagation();
        const on = menu.classList.toggle('on');
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) {
            const lbl = $('themeMenuItemLabel');
            if (lbl) {
                const choice = storedThemeChoice();
                lbl.textContent = choice === 'system' ? 'Theme: system' : choice === 'light' ? 'Theme: light' : 'Theme: dark';
            }
            const fl = $('focusMenuItemLabel');
            if (fl)
                fl.textContent = document.body.classList.contains('focus-mode') ? 'Exit focus mode' : 'Focus mode';
        }
    };
    document.addEventListener('click', e => { if (!menu.contains(e.target) && !btn.contains(e.target))
        close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape')
        close(); });
    $('moreGalleryBtn').onclick = () => { close(); openGallery(); };
    $('moreCapsuleBtn').onclick = () => { close(); const b = $('sbTimeCapsuleBtn'); if (b)
        b.click(); };
    $('moreInstallBtn').onclick = () => { close(); const b = $('sbInstallBtn'); if (b)
        b.click(); };
    const focusItem = $('moreFocusBtn');
    if (focusItem)
        focusItem.onclick = () => { close(); setFocusMode(!document.body.classList.contains('focus-mode')); };
    ['themeBtn', 'quickActionsBtn', 'shortcutsBtn'].forEach(id => {
        const el = $(id);
        if (el)
            el.addEventListener('click', close);
    });
})();
/* Keep rendered Mermaid diagrams in sync with the active theme. Debounce so
   flipping the switch a few times doesn't stack several full re-renders. */
let _mermaidThemeTimer = null;
new MutationObserver(() => {
    if (_mermaidThemeTimer)
        clearTimeout(_mermaidThemeTimer);
    _mermaidThemeTimer = setTimeout(() => refreshMermaid(), 150);
}).observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
$('devSearchInput').addEventListener('input', () => renderDevLogFromStore());
$('devExportBtn').onclick = exportDevLog;
$('devClearBtn').onclick = clearDevLog;
/* Dev Log retract — persisted locally so it stays however you left it.
   Collapsing hides only the log body; the header (and any warning count)
   stays put so a fresh warning is still obvious at a glance. */
function applyDevCollapsed(collapsed) {
    const panel = $('devPanel'), btn = $('devToggleBtn');
    if (panel)
        panel.classList.toggle('collapsed', !!collapsed);
    if (btn) {
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        btn.setAttribute('aria-label', collapsed ? 'Expand log' : 'Collapse log');
        btn.title = collapsed ? 'Expand log — show all entries' : 'Collapse / expand log (recent warnings stay visible)';
    }
    if (!collapsed) {
        try {
            renderDevLogFromStore();
        }
        catch { }
    }
}
(function initDevToggle() {
    const btn = $('devToggleBtn');
    if (!btn)
        return;
    applyDevCollapsed(getSetting('devcollapsed', false));
    btn.onclick = () => {
        const collapsed = !getSetting('devcollapsed', false);
        setSetting('devcollapsed', collapsed);
        applyDevCollapsed(collapsed);
    };
})();
/* ════════════════════════════════════════
   MODEL SELECTOR
   ════════════════════════════════════════ */
/* Single source of truth for the model UI. Call this whenever selectedModel
   changes so the button label, dot and dropdown highlight never drift from
   the model actually used for generation. */
function applyModelUI(model) {
    if (!modelEntry(model))
        model = defaultModelId();
    selectedModel = model;
    const e = modelEntry(model) || { name: model, provider: 'other' };
    if ($('modelLabel'))
        $('modelLabel').textContent = e.name;
    if ($('modelDot')) {
        const dot = $('modelDot');
        dot.className = 'model-dot ' + (e.provider || 'other');
        dot.style.background = providerDotColor(e.provider || 'other');
    }
    if ($('profModelHint'))
        $('profModelHint').textContent = e.name;
    document.querySelectorAll('.model-opt').forEach(o => {
        const on = o.dataset.model === model;
        o.classList.toggle('selected', on);
        o.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    updateRateLimitChip();
}
function defaultModelId() {
    const pref = getSetting('model', null);
    if (pref && modelEntry(pref))
        return pref;
    for (const id of RECOMMENDED_IDS)
        if (modelEntry(id))
            return id;
    return (_models[0] && _models[0].id) || 'gpt-5.4-nano';
}
function prettyModelName(id) {
    const base = String(id).split('/').pop().replace(/:[a-z]+$/i, '');
    return base.split(/[-_]/).map(p => {
        if (/^(gpt|llm|ai|api|tts|stt)$/i.test(p))
            return p.toUpperCase();
        if (/^deepseek$/i.test(p))
            return 'DeepSeek';
        if (/^xai$/i.test(p))
            return 'xAI';
        if (/^\d/.test(p))
            return p;
        return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
}
function contextLabel(n) {
    if (!n)
        return '';
    if (n >= 1000000) {
        const v = n / 1000000;
        return (Number.isInteger(v) ? v : v.toFixed(1)) + 'M';
    }
    if (n >= 1000)
        return Math.round(n / 1000) + 'K';
    return String(n);
}
function modelEntry(id) {
    if (!id)
        return null;
    const m = _models.find(x => x.id === id) || MODEL_FALLBACK.find(x => x.id === id);
    if (m)
        return m;
    if (MODELS[id])
        return { id, name: MODELS[id].label, provider: id.startsWith('gpt') ? 'openai' : 'other', context: 0 };
    return null;
}
function modelLabel(id) { const e = modelEntry(id); return e ? e.name : (id || 'AI'); }
function normalizeModels(list) {
    const seen = new Set(), out = [];
    (Array.isArray(list) ? list : []).forEach(m => {
        if (!m)
            return;
        const id = typeof m === 'string' ? m : m.id;
        if (!id || seen.has(id))
            return;
        seen.add(id);
        const rawProvider = (typeof m === 'object' && m.provider) || (String(id).includes('/') ? String(id).split('/')[0] : 'other');
        out.push({
            id: String(id),
            name: (typeof m === 'object' && m.name) || prettyModelName(id),
            provider: String(rawProvider).toLowerCase(),
            context: (typeof m === 'object' && +m.context) || 0,
            aliases: (typeof m === 'object' && Array.isArray(m.aliases)) ? m.aliases : [],
        });
    });
    return out;
}
/* Seed synchronously from cache so the picker is usable on first paint. */
try {
    const c = JSON.parse(localStorage.getItem('musa_models_v1') || 'null');
    _models = (c && Array.isArray(c.list) && c.list.length) ? c.list : MODEL_FALLBACK.slice();
}
catch {
    _models = MODEL_FALLBACK.slice();
}
async function loadModelCatalog(force = false) {
    /* A custom endpoint has its own model list — the Puter catalogue and quota
       have nothing to do with it. Surface the configured id in the picker so
       message labels and the header stay meaningful. */
    if (aiConfigured()) {
        const cfg = getAIConfig();
        /* Show the provider's curated chat models (OpenAI or NVIDIA NIM) plus any
           manually entered id, so the header picker works exactly like it does on
           Puter instead of showing a single static placeholder. */
        const listed = aiProviderModels(cfg.provider).map(m => ({ ...m, provider: cfg.provider }));
        const extra = cfg.model && !listed.some(m => m.id === cfg.model)
            ? [{ id: cfg.model, name: cfg.model, provider: cfg.provider, context: 0 }]
            : [];
        _models = normalizeModels([...extra, ...listed]);
        const id = cfg.model || (listed[0] && listed[0].id) || 'custom-model';
        const preferred = _models.some(m => m.id === selectedModel) ? selectedModel : id;
        if (selectedModel !== preferred)
            applyModelUI(preferred);
        renderModelPicker(($('modelSearchInput') && $('modelSearchInput').value) || '');
        return;
    }
    let cachedTs = 0;
    try {
        cachedTs = (JSON.parse(localStorage.getItem('musa_models_v1') || 'null') || {}).ts || 0;
    }
    catch { }
    const stale = force || !cachedTs || (Date.now() - cachedTs > 24 * 3600 * 1000);
    if (stale && window.puter && puter.ai && typeof puter.ai.listModels === 'function') {
        try {
            const list = await puter.ai.listModels();
            const norm = normalizeModels(list);
            if (norm.length) {
                _models = norm;
                _modelsLoadedAt = Date.now();
                try {
                    localStorage.setItem('musa_models_v1', JSON.stringify({ ts: _modelsLoadedAt, list: norm }));
                }
                catch { }
            }
        }
        catch (e) {
            devLog('Model catalog unavailable — using built-in list', 'warn');
        }
    }
    renderModelPicker(($('modelSearchInput') && $('modelSearchInput').value) || '');
    if (!modelEntry(selectedModel))
        applyModelUI(defaultModelId());
}
function renderModelPicker(filter = '') {
    const listEl = $('modelList');
    if (!listEl)
        return;
    const q = String(filter || '').trim().toLowerCase();
    let entries;
    if (q) {
        entries = _models.filter(m => m.name.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            (PROVIDER_LABEL[m.provider] || m.provider).toLowerCase().includes(q));
    }
    else {
        const rec = RECOMMENDED_IDS.map(id => _models.find(m => m.id === id)).filter(Boolean);
        const rest = _models.filter(m => !RECOMMENDED_IDS.includes(m.id));
        entries = [...rec, ...rest];
    }
    const shown = entries.slice(0, q ? 60 : 40);
    const selIdx = shown.findIndex(m => m.id === selectedModel);
    const tabIdx = selIdx >= 0 ? selIdx : 0;
    const check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    listEl.innerHTML = shown.length ? shown.map((m, i) => {
        const sel = m.id === selectedModel;
        const lim = isModelLimited(m.id);
        const sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
        return `<button type="button" class="model-opt${sel ? ' selected' : ''}${lim ? ' limited' : ''}" data-model="${esc(m.id)}" role="option" aria-selected="${sel ? 'true' : 'false'}" tabindex="${i === tabIdx ? '0' : '-1'}">
      <span class="model-dot ${esc(m.provider)}" style="background:${providerDotColor(m.provider)}"></span>
      <span class="model-opt-main">
        <span class="model-opt-name">${esc(m.name)}</span>
        <span class="model-opt-sub">${esc(sub)}${m.context ? ' · ' + contextLabel(m.context) : ''}</span>
      </span>
      ${sel ? `<span class="model-opt-check">${check}</span>` : ''}
    </button>`;
    }).join('') : '<div class="model-empty">No models match that search.</div>';
    const count = $('modelCount');
    if (count)
        count.textContent = q ? `${entries.length} match${entries.length === 1 ? '' : 'es'}` : `${_models.length} models available`;
}
function openModelDrop() {
    const drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.classList.add('on');
    if (btn)
        btn.setAttribute('aria-expanded', 'true');
    const search = $('modelSearchInput');
    renderModelPicker('');
    if (search) {
        search.value = '';
        setTimeout(() => { try {
            search.focus();
        }
        catch { } }, 40);
    }
}
function closeModelDrop() {
    const drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.classList.remove('on');
    if (btn)
        btn.setAttribute('aria-expanded', 'false');
}
$('modelBtn').onclick = e => {
    e.stopPropagation();
    $('modelDrop').classList.contains('on') ? closeModelDrop() : openModelDrop();
};
document.addEventListener('click', e => {
    if (!$('modelDrop').contains(e.target) && !$('modelBtn').contains(e.target))
        closeModelDrop();
});
$('modelDrop').addEventListener('click', e => e.stopPropagation());
function modelOpts() {
    const list = $('modelList');
    return list ? Array.from(list.querySelectorAll('.model-opt')) : [];
}
function focusModelOpt(dir) {
    const opts = modelOpts();
    if (!opts.length)
        return;
    const i = opts.indexOf(document.activeElement);
    const next = i === -1
        ? (dir > 0 ? 0 : opts.length - 1)
        : Math.min(opts.length - 1, Math.max(0, i + dir));
    // @ts-ignore legacy classic-script port
    opts[next].focus();
}
$('modelSearchInput').addEventListener('input', e => renderModelPicker(e.target.value));
$('modelSearchInput').addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeModelDrop();
        $('modelBtn').focus();
    }
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusModelOpt(1);
    }
    if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusModelOpt(-1);
    }
    if (e.key === 'Enter') {
        const first = $('modelList').querySelector('.model-opt');
        if (first)
            first.click();
    }
});
$('modelList').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusModelOpt(1);
    }
    else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusModelOpt(-1);
    }
    // @ts-ignore legacy classic-script port
    else if (e.key === 'Home') {
        e.preventDefault();
        const o = modelOpts();
        if (o[0])
            o[0].focus();
    }
    // @ts-ignore legacy classic-script port
    else if (e.key === 'End') {
        e.preventDefault();
        const o = modelOpts();
        if (o.length)
            o[o.length - 1].focus();
    }
    else if (e.key === 'Escape') {
        e.preventDefault();
        closeModelDrop();
        $('modelBtn').focus();
    }
});
document.addEventListener('focusin', e => {
    const drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop || !btn || !drop.classList.contains('on'))
        return;
    if (drop.contains(e.target) || btn.contains(e.target))
        return;
    closeModelDrop();
});
$('modelRefreshBtn').onclick = async (e) => {
    e.stopPropagation();
    const b = $('modelRefreshBtn');
    if (b) {
        b.disabled = true;
        b.textContent = 'Refreshing…';
    }
    await loadModelCatalog(true);
    if (b) {
        b.disabled = false;
        b.textContent = 'Refresh';
    }
    toast('Model list refreshed', 'ok');
};
$('modelList').addEventListener('click', e => {
    const opt = e.target.closest('.model-opt');
    if (!opt)
        return;
    const picked = opt.dataset.model;
    if (!modelEntry(picked))
        return;
    if (isModelLimited(picked)) {
        toast(modelLabel(picked) + ' is rate-limited — restoring soon', 'err');
        return;
    }
    if (busy) {
        toast('Finish the current response first, then switch models.', 'err');
        return;
    }
    applyModelUI(picked);
    if (aiConfigured()) {
        /* For a custom gateway the chosen model belongs to the local connection,
           not the cloud-synced Puter preference. */
        const cfg = getAIConfig();
        if (cfg.model !== picked)
            setAIConfig({ ...cfg, model: picked });
    }
    setSetting('model', selectedModel); // cross-device sync
    closeModelDrop();
    devLog('Model switched to ' + modelLabel(picked));
    const saved = chatId && chatMsgs.length > 1;
    toast(saved ? modelLabel(picked) + ' will answer your next message' : 'Model: ' + modelLabel(picked), '', 3000);
});
/* ── Rate-limit fallback ─────────────────────── */
function pickFallbackModel(exclude) {
    const seen = new Set();
    const order = [...RECOMMENDED_IDS, ..._models.map(m => m.id)];
    for (const id of order) {
        if (!id || id === exclude || seen.has(id))
            continue;
        seen.add(id);
        if (modelEntry(id) && !isModelLimited(id))
            return id;
    }
    return null;
}
function markModelLimited(id) {
    id = id || selectedModel;
    if (!id || _limitedModels.has(id))
        return false;
    const restoreIn = 5 * 60 * 1000;
    _limitedModels.set(id, Date.now() + restoreIn);
    renderModelPicker(($('modelSearchInput') && $('modelSearchInput').value) || '');
    const next = pickFallbackModel(id);
    if (next) {
        applyModelUI(next);
        setSetting('model', selectedModel);
        toast(modelLabel(id) + ' limit reached — switched to ' + modelLabel(next), 'err', 5500, 'toast', {
            label: 'Retry', handler: () => { if (!isModelLimited(id)) {
                applyModelUI(id);
                setSetting('model', id);
            } }
        });
    }
    else {
        toast(modelLabel(id) + ' is rate-limited — try again in a few minutes', 'err', 6000);
    }
    updateRateLimitChip();
    setTimeout(() => {
        _limitedModels.delete(id);
        renderModelPicker(($('modelSearchInput') && $('modelSearchInput').value) || '');
        updateRateLimitChip();
        toast(modelLabel(id) + ' is available again', 'ok');
    }, restoreIn);
    return !!next;
}
/* An SVG ring rotates as a single composited layer, so it cannot flicker the
   way a repainted CSS border can on mobile. The node is injected once and then
   left alone for the rest of the stream. */
const DOC_PREPARING_HTML = '<div class="doc-preparing">' +
    '<svg class="doc-prep-spin" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle class="doc-prep-track" cx="12" cy="12" r="9"></circle>' +
    '<circle class="doc-prep-arc" cx="12" cy="12" r="9"></circle>' +
    '</svg><span>Preparing document…</span></div>';
/* Stream the live reply into its prose node. A document's wrapper markers
   would flash as raw text, so show a placeholder instead — but only inject it
   once. Rewriting innerHTML on every chunk would recreate the spinner element
   and restart its rotation before it could complete a cycle. */
function setStreamingProse(prose, text, docMode = false) {
    if (!prose)
        return;
    if (docMode || /\[DOCUMENT\]/i.test(text)) {
        if (!prose.querySelector('.doc-preparing'))
            prose.innerHTML = DOC_PREPARING_HTML;
    }
    else {
        prose.innerHTML = renderMarkdown(text);
    }
}
/* Extract the core AI call logic for retry support */
async function callAI(userMsg, imgDataUrl, isRegen = false) {
    /* The caller (doSend / regen) already owns the busy lifecycle and sets
       busy=true BEFORE calling us. So we must NOT early-return on busy here,
       or the AI call would never run. Guard re-entrancy with a dedicated flag
       instead so two generations can't overlap. */
    if (window.__aiRunning) {
        devLog('callAI ignored — already generating', 'warn');
        return;
    }
    /* A pending rate-limit retry belongs to the previous attempt. Cancel it so
       it cannot fire into a brand-new generation and desync the STOP state. */
    if (_rateRetryTimer) {
        clearTimeout(_rateRetryTimer);
        _rateRetryTimer = null;
    }
    window.__aiRunning = true;
    /* A document request gets a downloadable file even when the model ignores
       the [DOCUMENT] marker and just writes the document body. */
    const wantsDoc = !!documentIntent(userMsg);
    const sysPrompt = buildSysPrompt();
    /* In branch view, chatMsgs only holds that branch's own messages. Prepend the
       shared main-thread history that led to the fork point so the AI doesn't lose
       all memory of the conversation that preceded the branch. */
    let contextMsgs = [...chatMsgs];
    if (activeBranch && chatId) {
        try {
            const _c = store().chats.find(x => x.id === chatId);
            const _br = _c && (_c.branches || []).find(b => b.id === activeBranch);
            if (_br && _c.msgs) {
                const _shared = _c.msgs.slice(0, (_br.forkIndex + 1));
                contextMsgs = [..._shared, ...contextMsgs];
            }
        }
        catch { /* keep current-thread context only */ }
    }
    /* Indices of prior user-image messages to include as vision context.
       Exclude the final message (it's handled below via imgDataUrl). */
    const MAX_HISTORY_IMAGES = 2;
    const _priorImgIdx = contextMsgs
        .map((m, i) => (m.role === 'user' && m.img && i !== contextMsgs.length - 1 ? i : -1))
        .filter(i => i >= 0);
    const _visionKeep = new Set(_priorImgIdx.slice(-MAX_HISTORY_IMAGES));
    const messages = [
        { role: 'system', content: sysPrompt },
        ...contextMsgs.map((m, i) => {
            const role = m.role === 'user' ? 'user' : 'assistant';
            /* Give the model vision over recent images in the thread, not just the
               one attached to the current message. Cap to the last few so the
               request payload stays small. */
            if (role === 'user' && m.img && _visionKeep.has(i)) {
                return { role, content: [{ type: 'text', text: m.text || ' ' }, { type: 'image_url', image_url: { url: m.img } }] };
            }
            return { role, content: m.text };
        }),
    ];
    /* Add image + effective user prompt if present. The real user text is
       always injected here (Chaos-reframed text, retried question, Time Capsule
       reflection…) so the model sees the actual prompt even when the stored
       chatMsgs copy differs. */
    if (messages.length > 0) {
        const lastUserMsg = messages[messages.length - 1];
        if (lastUserMsg.role === 'user') {
            lastUserMsg.content = imgDataUrl
                ? [{ type: 'text', text: userMsg }, { type: 'image_url', image_url: { url: imgDataUrl } }]
                : userMsg;
        }
    }
    setBusy(true);
    _userScrolled = false;
    /* abortRequested is cleared by doSend/regenerate before they start work.
       Resetting it here would swallow a STOP pressed during their pre-await. */
    /* Show the typing indicator while we wait for the model (only when a
       real response is coming — not for memory interception, which is separate). */
    showTyping();
    /* Real abort handle: Puter chat accepts AbortSignal. This makes the
       STOP button actually cancel a hung request instead of no-op'ing. */
    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const _signal = controller ? controller.signal : undefined;
    _stopSignal = () => {
        abortRequested = true;
        if (_rateRetryTimer) {
            clearTimeout(_rateRetryTimer);
            _rateRetryTimer = null;
        }
        if (controller)
            try {
                controller.abort();
            }
            catch { }
    };
    /* Watchdog: if a call never completes (network hang, provider stall),
       force-release the UI after 90s so the user is never stuck. Each agent
       turn rearms it so a multi-step run is not killed by the first timer. */
    let _watchdog = null;
    const armWatchdog = () => {
        clearTimeout(_watchdog);
        _watchdog = setTimeout(() => {
            devLog('Response watchdog tripped (90s) — forcing release', 'err');
            abortRequested = true;
            if (controller)
                try {
                    controller.abort();
                }
                catch { }
        }, 90000);
    };
    armWatchdog();
    let fullText = '';
    let streamed = false, streamDirty = false, lastFlush = 0;
    let trail = [];
    /* One model turn. The first turn paints into the visible streaming row;
       intermediate agent turns are gathered silently so tool traffic cannot
       flicker the UI or confuse the single final render. */
    async function modelTurn(msgs, display = true) {
        streamDirty = false;
        lastFlush = 0;
        armWatchdog();
        /* Streamed path — text paints live as the model produces it. If the SDK
           returns a plain response object instead of an async iterable we fall
           back to the proven non-streamed parsing below. */
        const res = await aiChat(msgs, { model: selectedModel, signal: _signal, stream: true });
        if (res && typeof res[Symbol.asyncIterator] === 'function') {
            let text = '';
            let prose = null;
            const flush = (force) => {
                if (!streamDirty || !prose)
                    return;
                const now = Date.now();
                if (!force && now - lastFlush < 60)
                    return;
                lastFlush = now;
                streamDirty = false;
                setStreamingProse(prose, text, wantsDoc);
                if (!_userScrolled)
                    scrollBot(false);
            };
            for await (const part of res) {
                if (abortRequested)
                    break;
                const t = part?.text;
                if (typeof t !== 'string' || !t)
                    continue;
                if (display && !streamed) {
                    removeTyping();
                    prose = showStreaming();
                    streamed = true;
                }
                text += t;
                streamDirty = true;
                if (display)
                    flush(false);
            }
            if (display)
                flush(true);
            return text;
        }
        if (typeof res === 'string')
            return res;
        if (res?.message?.content)
            return Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
        if (res?.text)
            return res.text;
        if (res?.choices && res.choices[0])
            return res.choices[0].message?.content || res.choices[0].text || '';
        if (res?.output)
            return res.output;
        if (res?.content)
            return res.content;
        return String(res ?? '');
    }
    try {
        fullText = await modelTurn(messages, true);
        removeTyping();
        removeStreaming();
        /* Tool turns: full agent mode, or web access on its own so the model can
           proactively search unfamiliar/current topics. Intermediate turns stay
           in the local `messages` array, so only the final answer is pushed to
           chatMsgs by renderFinal below. With no tools enabled this costs nothing
           — parseToolCalls simply finds no blocks and the loop breaks at once. */
        if (activeToolList().length && fullText.trim() && !abortRequested) {
            showTyping();
            try {
                const agent = await runAgentLoop({
                    messages,
                    firstText: fullText.trim(),
                    callModel: (msgs) => modelTurn(msgs, false),
                    signal: _signal,
                });
                fullText = agent.text;
                trail = agent.trail || [];
            }
            catch (e) {
                devLog('Agent loop failed: ' + ((e && e.message) || e), 'err');
                /* Never leak a raw tool-call block into the visible reply. */
                fullText = abortRequested ? '' : stripToolBlocks(fullText);
            }
            finally {
                removeTyping();
            }
        }
        if (abortRequested) {
            if (fullText.trim())
                appendAgentActivity(renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed), trail);
            else
                devLog('Generation stopped by user', 'ok');
            _modelRetryDepth = 0;
            return;
        }
        appendAgentActivity(renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed), trail);
        _modelRetryDepth = 0;
        return;
    }
    catch (err) {
        removeStreaming();
        if (abortRequested || (err && err.name === 'AbortError')) {
            if (fullText.trim())
                renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed);
            else
                devLog('Generation stopped.', 'ok');
            _modelRetryDepth = 0;
            return;
        }
        if (isRateLimitError(err && err.message)) {
            /* A 429 from a custom endpoint must not switch Puter's model. */
            const switched = aiConfigured() ? false : markModelLimited(selectedModel);
            _modelRetryDepth++;
            if (!switched || _modelRetryDepth > 3) {
                _modelRetryDepth = 0;
                devLog('Rate limit: no alternative model available', 'err');
                removeTyping();
                renderMsg('That model is at its limit right now. Try again in a few minutes, or pick another model from the header.', 'ai', true);
                return;
            }
            _rateRetryTimer = setTimeout(() => {
                _rateRetryTimer = null;
                callAI(userMsg, imgDataUrl, isRegen);
            }, 400);
            /* Do NOT return here without clearing the re-entrancy flag: the
               scheduled retry will reuse this same callAI. The finally block still
               clears __aiRunning, which is correct because the retry is the next
               generation and will set it again. */
            return;
        }
        devLog('AI error: ' + (err && err.message || err), 'err');
        console.error(err);
        removeTyping();
        renderMsg('Something went wrong: ' + ((err && err.message) || 'unknown error — please try again.'), 'ai', true);
    }
    finally {
        clearTimeout(_watchdog);
        abortRequested = false;
        _stopSignal = null;
        window.__aiRunning = false;
        removeTyping();
        removeStreaming();
        setBusy(false);
        /* Temporary conversations never reach the store, so nothing else repaints
           their sidebar row — do it here once the reply is in. */
        if (tempChat)
            refreshHistory();
    }
    /* Helper: push + render the final AI message (post-gen side effects) */
    function renderFinal(text, tone, aiIdx, animate = true) {
        if (!text) {
            devLog('AI returned empty', 'err');
            renderMsg('The AI returned an empty response. Try again.', 'ai', true);
            return null;
        }
        /* Downstream consumers (follow-ups, memory mining) should see the real
           document body, not the raw [DOCUMENT]/[CONTENT] wrappers. */
        const marked = parseDocBlock(text);
        /* Models frequently ignore the marker and just write the document. If the
           user asked for a file, package that reply into one ourselves. */
        const parsed = marked || makeDocFromReply(userMsg, text);
        const effText = parsed ? parsed.content : text;
        /* Keep the wrapper in the stored message so chat switches, reloads and
           branch views still show the download card rather than bare text. */
        const finalText = (!marked && parsed)
            ? '[DOCUMENT]\ntype: ' + parsed.type + '\ntitle: ' + parsed.title + '\n[CONTENT]\n' + parsed.content + '\n[END DOCUMENT]'
            : text;
        const ts = new Date().toISOString();
        chatMsgs.push({ role: 'ai', text: finalText, tone, ts, model: selectedModel });
        renderMsg(finalText, 'ai', animate, null, tone, aiIdx, false, ts, selectedModel);
        /* Read-aloud: finished natural replies only — never stopped runs,
           errors, or generated documents. */
        if (!abortRequested && !parsed) {
            try {
                if (getSetting('autospeak', false))
                    speakText(text);
            }
            catch { }
        }
        applyCode($('chat').querySelector('.msg.ai:last-child .msg-prose'));
        addFollowups(effText, ts, chatId).catch(() => { });
        trackUsage(userMsg.length, text.length);
        saveChat().catch(e => devLog('saveChat failed: ' + (e && e.message || e), 'err'));
        /* Quietly mine this exchange for durable facts (throttled, mini model). */
        learnFromExchange(userMsg, effText, chatId).catch(() => { });
        return ts;
    }
}
function updateRateLimitChip() {
    document.querySelectorAll('.rate-restore-chip').forEach(el => el.remove());
    if (!_limitedModels.size)
        return;
    let soonest = Infinity, soonestId = null;
    _limitedModels.forEach((at, id) => { if (at < soonest) {
        soonest = at;
        soonestId = id;
    } });
    if (!soonestId)
        return;
    const mins = Math.max(1, Math.ceil((soonest - Date.now()) / 60000));
    const chip = document.createElement('span');
    chip.className = 'rate-restore-chip';
    chip.id = 'rateLimitChip';
    chip.title = `${modelLabel(soonestId)} restores in about ${mins} min`;
    chip.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>${mins}m`;
    const modelPick = document.querySelector('.model-pick');
    if (modelPick)
        modelPick.appendChild(chip);
}
function isRateLimitError(msg) {
    const m = String(msg || '').toLowerCase();
    return m.includes('rate limit') || m.includes('rate_limit') || m.includes('rate-limited') ||
        m.includes('rate_limit_error') || m.includes('too many requests') ||
        m.includes('limit exceeded') || m.includes('insufficient_quota') ||
        /\b429\b/.test(m);
}
