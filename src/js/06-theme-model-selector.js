"use strict";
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
        themeMeta.setAttribute('content', theme === 'dark' ? '#000000' : '#f8f8fc');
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
    const isLight = document.body.getAttribute('data-theme') === 'light';
    const activeTheme = isLight ? 'light' : 'dark';
    const label = 'Switch to ' + (isLight ? 'dark' : 'light') + ' theme';
    for (const button of [$('authThemeBtn'), $('profThemeBtn')]) {
        if (!button)
            continue;
        if (button.dataset.theme !== activeTheme) {
            button.innerHTML = isLight ? AUTH_THEME_ICON_LIGHT : AUTH_THEME_ICON_DARK;
            button.dataset.theme = activeTheme;
        }
        button.setAttribute('aria-pressed', String(isLight));
        button.setAttribute('aria-label', label);
        button.title = label;
    }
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
    if (btn) {
        applyDevCollapsed(getSetting('devcollapsed', false));
        btn.onclick = () => {
            const collapsed = btn.getAttribute('aria-expanded') === 'true';
            setSetting('devcollapsed', collapsed, false);
            applyDevCollapsed(collapsed);
        };
    }
    const exportBtn = $('devExportBtn');
    if (exportBtn)
        exportBtn.onclick = () => exportDevLog();
    const clearBtn = $('devClearBtn');
    if (clearBtn)
        clearBtn.onclick = () => clearDevLog();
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
const phoneSlots = ['phoneHome', 'phoneProjects', 'phoneMore'];
function phoneDefaults() {
    return [...phoneSlots, ...Array.from(document.querySelectorAll('#moreScreen .more-card:not([data-swap])'))
            .filter(card => !card.hidden).map(card => card.id)];
}
function phoneLayout() {
    const saved = getSetting('phoneShortcuts', []);
    const layout = phoneDefaults();
    if (!Array.isArray(saved))
        return layout;
    // Older preferences contain only the three bar entries. Replaying them
    // as swaps also recovers the displaced destinations in the More grid.
    const used = new Set();
    saved.forEach((id, index) => {
        if (index >= layout.length || !id || used.has(id))
            return;
        const source = layout.indexOf(id);
        if (source < 0 || source < index)
            return;
        used.add(id);
        [layout[index], layout[source]] = [id, layout[index]];
    });
    return layout;
}
function shortcutLabel(button) {
    return button.getAttribute('aria-label') || button.textContent.trim();
}
function refreshPhoneShortcuts() {
    const layout = phoneLayout();
    document.querySelectorAll('#moreScreen [data-swap]').forEach(el => el.remove());
    document.querySelectorAll('#moreScreen .swapped-out').forEach(el => el.classList.remove('swapped-out'));
    phoneDefaults().forEach((id, index) => {
        const original = $(id);
        const target = $(layout[index]);
        const inBar = index < phoneSlots.length;
        if (inBar) {
            original.hidden = target !== original;
            document.getElementById(id + 'Shortcut')?.remove();
        }
        if (target === original)
            return;
        const button = document.createElement('button');
        button.type = 'button';
        const label = shortcutLabel(target);
        button.setAttribute('aria-label', label);
        button.title = label;
        if (inBar) {
            button.id = id + 'Shortcut';
            if (phoneSlots.includes(target.id)) {
                button.dataset.destination = target.id;
                if (target.hasAttribute('aria-current'))
                    button.setAttribute('aria-current', 'page');
            }
        }
        else {
            original.classList.add('swapped-out');
            button.className = 'more-card';
            button.dataset.swap = target.id;
            const title = document.createElement('span');
            title.className = 'more-card-title';
            title.textContent = label;
            button.append(title);
            wirePhoneShortcut(button);
        }
        button.append(target.querySelector('svg').cloneNode(true));
        button.onclick = () => target.id === 'phoneMore' && !inBar ? choosePhoneSlot(button) : target.click();
        if (target.hasAttribute('aria-pressed'))
            button.setAttribute('aria-pressed', target.getAttribute('aria-pressed'));
        original.after(button);
    });
}
function choosePhoneSlot(card) {
    const layout = phoneLayout();
    const from = layout.indexOf(card.dataset.swap || card.id);
    if (from < 0)
        return;
    const label = card.textContent.trim();
    openModal(label, `<div class="shortcut-picker">
    <p>Choose a shortcut to swap</p>
    <div class="shortcut-positions">${phoneSlots.map((_, i) => {
        const target = $(layout[i]);
        const name = target.getAttribute('aria-label') || target.textContent.trim();
        return `<button type="button" data-position="${i}" aria-label="Swap with ${esc(name)}">${target.querySelector('svg').outerHTML}
        <span>${esc(name)}</span></button>`;
    }).join('')}</div>
    <button type="button" id="resetPhoneSlots">Restore defaults</button>
  </div>`);
    const save = (next) => {
        setSetting('phoneShortcuts', next, false);
        refreshPhoneShortcuts();
        closeModal();
        const hint = document.querySelector('.phone-shortcut-hint span');
        if (hint) {
            hint.textContent = 'Bottom navigation updated';
            window.setTimeout(() => { hint.textContent = 'Hold a card to customize the bottom bar'; }, 1800);
        }
    };
    document.querySelectorAll('.shortcut-positions button').forEach((button, index) => {
        button.onclick = () => {
            [layout[index], layout[from]] = [layout[from], layout[index]];
            save(layout);
        };
    });
    $('resetPhoneSlots').onclick = () => save([]);
}
function wirePhoneShortcut(card) {
    const phone = () => matchMedia('(max-width: 767px)').matches;
    let timer = 0, x = 0, y = 0, held = false;
    const cancel = () => window.clearTimeout(timer);
    const pick = () => {
        cancel();
        if (!phone() || held || !card.getClientRects().length)
            return;
        held = true;
        // Touch release can retarget the synthetic click to the newly opened backdrop.
        const release = new AbortController();
        document.addEventListener('click', event => {
            release.abort();
            if (event.detail) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }, { capture: true, signal: release.signal });
        document.addEventListener('pointerdown', () => release.abort(), { capture: true, signal: release.signal });
        choosePhoneSlot(card);
    };
    card.addEventListener('pointerdown', event => {
        cancel();
        held = false;
        if (!phone() || !event.isPrimary || event.button !== 0)
            return;
        x = event.clientX;
        y = event.clientY;
        timer = window.setTimeout(pick, 500);
    });
    card.addEventListener('pointermove', event => {
        if (Math.hypot(event.clientX - x, event.clientY - y) > 10)
            cancel();
    });
    for (const event of ['pointerup', 'pointercancel', 'pointerleave'])
        card.addEventListener(event, cancel);
    card.addEventListener('contextmenu', event => {
        if (!phone())
            return;
        event.preventDefault();
        if (event instanceof PointerEvent && event.pointerType === 'touch')
            return;
        held = false;
        pick();
    });
}
function reorderPhoneBar() {
    const layout = phoneLayout();
    const buttons = layout.slice(0, phoneSlots.length).map((id, index) => {
        const target = $(id);
        return `<button type="button" data-reorder="${index}" aria-pressed="false">${target.querySelector('svg').outerHTML}<span>${esc(shortcutLabel(target))}</span></button>`;
    });
    openModal('Bottom navigation', `<div class="shortcut-picker">
    <p>Drag a shortcut or tap two to swap their positions.</p>
    <div class="shortcut-positions">${buttons.join('')}</div>
    <button type="button" id="resetPhoneSlots">Restore defaults</button>
  </div>`);
    const save = (next) => {
        setSetting('phoneShortcuts', next, false);
        refreshPhoneShortcuts();
        closeModal();
        toast('Bottom navigation updated', 'ok');
    };
    let selected = -1;
    const swap = (a, b) => {
        [layout[a], layout[b]] = [layout[b], layout[a]];
        save(layout);
    };
    const slots = Array.from(document.querySelectorAll('#modalBody [data-reorder]'));
    slots.forEach((button, index) => {
        button.onclick = () => {
            if (selected !== -1 && selected !== index)
                return swap(selected, index);
            selected = selected === index ? -1 : index;
            button.setAttribute('aria-pressed', String(selected === index));
        };
        button.onpointerdown = event => {
            if (event.button !== 0 || !event.isPrimary)
                return;
            button.setPointerCapture(event.pointerId);
        };
        const destination = (event) => slots.indexOf(document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-reorder]'));
        button.onpointermove = event => {
            if (!button.hasPointerCapture(event.pointerId))
                return;
            const to = destination(event);
            slots.forEach((slot, i) => slot.classList.toggle('swap-target', i === to && i !== index));
        };
        button.onlostpointercapture = () => slots.forEach(slot => slot.classList.remove('swap-target'));
        button.onpointerup = event => {
            if (!button.hasPointerCapture(event.pointerId))
                return;
            const to = destination(event);
            if (to === index)
                return;
            button.onclick = null;
            setTimeout(() => { if (button.isConnected)
                button.onclick = click; }, 0);
            if (to >= 0)
                swap(index, to);
        };
        const click = button.onclick;
    });
    $('resetPhoneSlots').onclick = () => save([]);
}
$('reorderPhoneBar')?.addEventListener('click', reorderPhoneBar);
function syncMorePageCards() {
    const agentCard = $('morePageAgent');
    if (agentCard)
        agentCard.setAttribute('aria-pressed', String(!!getSetting('agentmode', false)));
    const installCard = $('morePageInstall');
    const installButton = $('sbInstallBtn');
    if (installCard)
        installCard.hidden = !installButton || installButton.style.display === 'none';
    refreshPhoneShortcuts();
}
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
        $('moreShareBtn').hidden = inChat && $('mobileShareBtn').getClientRects().length > 0;
        if (chat && document.body.classList.contains('tablet-typing')) {
            for (const section of menu.querySelectorAll('[data-new-chat-section]'))
                section.hidden = true;
        }
        const title = tempChat ? 'Temporary chat' : titleText(chat?.title || 'Conversation');
        $('threadTitle').textContent = title;
        $('threadTitle').title = title;
        $('morePinBtn').querySelector('span').textContent = chat?.pinned ? 'Unpin' : 'Pin';
        $('moreProjectBtn').querySelector('span').textContent = chat?.projectId ? 'Move to project' : 'Add to project';
        $('moreTempBtn').hidden = view === 'home' && $('tempChatBtn').getClientRects().length > 0;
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
        if (window.matchMedia('(max-width: 767px)').matches)
            return;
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
    $('questionList').onclick = () => {
        close();
        const rows = Array.from(document.querySelectorAll('#chat .msg[data-role="user"]'));
        const bounds = $('chat').getBoundingClientRect();
        const anchor = bounds.top + bounds.height * .4;
        const positions = rows.map(row => row.getBoundingClientRect().top);
        const next = positions.findIndex(top => top > anchor + 3);
        const previous = positions.filter(top => top < anchor - 3).length - 1;
        const shortcuts = `<div class="question-steps">
      <button type="button" class="utility-pill" data-step="${previous}" ${previous < 0 ? 'disabled' : ''}>↑ Previous</button>
      <button type="button" class="utility-pill" data-step="${next}" ${next < 0 ? 'disabled' : ''}>↓ Next</button>
    </div>`;
        openModal('Jump to question', rows.length ? shortcuts + rows.map((row, i) => `<button type="button" class="gs-item" data-question="${i}"><span class="gs-time">${i + 1}</span> ${esc(row.querySelector('.msg-prose')?.textContent?.trim().slice(0, 160) || 'Attachment')}</button>`).join('') : '<p>No questions yet.</p>');
        document.querySelectorAll('#modalBody [data-question], #modalBody [data-step]').forEach(button => {
            button.onclick = () => {
                closeModal();
                const row = rows[Number(button.dataset.question ?? button.dataset.step)];
                const feed = $('chat');
                feed.scrollBy({ top: row.getBoundingClientRect().top - bounds.top - bounds.height * .4, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
                row.classList.add('pin-flash');
                setTimeout(() => row.classList.remove('pin-flash'), 1600);
            };
        });
    };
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
    const pageActions = {
        morePageCapsule: () => $('sbTimeCapsuleBtn')?.click(),
        morePageConnections: () => $('sbConnectionsBtn')?.click(),
        morePageCalculator: () => $('sbCalcBtn')?.click(),
        morePageAgent: () => { $('sbAgentBtn')?.click(); syncMorePageCards(); },
        morePageLocal: () => $('sbLocalBtn')?.click(),
        morePageShortcuts: () => $('sbShortcutsBtn')?.click(),
        morePageInstall: () => $('sbInstallBtn')?.click(),
        morePageSearch: () => $('sbSearchAll')?.click(),
    };
    for (const [id, action] of Object.entries(pageActions)) {
        const card = $(id);
        if (card)
            card.onclick = action;
        if (card?.matches('.more-card'))
            wirePhoneShortcut(card);
    }
    const settingsButton = $('moreSettingsBtn');
    if (settingsButton)
        settingsButton.onclick = () => openProfile();
    syncMorePageCards();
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
function getModelTier() {
    const stored = getSetting('modelTier', '');
    if (Object.hasOwn(MODEL_TIERS, stored))
        return stored;
    const legacy = getSetting('model', '');
    return legacy ? modelTierForId(legacy) : 'instant';
}
function tierModelOrder(tier = getModelTier()) {
    const cfg = getAIConfig();
    if (!navigator.onLine) {
        const models = LOCAL_MODEL_CATALOG.map(model => model.id);
        const cached = models.filter(id => window.musaLocalModelStatus?.[id]?.cached);
        if (tier !== 'instant')
            cached.reverse();
        return [...cached, ...models.filter(id => !cached.includes(id))];
    }
    if (aiConfigured()) {
        const available = connectionCatalogModels(cfg);
        const preset = aiProviderModels(cfg.provider).map(model => model.id);
        const preferred = TIER_PREFERENCES[cfg.provider]?.[tier] || [];
        const ids = cfg.provider === 'custom' ? available
            : available.length ? [...new Set([...preferred, ...preset])].filter(id => available.includes(id)) : preset;
        const fallback = cfg.model || AI_PROVIDERS[cfg.provider]?.model || 'custom-model';
        return rankTierModels(tier, cfg.provider, ids, fallback);
    }
    return rankTierModels(tier, 'puter', _models.map(model => model.id), MODEL_FALLBACK[0].id);
}
function defaultModelId() {
    const order = tierModelOrder();
    if (navigator.onLine && aiConfigured())
        return order[0];
    return order.find(id => !isModelLimited(id)) || order[0];
}
function applyModelUI(model = defaultModelId()) {
    selectedModel = model || defaultModelId();
    const tier = getModelTier();
    const picker = $('modelBtn');
    picker.querySelector('span').textContent = MODEL_TIERS[tier];
    picker.setAttribute('aria-label', 'Response model tier: ' + MODEL_TIERS[tier]);
    for (const option of tierMenuOptions)
        option.setAttribute('aria-checked', String(option.dataset.tier === tier));
    picker.title = modelLabel(selectedModel);
    if ($('profModelHint'))
        $('profModelHint').textContent = MODEL_TIERS[tier] + ' · ' + modelLabel(selectedModel);
    updateRateLimitChip();
}
function selectModelTier(tier) {
    if (!Object.hasOwn(MODEL_TIERS, tier))
        return;
    if (busy || window.__aiRunning)
        return;
    setSetting('modelTier', tier);
    syncConnectivityModel();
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
function modelEntry(id) {
    if (!id)
        return null;
    if (aiConfigured()) {
        var cfg = getAIConfig();
        var providerModel = aiProviderModels(cfg.provider).find(function (m) { return m.id === id; });
        if (providerModel)
            return { ...providerModel, provider: cfg.provider };
        if (cfg.model === id || connectionCatalogModels(cfg).includes(id))
            return { id, name: id, provider: cfg.provider, context: 0 };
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
/* Refresh availability without delaying the composer menu. */
let catalogLoading = false;
async function refreshPickerCatalog() {
    if (catalogLoading || aiConfigured() || !navigator.onLine || !window.puter?.ai?.listModels ||
        Date.now() - _modelsLoadedAt < 300000)
        return;
    catalogLoading = true;
    try {
        const response = await puter.ai.listModels();
        const list = normalizeModels(Array.isArray(response) ? response : response?.models);
        if (!list.length)
            return;
        _models = list;
        _modelsLoadedAt = Date.now();
        try {
            localStorage.setItem('musa_models_v1', JSON.stringify({ list }));
        }
        catch { }
        if (!busy && !window.__aiRunning)
            applyModelUI();
    }
    catch { /* Keep using the cached catalog. */ }
    finally {
        catalogLoading = false;
    }
}
const tierTrigger = $('modelBtn');
const tierMenu = $('composerTierMenu');
const tierMenuOptions = [...tierMenu.querySelectorAll('[data-tier]')];
const tierPicker = tierTrigger.parentElement;
function closeModelTierMenu(restoreFocus = false) {
    if (tierMenu.hidden)
        return;
    if (restoreFocus && tierMenu.contains(document.activeElement))
        tierTrigger.focus();
    tierTrigger.setAttribute('aria-expanded', 'false');
    tierMenu.hidden = true;
}
function openModelTierMenu(focusOption) {
    if (tierTrigger.disabled)
        return;
    tierTrigger.setAttribute('aria-expanded', 'true');
    tierMenu.hidden = false;
    if (focusOption)
        (tierMenuOptions.find(option => option.dataset.tier === getModelTier()) || tierMenuOptions[0]).focus();
}
function focusModelPicker() {
    if ($('main').dataset.page !== 'welcome')
        returnFromWorkspace();
    openModelTierMenu(true);
}
tierPicker.addEventListener('mousedown', event => {
    // Keep the composer expanded through the click, and keep the phone keyboard open.
    if (document.activeElement === $('inp'))
        event.preventDefault();
});
tierTrigger.addEventListener('click', event => {
    if (tierMenu.hidden)
        openModelTierMenu(event.detail === 0 || !matchMedia('(pointer: coarse)').matches || document.activeElement !== $('inp'));
    else
        closeModelTierMenu();
});
tierTrigger.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key))
        return;
    event.preventDefault();
    openModelTierMenu(true);
});
for (const option of tierMenuOptions)
    option.addEventListener('click', () => {
        selectModelTier(option.dataset.tier);
        closeModelTierMenu(true);
    });
tierMenu.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
        closeModelTierMenu(true);
        return;
    }
    const index = tierMenuOptions.indexOf(document.activeElement);
    const count = tierMenuOptions.length;
    const next = { ArrowDown: (index + 1) % count, ArrowUp: (index + count - 1) % count, Home: 0, End: count - 1 }[event.key];
    if (next === undefined)
        return;
    event.preventDefault();
    tierMenuOptions[next].focus();
});
document.addEventListener('pointerdown', event => {
    if (!tierPicker.contains(event.target))
        closeModelTierMenu();
}, true);
document.addEventListener('focusin', event => {
    if (!tierPicker.contains(event.target))
        closeModelTierMenu();
});
document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || tierMenu.hidden)
        return;
    event.preventDefault();
    event.stopPropagation();
    closeModelTierMenu(true);
}, true);
function syncConnectivityModel() {
    if (busy || window.__aiRunning)
        return;
    applyModelUI();
    if (!navigator.onLine)
        return;
    const discovery = refreshConnectionCatalog();
    if (discovery)
        void discovery.then(() => {
            if (!busy && !window.__aiRunning)
                applyModelUI();
        });
    void refreshPickerCatalog();
}
window.addEventListener('online', syncConnectivityModel);
window.addEventListener('offline', syncConnectivityModel);
window.addEventListener('musa-local-cache-change', syncConnectivityModel);
syncConnectivityModel();
function pickFallbackModel(exclude) {
    return tierModelOrder().find(id => id !== exclude && !isModelLimited(id)) || null;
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
    var next = pickFallbackModel(id);
    if (next)
        applyModelUI(next);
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
            label: 'Retry', handler: syncConnectivityModel
        });
    }
    else {
        toast(modelLabel(id) + ' is rate-limited — try again in a few minutes', 'err', 6000);
    }
    updateRateLimitChip();
    setTimeout(function () {
        _limitedModels.delete(id);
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
        var res = await aiChat(msgs, { model: selectedModel, chatModel: true, signal: _signal, stream: true });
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
        if (navigator.onLine && aiConfigured()) {
            await refreshConnectionCatalog();
            if (abortRequested)
                return;
            applyModelUI();
        }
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
    var modelPick = document.querySelector('.composer-model-picker');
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
