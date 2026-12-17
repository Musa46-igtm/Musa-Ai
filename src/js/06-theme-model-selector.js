/* ═══════════════════════════════════════

   THEME

   ═══════════════════════════════════════ */
/* Theme choice is 'dark' | 'light' | 'system' (follows the device). */
const AUTH_THEME_PENDING_KEY = 'musa_auth_theme_pending';
function storedThemeChoice() {
    const s = getSetting('theme', { v: 'light', ts: 0 });
    const v = (s && s.v) || 'light';
    return ['dark', 'light', 'system'].includes(v) ? v : 'light';
}
function effectiveTheme(choice) {
    if (choice === 'system') {
        try {
            return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        catch {
            return 'light';
        }
    }
    return choice;
}
/* Theme flips must be instant. A long conversation has hundreds of elements

   with colour/background transitions; animating them all at once is what

   makes switching feel laggy. The .theme-switching class suppresses those

   transitions for one paint. */
function applyThemeAttribute(theme) {
    const body = document.body;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta)
        themeMeta.setAttribute('content', theme === 'dark' ? '#11121b' : '#f8f8fc');
    if (body.getAttribute('data-theme') === theme)
        return;
    body.classList.add('theme-switching');
    body.setAttribute('data-theme', theme);
    syncAuthThemeButton();
    const done = () => body.classList.remove('theme-switching');
    requestAnimationFrame(() => requestAnimationFrame(done));
    setTimeout(done, 200); // background tabs suspend rAF
}
async function setThemeChoice(choice, silent = false) {
    if (!['dark', 'light', 'system'].includes(choice))
        choice = 'light';
    applyThemeAttribute(effectiveTheme(choice));
    const payload = { v: choice, ts: Date.now() };
    setSetting('theme', payload); // update localStorage via per-user key
    await cloudPush(userKey('theme'), payload); // AWAIT the cloud write
    bumpCloudVersion(); // bump rev AFTER theme is confirmed in cloud
    if (user) {
        try {
            localStorage.removeItem(AUTH_THEME_PENDING_KEY);
        }
        catch { }
    }
    if (!silent)
        toast(choice === 'system' ? 'Following system theme' : (choice === 'dark' ? 'Dark mode' : 'Light mode'));
    try {
        syncProfileUI();
    }
    catch { }
}
function nextThemeChoice() {
    const cur = storedThemeChoice();
    const eff = document.body.getAttribute('data-theme') || 'light';
    return cur === 'system' ? (eff === 'dark' ? 'light' : 'dark') : (cur === 'dark' ? 'light' : 'dark');
}
async function toggleTheme() {
    await setThemeChoice(nextThemeChoice());
}
const AUTH_THEME_ICON_LIGHT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/></svg>';
const AUTH_THEME_ICON_DARK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.463.402.807a6.998 6.998 0 0 0 8.268 10.205c.385-.127.837.109.803.526z"/></svg>';
function syncAuthThemeButton() {
    const button = $('authThemeBtn');
    if (!button)
        return;
    const isLight = document.body.getAttribute('data-theme') === 'light';
    const activeTheme = isLight ? 'light' : 'dark';
    const label = 'Switch to ' + (isLight ? 'dark' : 'light') + ' theme';
    if (button.dataset.theme !== activeTheme) {
        button.innerHTML = isLight ? AUTH_THEME_ICON_LIGHT : AUTH_THEME_ICON_DARK;
        button.dataset.theme = activeTheme;
    }
    button.setAttribute('aria-pressed', String(isLight));
    button.setAttribute('aria-label', label);
    button.title = label;
}
async function toggleAuthTheme() {
    const choice = nextThemeChoice();
    if (user) {
        await setThemeChoice(choice, true);
    }
    else {
        const payload = { v: choice, ts: Date.now() };
        applyThemeAttribute(choice);
        setSetting('theme', payload, false);
        try {
            localStorage.setItem(AUTH_THEME_PENDING_KEY, JSON.stringify(payload));
        }
        catch { }
    }
    syncAuthThemeButton();
}
function adoptPendingAuthTheme() {
    if (!user)
        return;
    let raw = null;
    try {
        raw = localStorage.getItem(AUTH_THEME_PENDING_KEY);
    }
    catch { }
    if (!raw)
        return;
    try {
        const pending = JSON.parse(raw);
        if (!pending || !['dark', 'light'].includes(pending.v))
            return;
        const payload = { v: pending.v, ts: Date.now() };
        setSetting('theme', payload, false);
        applyThemeAttribute(effectiveTheme(payload.v));
        syncAuthThemeButton();
        void cloudPush(userKey('theme'), payload).then(saved => {
            if (!saved)
                return;
            bumpCloudVersion();
            try {
                if (localStorage.getItem(AUTH_THEME_PENDING_KEY) === raw)
                    localStorage.removeItem(AUTH_THEME_PENDING_KEY);
            }
            catch { }
        });
    }
    catch { }
}
const authThemeButton = $('authThemeBtn');
if (authThemeButton)
    authThemeButton.onclick = () => { void toggleAuthTheme(); };
syncAuthThemeButton();
/* Follow the OS while the choice is System. */
try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (storedThemeChoice() === 'system')
            applyThemeAttribute(effectiveTheme('system'));
    });
}
catch { }
function applyDevCollapsed(collapsed) {
    $('devPanel').classList.toggle('collapsed', collapsed);
    const btn = $('devToggleBtn');
    btn.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Expand log' : 'Collapse log';
    btn.setAttribute('aria-label', label);
    btn.title = label;
}
function initDevToggle() {
    const btn = $('devToggleBtn');
    applyDevCollapsed(getSetting('devcollapsed', false));
    btn.onclick = () => {
        const collapsed = btn.getAttribute('aria-expanded') === 'true';
        setSetting('devcollapsed', collapsed, false);
        applyDevCollapsed(collapsed);
    };
}
/* ═══════════════════════════════════════

   FOCUS MODE

   ════════════════════════════════════════ */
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
/* ═══════════════════════════════════════

   MORE MENU — header overflow menu

   ════════════════════════════════════════ */
(function initMoreMenu() {
    const btn = $('moreBtn');
    const menu = $('moreMenu');
    if (!btn || !menu)
        return;
    const savedChat = () => tempChat ? null : store().chats.find(chat => chat.id === chatId);
    const sync = () => {
        const view = $('main').dataset.page === 'welcome'
            ? (document.body.classList.contains('on-welcome') ? 'home' : 'chat') : null;
        const inChat = view === 'chat';
        const chat = inChat ? savedChat() : null;
        menu.classList.toggle('chat-more-panel', inChat);
        for (const section of menu.querySelectorAll('[data-menu-view]'))
            section.hidden = section.dataset.menuView !== view;
        $('moreChatActions').hidden = !chat;
        const title = tempChat ? 'Temporary chat' : titleText(chat?.title || 'Conversation');
        $('threadTitle').textContent = title;
        $('threadTitle').title = title;
        $('morePinBtn').querySelector('span').textContent = chat?.pinned ? 'Unpin' : 'Pin';
        $('moreProjectBtn').querySelector('span').textContent = chat?.projectId ? 'Move to project' : 'Add to project';
        $('moreTempBtn').querySelector('span').textContent = tempChat ? 'Leave temporary chat' : 'Start temporary chat';
    };
    const items = () => [...menu.querySelectorAll('[role="menuitem"]')]
        .filter(item => !item.closest('[hidden]') && item.style.display !== 'none' && !item.disabled);
    const close = (restoreFocus = false) => {
        menu.classList.remove('on');
        btn.setAttribute('aria-expanded', 'false');
        if (restoreFocus)
            btn.focus();
    };
    const open = () => {
        sync();
        menu.classList.add('on');
        menu.scrollTop = 0;
        btn.setAttribute('aria-expanded', 'true');
    };
    btn.onclick = event => {
        event.stopPropagation();
        if (menu.classList.contains('on'))
            close();
        else {
            open();
            items()[0]?.focus();
        }
    };
    btn.onkeydown = event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
            return;
        event.preventDefault();
        if (!menu.classList.contains('on'))
            open();
        const available = items();
        available.at(event.key === 'ArrowDown' ? 0 : -1)?.focus();
    };
    menu.addEventListener('keydown', event => {
        if (event.key === 'Tab') {
            close(true);
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            close(true);
            return;
        }
        if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key))
            return;
        event.preventDefault();
        const available = items();
        const index = available.indexOf(document.activeElement);
        const next = { Home: 0, End: available.length - 1, ArrowDown: index + 1, ArrowUp: index - 1 }[event.key];
        available[(next + available.length) % available.length]?.focus();
    });
    document.addEventListener('click', event => {
        if (!menu.contains(event.target) && !btn.contains(event.target))
            close();
    }, true);
    menu.addEventListener('click', event => {
        if (menu.classList.contains('on') && event.target.closest('[role="menuitem"]'))
            close(true);
    }, true);
    $('moreNewBtn').onclick = () => startNewChat();
    $('mobileShareBtn')?.addEventListener('click', () => {
        const chat = savedChat();
        if (chat)
            shareChat(chat.id);
    });
    const chatActions = {
        moreShareBtn: shareChat,
        morePinBtn: toggleChatPin,
        moreProjectBtn: openProjectPicker,
        moreExportBtn: exportChat,
        moreDeleteBtn: confirmChatDeletion,
    };
    for (const [id, action] of Object.entries(chatActions)) {
        $(id).onclick = () => {
            const chat = savedChat();
            if (chat)
                action(chat.id);
        };
    }
    $('moreTempBtn').onclick = () => setTempChat(!tempChat);
    $('moreGalleryBtn').onclick = () => openGallery();
    $('moreCapsuleBtn').onclick = () => $('sbTimeCapsuleBtn')?.click();
    $('moreInstallBtn').onclick = () => $('sbInstallBtn')?.click();
    $('moreFocusBtn').onclick = () => setFocusMode(!document.body.classList.contains('focus-mode'));
    if (window.musaUiMountHeader) {
        const host = document.createElement('div');
        host.className = 'musa-header-menu-host';
        btn.before(host);
        try {
            window.musaUiMountHeader(host, menu, sync);
            btn.style.display = 'none';
        }
        catch {
            host.remove();
        }
    }
})();
/* ════════════════════════════════════════

   MERMAID THEME SYNC

   ════════════════════════════════════════ */
let _mermaidThemeTimer = null;
new MutationObserver(function () {
    if (_mermaidThemeTimer)
        clearTimeout(_mermaidThemeTimer);
    _mermaidThemeTimer = setTimeout(function () { refreshMermaid(); }, 150);
}).observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
/* ═══════════════════════════════════════

   MODEL SELECTOR

   ════════════════════════════════════════ */
function isLocalModel(id) {
    return LOCAL_MODEL_CATALOG.some(m => m.id === id) || window.musaLocalIsModel?.(id) === true;
}
/* Single source of truth for the model UI. Call this whenever selectedModel

   changes so the button label, dot and dropdown highlight never drift from

   the model actually used for generation. */
function applyModelUI(model) {
    if (aiConfigured() && !isLocalModel(model)) {
        const cfg = getAIConfig();
        const providerModels = aiProviderModels(cfg.provider);
        if (providerModels.length && !providerModels.some(function (m) { return m.id === model; })) {
            model = cfg.model || providerModels[0].id;
        }
    }
    if (!modelEntry(model))
        model = defaultModelId();
    selectedModel = model;
    const e = modelEntry(model) || { name: model, provider: 'other' };
    if ($('modelLabel')) {
        const label = navigator.onLine || window.musaLocalModelStatus?.[model]?.cached ? e.name : 'Offline models';
        $('modelLabel').textContent = label;
        const compact = $('modelLabelCompact');
        if (compact)
            compact.textContent = label.replace(/^GPT-/, '').replace(/^Claude (Sonnet|Opus|Haiku) /, '$1 ');
        $('modelLabel').removeAttribute('aria-busy');
    }
    $('modelBtn')?.setAttribute('data-connectivity', navigator.onLine ? 'online' : 'offline');
    if ($('modelDot')) {
        const dot = $('modelDot');
        dot.className = 'model-dot ' + (e.provider || 'other');
        dot.style.background = providerDotColor(e.provider || 'other');
    }
    if ($('profModelHint'))
        $('profModelHint').textContent = e.name;
    document.querySelectorAll('.model-opt').forEach(function (o) {
        var on = o.dataset.model === model;
        o.classList.toggle('selected', on);
        o.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    updateRateLimitChip();
}
function defaultModelId() {
    if (aiConfigured()) {
        const cfg = getAIConfig();
        const providerModels = aiProviderModels(cfg.provider);
        if (cfg.model && providerModels.some(function (m) { return m.id === cfg.model; }))
            return cfg.model;
        if (providerModels.length)
            return providerModels[0].id;
    }
    var pref = getSetting('model', null);
    if (pref && modelEntry(pref))
        return pref;
    for (var i = 0; i < RECOMMENDED_IDS.length; i++)
        if (modelEntry(RECOMMENDED_IDS[i]))
            return RECOMMENDED_IDS[i];
    return (_models[0] && _models[0].id) || 'gpt-5.4-nano';
}
function prettyModelName(id) {
    var base = String(id).split('/').pop().replace(/:[a-z]+$/i, '');
    return base.split(/[-_]/).map(function (p) {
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
        var v = n / 1000000;
        return (Number.isInteger(v) ? v : v.toFixed(1)) + 'M';
    }
    if (n >= 1000)
        return Math.round(n / 1000) + 'K';
    return String(n);
}
function modelEntry(id) {
    if (!id)
        return null;
    if (aiConfigured()) {
        var cfg = getAIConfig();
        var providerModel = aiProviderModels(cfg.provider).find(function (m) { return m.id === id; });
        if (providerModel)
            return { ...providerModel, provider: cfg.provider };
    }
    var m = LOCAL_MODEL_CATALOG.find(function (x) { return x.id === id; }) || _models.find(function (x) { return x.id === id; }) || MODEL_FALLBACK.find(function (x) { return x.id === id; });
    if (m)
        return m;
    if (MODELS[id])
        return { id: id, name: MODELS[id].label, provider: id.startsWith('gpt') ? 'openai' : 'other', context: 0 };
    return null;
}
function modelLabel(id) { var e = modelEntry(id); return e ? e.name : (id || 'AI'); }
function normalizeModels(list) {
    var seen = new Set(), out = [];
    var ary = Array.isArray(list) ? list : [];
    for (var i = 0; i < ary.length; i++) {
        var m = ary[i];
        if (!m)
            continue;
        var id = typeof m === 'string' ? m : m.id;
        if (!id || seen.has(id))
            continue;
        seen.add(id);
        var rawProvider = (typeof m === 'object' && m.provider) || (String(id).includes('/') ? String(id).split('/')[0] : 'other');
        out.push({
            id: String(id),
            name: (typeof m === 'object' && m.name) || prettyModelName(id),
            provider: String(rawProvider).toLowerCase(),
            context: (typeof m === 'object' && +m.context) || 0,
            aliases: (typeof m === 'object' && Array.isArray(m.aliases)) ? m.aliases : [],
        });
    }
    return out;
}
/* Seed synchronously from cache so the picker is usable on first paint. */
try {
    var c = JSON.parse(localStorage.getItem('musa_models_v1') || 'null');
    _models = (c && Array.isArray(c.list) && c.list.length) ? c.list : MODEL_FALLBACK.slice();
}
catch {
    _models = MODEL_FALLBACK.slice();
}
/* ═══════════════════════════════════════

   MODEL DOT COLOR HELPER — provided by fragment 01 (providerDotColor)

   ════════════════════════════════════════ */
/* ═══════════════════════════════════════

   MODEL SELECTOR RENDERER

   ════════════════════════════════════════ */
function modelProviderMark(provider) {
    var p = String(provider || 'other').toLowerCase();
    var mark = p === 'openai' || p === 'gpt' ? '<path d="M12 3.5a4 4 0 0 1 3.9 3.1 4 4 0 0 1 2.2 6.9 4 4 0 0 1-4.9 5.8 4 4 0 0 1-6.4-3.2 4 4 0 0 1-2.2-6.9 4 4 0 0 1 4.9-5.8A4 4 0 0 1 12 3.5Z"/><path d="m8.4 8.2 7.2 7.6M15.6 8.2l-7.2 7.6"/>'
        : p === 'anthropic' || p === 'claude' ? '<path d="M7 4h3l5 16h-3L7 4Zm6 0h3l-3 8h-3l3-8Z"/>'
            : p === 'google' || p === 'gemini' ? '<path d="m12 2 1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>'
                : p === 'deepseek' ? '<path d="M4 15.5c1.9-5.7 5.4-8.7 9.1-8.7 3.1 0 5.1 1.8 6.9 4.7-2.2-.9-4.1-.5-5.5 1.1-1.5 1.8-3.3 2.8-5.5 2.8H4Z"/><circle cx="15.5" cy="9.5" r="1"/>'
                    : p === 'mistral' ? '<path d="m5 5 3 3 4-4 4 4 3-3v14H5V5Z"/><path d="M8 12h8M8 16h8"/>'
                        : '<circle cx="12" cy="12" r="7"/><path d="M9 12h6M12 9v6"/>';
    return '<span class="model-mark model-mark-' + esc(p) + '" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + mark + '</svg></span>';
}
let renderedModelOptions = "";
function renderModelPicker(searchValue) {
    var cfg = getAIConfig();
    var customModels = aiConfigured() ? aiProviderModels(cfg.provider).map(function (m) {
        return { ...m, provider: cfg.provider };
    }) : [];
    var offline = !navigator.onLine;
    var models = customModels.length ? customModels : _models;
    if (offline)
        models = LOCAL_MODEL_CATALOG;
    var activeModel = !offline && customModels.length ? (cfg.model || selectedModel) : selectedModel;
    var query = String(searchValue || '').toLowerCase().trim();
    var displayed = models.filter(function (m) {
        return !query || [m.name, m.id, m.provider, m.blurb].some(value => String(value || '').toLowerCase().includes(query));
    });
    var items = [];
    const groups = new Map();
    for (const model of displayed) {
        const provider = model.provider || 'other';
        if (!groups.has(provider))
            groups.set(provider, []);
        groups.get(provider).push(model);
    }
    displayed = Array.from(groups.values()).flat();
    let previousProvider = '';
    for (var i = 0; i < displayed.length; i++) {
        var m = displayed[i];
        if (m.provider !== previousProvider) {
            previousProvider = m.provider;
            items.push('<div class="model-provider-heading" role="presentation">' + esc(PROVIDER_LABEL[m.provider] || m.provider || 'Other') + '</div>');
        }
        var sel = m.id === activeModel;
        var lim = isModelLimited(m.id);
        var localState = window.musaLocalModelStatus?.[m.id];
        var localStatus = localState?.status === 'downloading' ? 'Downloading · ' + Math.round(localState.percent || 0) + '%' : localState?.status === 'error' ? 'Download failed · retry' : localState?.cached ? 'Downloaded · ready offline' : null;
        var sub = localStatus || (m.blurb || MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider);
        var localProgress = localState && (localState.status === 'downloading' || localState.cached) ? '<span class="model-opt-progress" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, localState.percent || (localState.cached ? 100 : 0))) + '%"></i></span>' : '';
        items.push('<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + (localState?.cached ? ' local-ready' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + modelProviderMark(m.provider) + '<span class="model-opt-main">' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + localProgress + '</span>' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '</button>');
    }
    var html = items.join('');
    var listEl = $('modelList');
    const nextOptions = html || '<div class="model-empty">No models available.</div>';
    if (listEl && nextOptions !== renderedModelOptions) {
        listEl.innerHTML = nextOptions;
        renderedModelOptions = nextOptions;
    }
    var cnt = $('modelCount');
    if (cnt)
        cnt.textContent = offline ? displayed.length + ' offline models · cache-aware' : displayed.length + ' models available';
}
let catalogLoading = false;
async function refreshPickerCatalog(force = false) {
    if (catalogLoading || aiConfigured() || !navigator.onLine || !window.puter?.ai?.listModels)
        return;
    if (!force && Date.now() - _modelsLoadedAt < 300000)
        return;
    catalogLoading = true;
    try {
        const response = await puter.ai.listModels();
        const list = normalizeModels(Array.isArray(response) ? response : response?.models);
        if (!list.length)
            throw new Error('Empty catalog');
        _models = list;
        _modelsLoadedAt = Date.now();
        try {
            localStorage.setItem('musa_models_v1', JSON.stringify({ list }));
        }
        catch { }
        if ($('modelDrop').classList.contains('on'))
            renderModelPicker($('modelSearchInput').value);
    }
    catch {
        if (force)
            toast('Could not refresh models. Showing the saved catalog.');
    }
    finally {
        catalogLoading = false;
    }
}
$('modelRefreshBtn').onclick = () => refreshPickerCatalog(true);
function openModelDrop() {
    var drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.inert = false;
    drop.classList.add('on');
    if (btn)
        btn.setAttribute('aria-expanded', 'true');
    let input = $('modelSearchInput');
    if (input && window.musaUiElement && !input.dataset.slot) {
        const enhanced = window.musaUiElement('input', 'model-search-input', { type: 'search', id: 'modelSearchInput', placeholder: 'Search models…', 'aria-label': 'Search models', autoComplete: 'off' });
        input.replaceWith(enhanced);
        input = enhanced;
    }
    if (input) {
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-controls', 'modelList');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-expanded', 'true');
        input.value = '';
        input.oninput = () => renderModelPicker(input.value);
    }
    renderModelPicker('');
    if (input && matchMedia('(pointer: fine)').matches)
        input.focus({ preventScroll: true });
    else if (!input)
        btn?.focus({ preventScroll: true });
    void refreshPickerCatalog();
}
function closeModelDrop() {
    var drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.inert = true;
    drop.classList.remove('on');
    $('modelSearchInput')?.setAttribute('aria-expanded', 'false');
    if (btn)
        btn.setAttribute('aria-expanded', 'false');
}
$('modelBtn').onclick = function (e) {
    e.stopPropagation();
    $('modelDrop').classList.contains('on') ? closeModelDrop() : openModelDrop();
};
document.addEventListener('click', function (e) {
    if (!$('modelDrop').contains(e.target) && !$('modelBtn').contains(e.target))
        closeModelDrop();
}, true);
document.addEventListener('keydown', e => {
    const drop = $('modelDrop');
    if (e.key !== 'Escape' || !drop.classList.contains('on'))
        return;
    const restoreFocus = drop.contains(document.activeElement);
    closeModelDrop();
    if (restoreFocus)
        $('modelBtn').focus();
});
// Model option selection via event delegation on modelList
var modelListEl = $('modelList');
if (modelListEl) {
    modelListEl.addEventListener('click', function (e) {
        var opt = e.target.closest('.model-opt');
        if (opt && opt.dataset.model) {
            var modelId = opt.dataset.model;
            var localEntry = LOCAL_MODEL_CATALOG.find(function (m) { return m.id === modelId; });
            if (localEntry) {
                closeModelDrop();
                if (window.musaLocalModelStatus?.[modelId]?.cached) {
                    applyModelUI(modelId);
                    setSetting('offlineModel', modelId, false);
                    $('modelBtn').focus();
                }
                else {
                    window.musaLocalPrepareModel?.(modelId).catch(function () { });
                }
                return;
            }
            if (aiConfigured()) {
                const cfg = getAIConfig();
                const picked = modelId;
                setAIConfig({ ...cfg, model: picked });
            }
            applyModelUI(modelId);
            setSetting('model', modelId);
            closeModelDrop();
        }
    });
}
function syncConnectivityModel() {
    if (navigator.onLine) {
        if (isLocalModel(selectedModel)) {
            const preferred = getSetting('model', null);
            applyModelUI(isLocalModel(preferred) ? null : preferred);
        }
    }
    else {
        const cached = window.musaLocalModelStatus;
        const preferred = getSetting('offlineModel', null);
        const ready = LOCAL_MODEL_CATALOG.find(model => cached?.[model.id]?.cached);
        applyModelUI(cached?.[preferred]?.cached ? preferred : ready?.id || LOCAL_MODEL_CATALOG[0].id);
    }
    $('modelBtn')?.setAttribute('data-connectivity', navigator.onLine ? 'online' : 'offline');
    if ($('modelDrop')?.classList.contains('on'))
        renderModelPicker($('modelSearchInput')?.value || '');
}
window.addEventListener('online', syncConnectivityModel);
window.addEventListener('offline', syncConnectivityModel);
window.addEventListener('musa-local-cache-change', syncConnectivityModel);
syncConnectivityModel();
/* ═══════════════════════════════════════

   MODEL OPT NAVIGATION

   ════════════════════════════════════════ */
function modelOpts() {
    var list = $('modelList');
    return list ? Array.from(list.querySelectorAll('.model-opt')).filter(function (opt) {
        return opt instanceof HTMLElement;
    }) : [];
}
function focusModelOpt(dir) {
    var opts = modelOpts();
    if (!opts.length)
        return;
    var active = document.activeElement;
    var i = active instanceof HTMLElement ? opts.indexOf(active) : -1;
    var next = i === -1 ? (dir > 0 ? 0 : opts.length - 1) : Math.min(opts.length - 1, Math.max(0, i + dir));
    opts[next].focus();
}
/* ═══════════════════════════════════════

   RATE-LIMIT FALLBACK

   ═══════════════════════════════════════ */
function pickFallbackModel(exclude) {
    var seen = new Set();
    var order = [...RECOMMENDED_IDS, ..._models.map(function (m) { return m.id; })];
    for (var id of order) {
        if (!id || id === exclude || seen.has(id))
            continue;
        seen.add(id);
        if (modelEntry(id) && !isModelLimited(id))
            return id;
    }
    return null;
}
let _puterLimitNoticeAt = 0;
function openConnectionsFromLimit() {
    openProfile();
    openSettingsPage('connection');
}
function markModelLimited(id, dailyQuota = false) {
    id = id || selectedModel;
    if (!id || _limitedModels.has(id))
        return false;
    var restoreIn = dailyQuota
        ? Math.max(60 * 1000, (typeof getUsage === 'function' ? getUsage().resetAt : nextMidnight()) - Date.now())
        : 5 * 60 * 1000;
    _limitedModels.set(id, Date.now() + restoreIn);
    renderModelPicker('');
    var next = pickFallbackModel(id);
    if (next) {
        applyModelUI(next);
        setSetting('model', selectedModel);
    }
    if (dailyQuota) {
        if (Date.now() - _puterLimitNoticeAt > 60000) {
            _puterLimitNoticeAt = Date.now();
            var resetLabel = typeof resetTimeStr === 'function' ? resetTimeStr() : 'after your usage reset';
            var nextLabel = next ? ' Switched to ' + modelLabel(next) + '.' : '';
            toast('Puter usage for ' + modelLabel(id) + ' is used up.' + nextLabel + ' Your allowance ' + resetLabel.toLowerCase() + '. Use another connection in Settings → Connections to keep going.', 'warn', 10000, 'toast', {
                label: 'Connections',
                handler: openConnectionsFromLimit,
            });
        }
    }
    else if (next) {
        toast(modelLabel(id) + ' limit reached — switched to ' + modelLabel(next), 'err', 5500, 'toast', {
            label: 'Retry', handler: function () { if (!isModelLimited(id)) {
                applyModelUI(id);
                setSetting('model', id);
            } }
        });
    }
    else {
        toast(modelLabel(id) + ' is rate-limited — try again in a few minutes', 'err', 6000);
    }
    updateRateLimitChip();
    setTimeout(function () {
        _limitedModels.delete(id);
        renderModelPicker('');
        updateRateLimitChip();
        toast(modelLabel(id) + ' is available again', 'ok');
    }, restoreIn);
    return !!next;
}
/* ═══════════════════════════════════════

   DOC PREPARING HTML

   ═══════════════════════════════════════ */
var DOC_PREPARING_HTML = '<div class="doc-preparing">' +
    '<svg class="doc-prep-spin" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle class="doc-prep-track" cx="12" cy="12" r="9"></circle>' +
    '<circle class="doc-prep-arc" cx="12" cy="12" r="9"></circle>' +
    '</svg><span>Preparing document…</span></div>';
/* ═══════════════════════════════════════

   STREAMING PROSE

   ═══════════════════════════════════════ */
function setStreamingProse(prose, text, docMode) {
    if (!prose)
        return;
    if (docMode || /\[DOCUMENT\]/i.test(text)) {
        if (!prose.querySelector('.doc-preparing'))
            prose.innerHTML = DOC_PREPARING_HTML;
    }
    else {
        const visible = visibleRenderProse(text);
        const cardPending = /^[ \t]{0,3}```musa-render[ \t]*\r?$/im.test(text);
        const html = renderMarkdown(visible);
        let skeleton = prose.querySelector('.render-skeleton');
        if (!cardPending) {
            prose.innerHTML = html;
        }
        else {
            let copy = prose.querySelector('.render-stream-copy');
            if (!copy) {
                copy = document.createElement('div');
                copy.className = 'render-stream-copy';
                prose.replaceChildren(copy);
            }
            if (copy.innerHTML !== html)
                copy.innerHTML = html;
            if (!skeleton) {
                skeleton = window.musaUiElement?.('card', 'render-skeleton') || document.createElement('div');
                skeleton.classList.add('render-skeleton');
                skeleton.setAttribute('role', 'status');
                const label = document.createElement('span');
                label.className = 'render-skeleton-label';
                label.textContent = 'Preparing interactive card…';
                skeleton.append(label);
                for (const kind of ['title', 'row', 'row']) {
                    const shape = window.musaUiElement?.('skeleton', 'render-skeleton-' + kind) || document.createElement('span');
                    shape.classList.add('render-skeleton-' + kind);
                    shape.setAttribute('aria-hidden', 'true');
                    skeleton.append(shape);
                }
                prose.append(skeleton);
            }
        }
    }
}
/* Local Gemma turns use the same composer, chat id, Recent list, and saveChat()
   path as cloud turns. The selected model is stamped on the assistant message
   so a conversation can switch between offline and online models. */
async function callLocalAI(userMsg) {
    const latest = String(userMsg || '').trim();
    if (!latest) {
        devLog('Offline model skipped — empty user prompt', 'warn');
        setBusy(false);
        return;
    }
    if (typeof window.musaLocalGenerate !== 'function') {
        renderMsg('The offline model runtime is still loading. Try again in a moment.', 'ai', true);
        setBusy(false);
        return;
    }
    window.__aiRunning = true;
    showTyping();
    try {
        const context = [];
        const parent = activeBranch && chatId ? store().chats.find(c => c.id === chatId) : null;
        const branch = parent?.branches?.find(b => b.id === activeBranch);
        const history = branch ? [...parent.msgs.slice(0, branch.forkIndex + 1), ...chatMsgs] : chatMsgs;
        history.forEach(m => {
            if (!m || !String(m.text || '').trim())
                return;
            const role = m.role === 'ai' || m.role === 'assistant' ? 'assistant' : 'user';
            context.push({ role, content: String(m.text) });
        });
        const last = context[context.length - 1];
        /* The send path normally inserts the user turn before calling us. Keep
           this guard so retries and model switches cannot invoke Gemma with an
           empty or stale prompt. */
        if (last?.role === 'user')
            last.content = latest;
        else {
            context.push({ role: 'user', content: latest });
        }
        const text = await window.musaLocalGenerate(context, selectedModel);
        removeTyping();
        const ts = new Date().toISOString();
        chatMsgs.push({ role: 'ai', text, tone: currentTone, ts, model: selectedModel, local: true });
        renderMsg(text, 'ai', true, null, currentTone, chatMsgs.length - 1, false, ts, selectedModel);
        await saveChat();
        renderHistory();
    }
    catch (err) {
        removeTyping();
        devLog('Offline model error: ' + ((err && err.message) || err), 'err');
        showRetryableReply((err && err.message) || 'The offline model could not reply on this device.', () => callLocalAI(userMsg));
    }
    finally {
        window.__aiRunning = false;
        setBusy(false);
    }
}
/* ═══════════════════════════════════════

   AI CALL LOGIC

   ═══════════════════════════════════════ */
function showRetryableReply(message, retry) {
    const failedChat = chatId;
    const failedBranch = activeBranch;
    const lastMessage = chatMsgs.at(-1);
    const row = renderMsg(message, 'ai', true);
    row.classList.add('has-retry');
    const actions = row.querySelector('.msg-actions') || row.querySelector('.msg-body');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'msg-act reply-retry';
    button.textContent = 'Retry';
    button.onclick = () => {
        if (busy || window.__aiRunning) {
            toast('Wait for the current reply to finish.');
            return;
        }
        if (chatId !== failedChat || activeBranch !== failedBranch || chatMsgs.at(-1) !== lastMessage) {
            toast('This request is no longer the latest message.', 'warn');
            return;
        }
        row.remove();
        _userScrolled = false;
        retry();
    };
    actions?.appendChild(button);
}
async function callAI(userMsg, imgDataUrl, isRegen, rawWebQuery, previousSources = [], searchQueries = []) {
    if (window.__aiRunning) {
        devLog('callAI ignored — already generating', 'warn');
        return;
    }
    if (_rateRetryTimer) {
        clearTimeout(_rateRetryTimer);
        _rateRetryTimer = null;
    }
    window.__aiRunning = true;
    const originalRequest = rawWebQuery ?? userMsg;
    const lookup = /(?:^\/search\b|\b(?:search|look up|research|browse)\b)/i.test(originalRequest);
    const exportRequested = /\b(?:export|download|save as)\b|\b(?:as|create|generate|make|write)\s+(?:an?\s+)?(?:pdf|docx?|odt|word document|document)\b/i.test(originalRequest);
    var wantsDoc = !!documentIntent(originalRequest) && (!lookup || exportRequested);
    var sysPrompt = buildSysPrompt();
    if (!wantsDoc)
        sysPrompt += '\nAnswer directly in chat. Do not call write_document or wrap the reply in document markers.';
    var contextMsgs = [...chatMsgs];
    if (activeBranch && chatId) {
        try {
            var _c = store().chats.find(function (x) { return x.id === chatId; });
            var _br = _c && (_c.branches || []).find(function (b) { return b.id === activeBranch; });
            if (_br && _c.msgs) {
                var _shared = _c.msgs.slice(0, (_br.forkIndex + 1));
                contextMsgs = [..._shared, ...contextMsgs];
            }
        }
        catch { /* keep current-thread context only */ }
    }
    var MAX_HISTORY_IMAGES = 2;
    var _priorImgIdx = contextMsgs
        .map(function (m, i) { return (m.role === 'user' && m.img && i !== contextMsgs.length - 1 ? i : -1); })
        .filter(function (i) { return i >= 0; });
    var _visionKeep = new Set(_priorImgIdx.slice(-MAX_HISTORY_IMAGES));
    var messages = [
        { role: 'system', content: sysPrompt },
        ...contextMsgs.map(function (m, i) {
            var role = m.role === 'user' ? 'user' : 'assistant';
            if (role === 'user' && m.img && _visionKeep.has(i)) {
                return { role, content: [{ type: 'text', text: m.text || ' ' }, { type: 'image_url', image_url: { url: m.img } }] };
            }
            return { role, content: m.text };
        }),
    ];
    if (messages.length > 0) {
        var lastUserMsg = messages[messages.length - 1];
        if (lastUserMsg.role === 'user') {
            lastUserMsg.content = imgDataUrl
                ? [{ type: 'text', text: userMsg }, { type: 'image_url', image_url: { url: imgDataUrl } }]
                : userMsg;
        }
    }
    setBusy(true);
    _userScrolled = false;
    const activity = createResponseActivity();
    const sources = previousSources;
    const collectSources = lookup => {
        if (lookup.query && searchQueries.length < 3 && !searchQueries.includes(lookup.query)) {
            searchQueries.push(lookup.query);
        }
        mergeWebSources(sources, lookup.page
            ? [{ url: lookup.page.url, title: lookup.page.title, snippet: lookup.page.text }]
            : lookup.results);
    };
    let activityComplete = false;
    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var _signal = controller ? controller.signal : undefined;
    _stopSignal = function () {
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
    var _watchdog = null;
    var armWatchdog = function () {
        clearTimeout(_watchdog);
        _watchdog = setTimeout(function () {
            devLog('Response watchdog tripped (90s) — forcing release', 'err');
            abortRequested = true;
            if (controller)
                try {
                    controller.abort();
                }
                catch { }
        }, 90000);
    };
    var fullText = '';
    var streamed = false, streamDirty = false, lastFlush = 0;
    /* One model turn. The first turn paints into the visible streaming row;
  
       intermediate agent turns are gathered silently so tool traffic cannot
  
       flicker the UI or confuse the single final render. */
    var modelTurn = async function (msgs, display) {
        streamDirty = false;
        lastFlush = 0;
        activity.report('Waiting for the model…');
        armWatchdog();
        var res = await aiChat(msgs, { model: selectedModel, signal: _signal, stream: true });
        if (res && typeof res[Symbol.asyncIterator] === 'function') {
            var text = '';
            var prose = null;
            var flush = function (force) {
                if (!streamDirty || !prose)
                    return;
                var now = Date.now();
                if (!force && now - lastFlush < 60)
                    return;
                lastFlush = now;
                streamDirty = false;
                setStreamingProse(prose, text, wantsDoc);
                if (!_userScrolled)
                    scrollBot(false);
            };
            for await (var part of res) {
                if (abortRequested)
                    break;
                var t = part?.text;
                if (typeof t !== 'string' || !t)
                    continue;
                if (display && !streamed) {
                    activity.report('Writing the reply…');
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
    };
    try {
        if (rawWebQuery !== undefined) {
            const commandPrompt = await resolveWebCommand(rawWebQuery, userMsg, _signal, activity.report, collectSources);
            userMsg = await autoWebPrompt(commandPrompt, rawWebQuery, _signal, activity.report, collectSources);
            if (abortRequested)
                return;
            const last = messages[messages.length - 1];
            if (last?.role === 'user') {
                if (Array.isArray(last.content))
                    last.content[0].text = userMsg;
                else
                    last.content = userMsg;
            }
        }
        showTyping();
        fullText = await modelTurn(messages, true);
        removeTyping();
        removeStreaming();
        if (activeToolList().length && fullText.trim() && !abortRequested) {
            if (parseToolCalls(fullText).length)
                showTyping();
            try {
                var agent = await runAgentLoop({
                    messages: messages,
                    firstText: fullText.trim(),
                    callModel: function (msgs) { return modelTurn(msgs, false); },
                    signal: _signal,
                    report: activity.report,
                    collectSources,
                    allowDocument: wantsDoc,
                });
                fullText = agent.text;
            }
            catch (e) {
                devLog('Agent loop failed: ' + ((e && e.message) || e), 'err');
                if (!abortRequested)
                    throw e;
                fullText = '';
            }
            finally {
                removeTyping();
            }
        }
        if (abortRequested) {
            if (fullText.trim())
                renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed);
            else
                devLog('Generation stopped by user', 'ok');
            _modelRetryDepth = 0;
            return;
        }
        if (/^[ \t]{0,3}```musa-render(?:[ \t]*\r?$)/im.test(fullText))
            fullText = await repairRenderReply(fullText, _signal, activity.report);
        if (abortRequested)
            return;
        renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed);
        activity.finish(fullText.trim() ? 'Response complete' : 'No reply received');
        activityComplete = true;
        _modelRetryDepth = 0;
        return;
    }
    catch (err) {
        removeStreaming();
        removeTyping();
        if (abortRequested || (err && err.name === 'AbortError')) {
            if (fullText.trim())
                renderFinal(fullText.trim(), currentTone, chatMsgs.length, !streamed);
            else
                devLog('Generation stopped.', 'ok');
            activity.finish('Response stopped');
            activityComplete = true;
            _modelRetryDepth = 0;
            return;
        }
        if (isRateLimitError(err && err.message)) {
            var dailyQuota = typeof isPuterUsageLimitError === 'function' && isPuterUsageLimitError(err);
            var switched = aiConfigured() ? false : markModelLimited(selectedModel, dailyQuota);
            _modelRetryDepth++;
            if (!switched || _modelRetryDepth > 3) {
                _modelRetryDepth = 0;
                devLog('Rate limit: no alternative model available', 'err');
                removeTyping();
                showRetryableReply(aiConfigured() ? err.message : 'That model is at its limit. Try again later or choose another model.', () => callAI(userMsg, imgDataUrl, isRegen, rawWebQuery, sources, searchQueries));
                activity.finish('Response failed');
                activityComplete = true;
                return;
            }
            _rateRetryTimer = setTimeout(function () {
                _rateRetryTimer = null;
                callAI(userMsg, imgDataUrl, isRegen, undefined, sources, searchQueries);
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
        showRetryableReply('Something went wrong: ' + ((err && err.message) || 'unknown error — please try again.'), () => callAI(userMsg, imgDataUrl, isRegen, rawWebQuery, sources, searchQueries));
        activity.finish('Response failed');
        activityComplete = true;
    }
    finally {
        clearTimeout(_watchdog);
        if (!activityComplete) {
            if (abortRequested)
                activity.finish('Response stopped');
            else
                activity.remove();
        }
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
    function renderFinal(text, tone, aiIdx, animate) {
        if (!text) {
            devLog('AI returned empty', 'err');
            renderMsg('The AI returned an empty response. Try again.', 'ai', true);
            return null;
        }
        if (!wantsDoc && /\[DOCUMENT\]/i.test(text))
            text = cleanPartialDoc(text);
        var marked = wantsDoc && parseDocBlock(text);
        var parsed = marked || (wantsDoc && makeDocFromReply(originalRequest, text));
        var effText = parsed ? parsed.content : text;
        var finalText = (!marked && parsed)
            ? '[DOCUMENT]\ntype: ' + parsed.type + '\ntitle: ' + parsed.title + '\n[CONTENT]\n' + parsed.content + '\n[END DOCUMENT]'
            : text;
        var ts = new Date().toISOString();
        chatMsgs.push({ role: 'ai', text: finalText, tone, ts, model: selectedModel, ...(sources.length ? { sources, searchQueries } : {}) });
        renderMsg(finalText, 'ai', animate, null, tone, aiIdx, false, ts, selectedModel, null, sources, searchQueries);
        if (!abortRequested && !parsed) {
            try {
                if (getSetting('autospeak', false))
                    speakText(text);
            }
            catch { }
        }
        applyCode($('chat').querySelector('.msg.ai:last-child .msg-prose'));
        addFollowups(effText, ts, chatId).catch(function () { });
        trackUsage(userMsg.length, text.length);
        saveChat().catch(function (e) { devLog('saveChat failed: ' + (e && e.message || e), 'err'); });
        /* Quietly mine this exchange for durable facts (throttled, mini model). */
        learnFromExchange(userMsg, effText, chatId).catch(function () { });
        return ts;
    }
}
/* ═══════════════════════════════════════

   RATE-LIMIT CHIP

   ═══════════════════════════════════════ */
function updateRateLimitChip() {
    document.querySelectorAll('.rate-restore-chip').forEach(function (el) { el.remove(); });
    if (!_limitedModels.size)
        return;
    var soonest = Infinity, soonestId = null;
    _limitedModels.forEach(function (at, id) { if (at < soonest) {
        soonest = at;
        soonestId = id;
    } });
    if (!soonestId)
        return;
    var mins = Math.max(1, Math.ceil((soonest - Date.now()) / 60000));
    var eta = mins >= 60 ? Math.ceil(mins / 60) + 'h' : mins + 'm';
    var chip = document.createElement('span');
    chip.className = 'rate-restore-chip';
    chip.id = 'rateLimitChip';
    chip.title = modelLabel(soonestId) + ' restores in about ' + (mins >= 60 ? Math.ceil(mins / 60) + ' hours' : mins + ' min');
    chip.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>' + eta;
    var modelPick = document.querySelector('.model-pick');
    if (modelPick)
        modelPick.appendChild(chip);
}
/* ═══════════════════════════════════════

   RATE LIMIT ERROR CHECK

   ═══════════════════════════════════════ */
function isRateLimitError(msg) {
    var m = String(msg || '').toLowerCase();
    return m.includes('rate limit') || m.includes('rate_limit') || m.includes('rate-limited') ||
        m.includes('rate_limit_error') || m.includes('too many requests') ||
        m.includes('usage limit') || m.includes('usage quota') ||
        m.includes('resource exhausted') || m.includes('limit exceeded') ||
        m.includes('insufficient_quota') || m.includes('quota exceeded') ||
        /\b429\b/.test(m);
}
