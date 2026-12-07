"use strict";
/* ════════════════════════════════════════
   TEMPORARY CHAT
   Conversations in temporary mode are never persisted — no recent entry,
   no cloud mirror, nothing on disk. Switching it on or off always starts a
   fresh conversation.
   ════════════════════════════════════════ */
function setTempChat(on) {
    if (busy) {
        toast('Wait for the current response to finish.', 'err');
        return;
    }
    tempChat = !!on;
    try {
        on ? localStorage.setItem('musa_temp_' + (user || 'anon'), '1') : localStorage.removeItem('musa_temp_' + (user || 'anon'));
    }
    catch { }
    /* Leave any open conversation — temporary is always a clean slate. */
    _modeLocked = false;
    chatId = null;
    chatMsgs = [];
    activeBranch = null;
    branches = [];
    if ($('chat'))
        $('chat').innerHTML = '';
    showWelcome();
    /* Deliberately quiet: the home screen and header look identical in both
       modes, and switching no longer announces itself with a toast. The sidebar
       session label is the only visible tell; aria-pressed keeps it accessible. */
    const btn = $('tempChatBtn');
    if (btn)
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    renderHistory();
    try {
        syncProfileUI();
    }
    catch { }
    closeSb();
}
/* Switch settings sections on desktop and scroll to them on the mobile stack. */
let settingsScrollFrame = 0;
let settingsJumpPending = false;
let settingsSettleTimer = 0;
function finishSettingsJump() {
    window.clearTimeout(settingsSettleTimer);
    settingsJumpPending = false;
    syncSettingsScroll();
}
function waitForSettingsScroll() {
    window.clearTimeout(settingsSettleTimer);
    settingsSettleTimer = window.setTimeout(finishSettingsJump, 180);
}
function highlightSettingsSection(key) {
    const nav = $('profNav');
    if (!nav)
        return;
    nav.querySelectorAll('.prof-nav-btn').forEach(x => {
        const active = x.dataset.page === key;
        x.classList.toggle('on', active);
        if (active) {
            x.setAttribute('aria-current', 'page');
        }
        else
            x.removeAttribute('aria-current');
    });
}
function syncSettingsScroll() {
    if (settingsJumpPending) {
        waitForSettingsScroll();
        return;
    }
    const modal = $('profileModal');
    if (!modal?.classList.contains('on') || !window.matchMedia('(max-width: 767px)').matches)
        return;
    const pages = Array.from(modal.querySelectorAll('.prof-page'));
    const boundary = (modal.querySelector('.prof-nav')?.getBoundingClientRect().bottom || 0) + 24;
    let active = pages[0];
    for (const page of pages)
        if (page.getBoundingClientRect().top <= boundary)
            active = page;
    if (modal.scrollHeight - modal.clientHeight - modal.scrollTop <= 3 && modal.scrollTop > 0)
        active = pages[pages.length - 1];
    if (active && $('profNav')?.querySelector('.prof-nav-btn.on')?.dataset.page !== active.id.slice(3)) {
        highlightSettingsSection(active.id.slice(3));
        pages.forEach(p => p.classList.toggle('on', p === active));
    }
}
function openSettingsPage(key) {
    highlightSettingsSection(key);
    document.querySelectorAll('.prof-page').forEach(p => p.classList.toggle('on', p.id === 'pg-' + key));
    const modal = $('profileModal');
    if (!modal)
        return;
    const target = $('pg-' + key);
    if (window.matchMedia('(max-width: 767px)').matches && target) {
        const top = target.getBoundingClientRect().top - modal.getBoundingClientRect().top + modal.scrollTop;
        const header = modal.querySelector('.prof-hdr');
        const nav = modal.querySelector('.prof-nav');
        settingsJumpPending = true;
        waitForSettingsScroll();
        modal.scrollTo({ top: Math.max(0, top - (header?.getBoundingClientRect().height || 0) - (nav?.getBoundingClientRect().height || 0) - 12), behavior: typeof prefersReducedMotion === 'function' && prefersReducedMotion() ? 'auto' : 'smooth' });
    }
    else
        modal.scrollTop = 0;
}
/* Accent palettes: one attribute drives the whole app's highlight colour. */
const ACCENTS = ['sand', 'ocean', 'violet', 'rose', 'emerald', 'amber'];
function applyAccent(name) {
    const key = ACCENTS.includes(name) ? name : 'sand';
    if (key === 'sand')
        document.body.removeAttribute('data-accent');
    else
        document.body.setAttribute('data-accent', key);
    document.querySelectorAll('.accent-dot').forEach(b => {
        const on = b.dataset.accent === key;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
}
function openProfile() {
    const m = $('profileModal');
    if (!m)
        return;
    syncProfileUI();
    refreshStorageUsage();
    m.classList.add('on');
    m.scrollTop = 0;
    if (window.matchMedia('(max-width: 767px)').matches)
        syncSettingsScroll();
    try {
        document.body.style.overflow = 'hidden';
    }
    catch { }
    dialogOpen(m);
}
function closeProfile() {
    const m = $('profileModal');
    if (m && m.classList.contains('on'))
        dialogClose(m);
    if (m)
        m.classList.remove('on');
    try {
        document.body.style.overflow = '';
    }
    catch { }
}
function syncProfileUI() {
    const nm = $('profName'), ac = $('profAcct'), av = $('profAvatar');
    const uname = $('sbUname');
    const display = (uname && uname.textContent && uname.textContent !== 'Loading…') ? uname.textContent : (user || 'Guest');
    if (nm)
        nm.textContent = display;
    if (ac)
        ac.textContent = user || 'Signed out';
    if (av)
        av.textContent = (display.trim()[0] || 'U').toUpperCase();
    ringSeg('profMode', 'seg-btn', data => data.dataset.mode, currentMode);
    ringSeg('profDensity', 'seg-btn', data => data.dataset.density, getSetting('density', 'comfortable'));
    applyAccent(getSetting('accent', 'sand'));
    ringSw('swMotion', !!getSetting('reducemotion', false));
    ringSw('swDraftWarn', !!getSetting('draftwarn', true));
    $('sendDelay').value = String(getSetting('sendDelay', 3));
    $('sendDelay').onchange = () => setSetting('sendDelay', Number($('sendDelay').value));
    ringSw('swAutospeak', !!getSetting('autospeak', false));
    fillVoiceSelect();
    fillTtsVoiceSelect();
    syncVoiceEngineUI();
    const rate = $('voiceRate'), rateVal = $('voiceRateVal');
    const rv = parseFloat(getSetting('voiceRate', 1)) || 1;
    if (rate && document.activeElement !== rate)
        rate.value = rv;
    if (rateVal)
        rateVal.textContent = rv.toFixed(1) + '×';
    const nick = $('profNick');
    if (nick && document.activeElement !== nick)
        nick.value = getSetting('nickname', '') || '';
    const sp = $('sysPromptArea');
    if (sp && document.activeElement !== sp)
        sp.value = getSysPrompt() || '';
    const mn = $('memNotesArea');
    if (mn && document.activeElement !== mn)
        mn.value = getMemory() || '';
    renderLearnedMemList();
    const fv = $('profFontVal');
    if (fv)
        fv.textContent = (typeof _fontSize === 'number' ? _fontSize : parseInt(localStorage.getItem('musa_fontsize') || '15')) + 'px';
    ringSw('swFollowups', !!getSetting('followups', true));
    ringSw('swMemory', !!getSetting('memlearning', true));
    ringSw('swAutotitle', !!getSetting('autotitle', true));
    ringSw('swAgentMode', !!getSetting('agentmode', false));
    ringSw('swAgentApproval', !!getSetting('agentapproval', true));
    ringSw('swWebAccess', !!getSetting('webaccess', true));
    syncConnectionUI();
}
/* One place owns the Connections page: ring, field values, placeholders and
   hints. Keeping it here stops the preset buttons and Saved settings from
   drifting apart. */
function syncConnectionUI() {
    const cfg = getAIConfig();
    ringSeg('aiProvider', 'seg-btn', data => data.dataset.provider, cfg.provider);
    ringSeg('aiCors', 'seg-btn', data => data.dataset.proxy, cfg.corsProxy || 'direct');
    ringSw('swCustomAI', !!cfg.enabled);
    for (const [id, val] of [['aiBaseUrl', cfg.baseUrl], ['aiApiKey', cfg.apiKey], ['aiModel', cfg.model], ['aiUtilityModel', cfg.utilityModel]]) {
        const el = $(id);
        if (el && document.activeElement !== el)
            el.value = val;
    }
    const key = $('aiApiKey');
    if (key && document.activeElement !== key) {
        key.placeholder = (AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.custom).keyPlaceholder || 'API key';
    }
    const providerHint = $('aiProviderHint');
    if (providerHint)
        providerHint.textContent = cfg.provider === 'nvidia'
            ? 'NVIDIA NIM defaults — edit any field after choosing'
            : cfg.provider === 'openai'
                ? 'OpenAI defaults — edit any field after choosing'
                : 'Bring your own OpenAI-compatible URL and model ids';
    const urlHint = $('aiBaseUrlHint');
    if (urlHint)
        urlHint.textContent = cfg.provider === 'nvidia'
            ? 'NVIDIA integration gateway · /v1 included'
            : cfg.provider === 'openai'
                ? 'Official OpenAI API · /v1 included'
                : 'Include /v1 if your provider needs it';
    const modelHint = $('aiModelHint');
    if (modelHint)
        modelHint.textContent = cfg.provider === 'nvidia'
            ? 'Example: nvidia/nemotron-3.5-bolt-e4b'
            : cfg.provider === 'openai'
                ? 'Example: gpt-4o-mini'
                : 'The model id sent to your endpoint';
    const fastHint = $('aiFastHint');
    if (fastHint)
        fastHint.textContent = 'Optional — used for titles, follow-ups and memory';
    const corsHint = $('aiCorsHint');
    if (corsHint)
        corsHint.textContent = cfg.corsProxy === 'corsfix'
            ? 'Required for NVIDIA — carries your key through Corsfix'
            : 'Direct only — needs an endpoint that allows browser calls';
    const note = $('aiNote');
    if (note)
        note.innerHTML = cfg.provider === 'nvidia'
            ? 'NVIDIA NIM handles chat through the OpenAI-compatible <code>/chat/completions</code> API. Your chat history, saved name, instructions and memory are included in requests so NIM can continue your conversations. Get a key at <code>build.nvidia.com</code>. <b>Your chat data and key are sent to NVIDIA</b>; the key is stored only in this browser. Corsfix is on by default because NVIDIA blocks browser requests; it forwards your key to NVIDIA. Text-to-image uses NVIDIA FLUX.1 Schnell (4 steps; NVIDIA trial limits and terms apply). Image variations/upscaling still use Puter. Choose the free Device voice in Personalization → Voice for speech without provider usage.'
            : 'Point the base URL at an OpenAI-compatible <code>/chat/completions</code> service. When enabled, your chat history, saved name, instructions and memory are sent with chat requests. The key stays in this browser. Image generation, speech and cloud sync still use Puter.';
}
/* Clicking a preset fills defaults but never overwrites the user's key. */
function applyAIProviderPreset(provider) {
    const preset = AI_PROVIDERS[provider];
    if (!preset)
        return null;
    const cfg = getAIConfig();
    const next = { ...cfg, provider };
    /* Preserve what the user has typed but not saved yet — especially the key. */
    const keyEl = $('aiApiKey');
    if (keyEl)
        next.apiKey = keyEl.value.trim();
    if (provider !== 'custom') {
        next.baseUrl = preset.baseUrl;
        const listed = aiProviderModels(provider).some(m => m.id === cfg.model);
        if (cfg.provider !== provider || !cfg.model || !listed)
            next.model = preset.model;
        if (cfg.provider !== provider || !cfg.utilityModel)
            next.utilityModel = preset.utilityModel;
    }
    /* A preset owns its relay default: NIM needs Corsfix, OpenAI does not. */
    if (cfg.provider !== provider || !cfg.corsProxy)
        next.corsProxy = preset.corsProxy || 'direct';
    const saved = setAIConfig(next);
    syncConnectionUI();
    return saved;
}
/* Read the Connections page into the local-only config store. */
function saveConnectionFromUI() {
    const active = $('aiProvider') && $('aiProvider').querySelector('.seg-btn.on');
    const relay = $('aiCors') && $('aiCors').querySelector('.seg-btn.on');
    const cfg = setAIConfig({
        enabled: !!($('swCustomAI') && $('swCustomAI').classList.contains('on')),
        provider: active ? active.dataset.provider : getAIConfig().provider,
        baseUrl: (($('aiBaseUrl') || {}).value || '').trim(),
        apiKey: (($('aiApiKey') || {}).value || '').trim(),
        model: (($('aiModel') || {}).value || '').trim(),
        utilityModel: (($('aiUtilityModel') || {}).value || '').trim(),
        corsProxy: relay ? relay.dataset.proxy : getAIConfig().corsProxy,
    });
    syncConnectionUI();
    if (aiConfigured())
        applyModelUI(cfg.model || defaultModelId());
    else
        applyModelUI(getSetting('model', null));
    return cfg;
}
/* Highlight the currently-active choice inside a segmented control. */
function ringSeg(containerId, btnClass, getVal, activeVal) {
    const box = $(containerId);
    if (!box)
        return;
    Array.from(box.querySelectorAll('.' + btnClass)).forEach(b => {
        // @ts-ignore legacy classic-script port
        b.classList.toggle('on', getVal(b) === activeVal);
    });
}
function ringSw(id, on) {
    const s = $(id);
    if (s)
        s.classList.toggle('on', !!on);
}
function initProfileModal() {
    const m = $('profileModal');
    if (!m)
        return;
    // Upgrade before existing handlers are attached, preserving IDs and values.
    if (window.musaUiElement) {
        m.querySelectorAll('.field-input,.field-area,button.prof-nav-btn,button.field-save,button.field-sub,button.pref-model-btn,button.prof-back').forEach(old => {
            const primitive = old instanceof HTMLTextAreaElement ? 'textarea' : old instanceof HTMLInputElement ? 'input' : 'button';
            const attrs = {};
            for (const attr of Array.from(old.attributes)) {
                if (attr.name === 'class' || attr.name === 'style')
                    continue;
                const key = ({ maxlength: 'maxLength', autocomplete: 'autoComplete', spellcheck: 'spellCheck', tabindex: 'tabIndex' })[attr.name] || attr.name;
                attrs[key] = attr.value;
            }
            if (primitive === 'button') {
                attrs.type = 'button';
                attrs.variant = 'ghost';
            }
            try {
                const next = window.musaUiElement(primitive, old.className, attrs);
                next.classList.add(...Array.from(old.classList));
                next.style.cssText = old.style.cssText;
                if (old instanceof HTMLInputElement || old instanceof HTMLTextAreaElement)
                    next.value = old.value;
                else
                    next.append(...Array.from(old.childNodes));
                old.replaceWith(next);
            }
            catch { }
        });
    }
    if (window.musaUiElement) {
        m.querySelectorAll('.pref-row').forEach(row => {
            const field = row.querySelector('input[id],textarea[id],select[id]');
            const label = row.querySelector('.pref-label');
            if (!field || !label || label.closest('label'))
                return;
            try {
                const next = window.musaUiElement('label', 'pref-label', { htmlFor: field.id });
                next.textContent = label.textContent;
                label.replaceWith(next);
            }
            catch { }
        });
    }
    if (window.musaUiMountSettingsToggle) {
        for (const id of ['profMode', 'profDensity', 'profVoiceEngine', 'aiProvider', 'aiCors']) {
            const source = $(id);
            if (!source)
                continue;
            const host = document.createElement('div');
            host.className = 'musa-settings-toggle-host';
            source.before(host);
            try {
                window.musaUiMountSettingsToggle(host, source);
                source.style.display = 'none';
            }
            catch {
                host.remove();
            }
        }
    }
    const settingsNav = $('profNav');
    settingsNav?.querySelector('.prof-nav-btn.on')?.setAttribute('aria-current', 'page');
    m.querySelectorAll('.pref-click').forEach(row => {
        if (row.querySelector('button,input,select,textarea'))
            return;
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            row.click();
        } });
    });
    if (window.musaUiMountSwitch) {
        m.querySelectorAll('button.sw').forEach(source => {
            const host = document.createElement('span');
            host.className = 'musa-switch-host';
            source.before(host);
            try {
                window.musaUiMountSwitch(host, source);
                source.style.display = 'none';
            }
            catch {
                host.remove();
            }
        });
    }
    for (const event of ['wheel', 'touchstart', 'keydown']) {
        m.addEventListener(event, () => { if (settingsJumpPending)
            finishSettingsJump(); }, { passive: true });
    }
    m.addEventListener('scroll', () => { if (!settingsScrollFrame)
        settingsScrollFrame = requestAnimationFrame(() => { settingsScrollFrame = 0; syncSettingsScroll(); }); }, { passive: true });
    $('profClose').onclick = closeProfile;
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !m.classList.contains('on'))
            return;
        /* Yield to overlays stacked above Settings. */
        const ob = $('onboardOverlay');
        if (ob && ob.classList.contains('on'))
            return;
        const mo = $('modalOverlay');
        if (mo && mo.style.display !== 'none' && mo.style.display !== '')
            return;
        closeProfile();
    });
    $('profThemeBtn').onclick = () => { toggleTheme(); syncProfileUI(); };
    $('profFontRow').onclick = () => { closeProfile(); openFontModal(); };
    $('profTourRow').onclick = () => { closeProfile(); setTimeout(openOnboarding, 120); };
    /* Settings nav rail — General / Personalization / Data controls / Account */
    const pnav = $('profNav');
    if (pnav)
        pnav.addEventListener('click', e => {
            const b = e.target.closest('.prof-nav-btn');
            if (!b)
                return;
            openSettingsPage(b.dataset.page);
        });
    /* Personalization — nickname */
    $('profNick').onchange = e => {
        const v = (e.target.value || '').trim().slice(0, 40);
        setSetting('nickname', v);
        e.target.value = v;
        toast(v ? 'Musa will call you ' + v : 'Nickname cleared');
    };
    /* Personalization — custom instructions */
    $('sysSaveBtn').onclick = () => {
        setSysPrompt((($('sysPromptArea') || {}).value || '').trim().slice(0, 2000));
        toast('Instructions saved — they apply to new replies', 'ok');
    };
    /* Personalization — manual memory */
    $('memNotesSave').onclick = () => {
        setMemory((($('memNotesArea') || {}).value || '').trim().slice(0, 2000));
        toast('Memories saved', 'ok');
    };
    /* Personalization — mine past chats / forget everything learned. */
    $('memLearnBtn').onclick = async (e) => {
        const b = e.target.closest('button') || $('memLearnBtn');
        b.disabled = true;
        const orig = b.textContent;
        b.textContent = 'Learning…';
        try {
            await learnFromPastChats((done, total) => {
                b.textContent = done < total ? `Learning… ${done}/${total}` : 'Finishing…';
            });
        }
        catch (err) {
            toast('Learning failed: ' + ((err && err.message) || err), 'err');
        }
        b.disabled = false;
        b.textContent = orig;
        renderLearnedMemList();
    };
    $('memForgetAllBtn').onclick = () => {
        if (!getAutoMem().items.length) {
            toast('Nothing learned yet');
            return;
        }
        if (!confirm('Forget everything Musa learned from your chats?'))
            return;
        forgetAllAutoMemories();
        renderLearnedMemList();
    };
    /* Data controls — manual recovery after a low-balance pause. */
    const cloudRetryBtn = $('cloudRetryBtn');
    if (cloudRetryBtn)
        cloudRetryBtn.onclick = () => {
            resumeCloudAfterLowBalance();
            refreshStorageUsage();
            toast('Cloud sync retry started', 'ok');
        };
    /* Data controls — delete all chats (tombstoned so every device drops them) */
    $('dcDeleteAll').onclick = () => {
        const d = store();
        if (!d.chats.length) {
            toast('No chats to delete');
            return;
        }
        if (!confirm(`Delete all ${d.chats.length} conversations? This cannot be undone.`))
            return;
        if (!confirm('Last chance — permanently erase every chat on all devices?'))
            return;
        d.chats.map(c => c.id).forEach(tombstoneChat);
        _modeLocked = false;
        chatId = null;
        chatMsgs = [];
        const cb = $('chat');
        if (cb)
            cb.innerHTML = '';
        showWelcome();
        renderHistory();
        toast('All chats deleted', 'ok');
    };
    /* Model — one picker, opened from here or the header. Settings came from
       the sidebar drawer, so close that too or it hangs open behind the picker
       on mobile (the header dropdown lives back on the home screen). */
    $('profModelOpen').onclick = () => {
        closeProfile();
        closeSb();
        setTimeout(openModelDrop, 160);
    };
    /* Mode */
    $('profMode').addEventListener('click', e => {
        const b = e.target.closest('.seg-btn');
        if (!b)
            return;
        setMode(b.dataset.mode);
        syncProfileUI();
    });
    /* NOTE: tone lives in the composer menu, theme on the header button,
       temp chat on its header button — none of them need a settings row. */
    /* Switches */
    $('swFollowups').onclick = () => {
        const v = !getSetting('followups', true);
        setSetting('followups', v);
        ringSw('swFollowups', v);
        toast(v ? 'Follow-up suggestions on' : 'Follow-up suggestions off');
    };
    $('swAutotitle').onclick = () => {
        const v = !getSetting('autotitle', true);
        setSetting('autotitle', v);
        ringSw('swAutotitle', v);
        toast(v ? 'Auto-titling on' : 'Auto-titling off');
    };
    $('swAgentMode').onclick = () => {
        const v = !getSetting('agentmode', false);
        setSetting('agentmode', v);
        ringSw('swAgentMode', v);
        toast(v ? 'Agent mode on — Musa can use tools' : 'Agent mode off');
    };
    $('swAgentApproval').onclick = () => {
        const v = !getSetting('agentapproval', true);
        setSetting('agentapproval', v);
        ringSw('swAgentApproval', v);
        toast(v ? 'State-changing tools need approval' : 'State-changing tools run automatically');
    };
    $('swWebAccess').onclick = () => {
        const v = !getSetting('webaccess', true);
        setSetting('webaccess', v);
        ringSw('swWebAccess', v);
        toast(v ? 'Web access on — Musa can search and read pages' : 'Web access off');
    };
    /* Connections — local-only credentials, never pushed to the cloud. */
    const providerBox = $('aiProvider');
    if (providerBox)
        providerBox.addEventListener('click', e => {
            const b = e.target.closest('.seg-btn');
            if (!b)
                return;
            const cfg = applyAIProviderPreset(b.dataset.provider);
            if (!cfg)
                return;
            toast(cfg.provider === 'nvidia'
                ? 'NVIDIA NIM defaults loaded — add your NGC key'
                : cfg.provider === 'openai'
                    ? 'OpenAI defaults loaded — add your key'
                    : 'Custom provider selected');
        });
    const corsBox = $('aiCors');
    if (corsBox)
        corsBox.addEventListener('click', e => {
            const b = e.target.closest('.seg-btn');
            if (!b)
                return;
            ringSeg('aiCors', 'seg-btn', d => d.dataset.proxy, b.dataset.proxy);
            const cfg = saveConnectionFromUI();
            toast(cfg.corsProxy === 'corsfix'
                ? 'Corsfix relay on — needed for NVIDIA, forwards your key'
                : 'Direct connection on — only works with CORS-enabled endpoints');
        });
    const swApi = $('swCustomAI');
    if (swApi)
        swApi.onclick = () => {
            const v = !getAIConfig().enabled;
            ringSw('swCustomAI', v);
            const cfg = saveConnectionFromUI();
            if (v && (!cfg.baseUrl || !cfg.apiKey)) {
                toast('Add a base URL and API key below to use a custom provider', 'err');
            }
            else {
                toast(v ? 'Custom API enabled' : 'Using Puter again');
            }
        };
    const saveApi = $('aiSave');
    if (saveApi)
        saveApi.onclick = () => {
            const cfg = saveConnectionFromUI();
            toast(cfg.enabled && (!cfg.baseUrl || !cfg.apiKey) ? 'Add a base URL and key before enabling' : 'Connection saved on this device', cfg.enabled && (!cfg.baseUrl || !cfg.apiKey) ? 'err' : 'ok');
        };
    const testApi = $('aiTest');
    if (testApi)
        testApi.onclick = async () => {
            const b = testApi, old = b.textContent;
            saveConnectionFromUI();
            b.disabled = true;
            b.textContent = 'Testing…';
            try {
                const reply = await testAIConnection();
                toast('Connected: ' + reply, 'ok');
            }
            catch (e) {
                toast('Connection failed: ' + ((e && e.message) || e), 'err');
            }
            finally {
                b.disabled = false;
                b.textContent = old;
            }
        };
    $('swMemory').onclick = () => {
        const v = !getSetting('memlearning', true);
        setSetting('memlearning', v);
        ringSw('swMemory', v);
        toast(v ? 'Background memory on' : 'Background memory off');
        if (!v) {
            try {
                window.clearPendingLearnFns && clearPendingLearnFns();
            }
            catch { }
        }
    };
    /* Density */
    $('profDensity').addEventListener('click', e => {
        const b = e.target.closest('.seg-btn');
        if (!b)
            return;
        const want = b.dataset.density;
        if (!want)
            return;
        setSetting('density', want);
        document.body.classList.toggle('compact', want === 'compact');
        ringSeg('profDensity', 'seg-btn', data => data.dataset.density, want);
        toast(want === 'compact' ? 'Compact density' : 'Comfortable density');
    });
    /* Accent palette */
    const accentBox = $('accentSwatches');
    if (accentBox)
        accentBox.addEventListener('click', e => {
            const b = e.target.closest('.accent-dot');
            if (!b)
                return;
            const name = b.dataset.accent;
            applyAccent(name);
            setSetting('accent', name);
            toast('Accent updated', 'ok');
        });
    /* Reduce motion */
    $('swMotion').onclick = () => {
        const v = !getSetting('reducemotion', false);
        setSetting('reducemotion', v);
        document.body.classList.toggle('reduce-motion', v);
        ringSw('swMotion', v);
        toast(v ? 'Motion reduced' : 'Full motion');
    };
    /* Draft guard */
    $('swDraftWarn').onclick = () => {
        const v = !getSetting('draftwarn', true);
        setSetting('draftwarn', v);
        ringSw('swDraftWarn', v);
        toast(v ? 'Unsent-draft warning on' : 'Unsent-draft warning off');
    };
    /* Voice */
    $('swAutospeak').onclick = () => {
        const v = !getSetting('autospeak', false);
        setSetting('autospeak', v);
        ringSw('swAutospeak', v);
        toast(v ? 'Replies will be read aloud' : 'Read-aloud off');
    };
    $('voiceSelect').onchange = e => {
        setSetting('voiceURI', e.target.value || '');
        toast('Device voice updated', 'ok');
    };
    $('ttsVoiceSelect').onchange = e => {
        setSetting('ttsVoice', e.target.value || 'polly:Joanna');
        toast('Natural voice updated', 'ok');
    };
    $('profVoiceEngine').addEventListener('click', e => {
        const b = e.target.closest('.seg-btn');
        if (!b || !b.dataset.engine)
            return;
        setSetting('voiceEngine', b.dataset.engine);
        syncVoiceEngineUI();
        toast(b.dataset.engine === 'natural' ? 'Natural voices — powered by Puter' : 'Device voices — works offline');
    });
    $('voiceRate').oninput = e => {
        const v = parseFloat(e.target.value) || 1;
        setSetting('voiceRate', v);
        const lbl = $('voiceRateVal');
        if (lbl)
            lbl.textContent = v.toFixed(1) + '×';
    };
    $('tempChatBtn').onclick = () => { setTempChat(!tempChat); };
}
/* Mirror the active mode onto the profile modal's mode control. */
function ringModeSeg(m) {
    const box = $('profMode');
    if (!box)
        return;
    // @ts-ignore legacy classic-script port
    Array.from(box.querySelectorAll('.seg-btn')).forEach(b => b.classList.toggle('on', b.dataset.mode === m));
}
initProfileModal();
/* ════════════════════════════════════════
   FIRST-RUN ONBOARDING TOUR
   ════════════════════════════════════════ */
const OB_SLIDES = [
    {
        icon: '<svg viewBox="0 0 44 44" fill="currentColor"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z"/></svg>',
        title: 'Meet Musa AI',
        text: 'Your private AI assistant. Chat, switch models, generate images and documents — all in one calm, fast workspace that syncs across your devices.',
        chips: ['Latest models', 'Image generation', 'Docs & exports']
    },
    {
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
        title: 'Three modes, one assistant',
        text: 'Pick how deep you want to go. Everyday for fast, balanced help, Developer for code and systems work, and Research for structured, thorough analysis. Each conversation remembers its own mode.',
        chips: ['<span class="mode-dot norm"></span>Everyday', '<span class="mode-dot dev"></span>Developer', '<span class="mode-dot root"></span>Research']
    },
    {
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 8a6 6 0 1 1 12 0"/><path d="M6 16a6 6 0 1 0 12 0"/><line x1="12" y1="8" x2="12" y2="16"/></svg>',
        title: 'Private by choice',
        text: 'Tap the hourglass for a temporary chat — nothing is saved, synced, or written to disk. And anything you ask Musa to remember is kept as background memory for future chats.',
        chips: ['Temporary chats', '"Remember that…" memory']
    },
    {
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
        title: 'Work at full speed',
        text: 'Pin chats and messages, organize with folders, retry or edit any reply, and press ? anytime to see every keyboard shortcut. Your flow, uninterrupted.',
        chips: ['? shortcuts', 'Pins & folders', 'Edit & retry']
    }
];
let _obIdx = 0;
function obSeenKey() { return 'musa_onboarded_v1_' + (user || 'anon'); }
function renderObSlide(dir) {
    const s = OB_SLIDES[_obIdx];
    const body = $('obBody');
    if (!body)
        return;
    body.innerHTML = `<div class="ob-slide${dir === 'back' ? ' back' : ''}">
    <div class="ob-icon">${s.icon}</div>
    <div class="ob-title">${s.title}</div>
    <div class="ob-text">${s.text}</div>
    <div class="ob-chips">${s.chips.map(c => `<span class="ob-chip">${c}</span>`).join('')}</div>
  </div>`;
    const dots = $('obDots');
    if (dots)
        dots.innerHTML = OB_SLIDES.map((_, i) => `<button class="ob-dot${i === _obIdx ? ' on' : ''}" data-i="${i}" aria-label="Go to slide ${i + 1}"></button>`).join('');
    dots.querySelectorAll('.ob-dot').forEach(d => d.onclick = () => {
        const n = +d.dataset.i;
        const direction = n < _obIdx ? 'back' : 'fwd';
        _obIdx = n;
        renderObSlide(direction);
    });
    const back = $('obBack'), next = $('obNext');
    if (back)
        back.classList.toggle('show', _obIdx > 0);
    if (next)
        next.textContent = _obIdx === OB_SLIDES.length - 1 ? 'Get started' : 'Next';
}
function openOnboarding() {
    _obIdx = 0;
    renderObSlide('fwd');
    const m = $('onboardOverlay');
    if (!m)
        return;
    m.classList.add('on');
    try {
        document.body.style.overflow = 'hidden';
    }
    catch { }
    dialogOpen(m);
}
function closeOnboarding() {
    const m = $('onboardOverlay');
    if (m && m.classList.contains('on'))
        dialogClose(m);
    if (m)
        m.classList.remove('on');
    try {
        if (!$('profileModal')?.classList.contains('on'))
            document.body.style.overflow = '';
    }
    catch { }
    try {
        localStorage.setItem(obSeenKey(), '1');
    }
    catch { }
}
function maybeShowOnboarding() {
    let seen = false;
    try {
        seen = localStorage.getItem(obSeenKey()) === '1';
    }
    catch { }
    if (!seen)
        setTimeout(openOnboarding, 700);
}
$('obNext').onclick = () => {
    if (_obIdx < OB_SLIDES.length - 1) {
        _obIdx++;
        renderObSlide('fwd');
    }
    else
        closeOnboarding();
};
$('obBack').onclick = () => { if (_obIdx > 0) {
    _obIdx--;
    renderObSlide('back');
} };
$('obSkip').onclick = closeOnboarding;
document.addEventListener('keydown', e => {
    const m = $('onboardOverlay');
    if (!m || !m.classList.contains('on'))
        return;
    if (e.key === 'Escape')
        closeOnboarding();
    else if (e.key === 'ArrowRight')
        $('obNext').click();
    else if (e.key === 'ArrowLeft')
        $('obBack').click();
});
/* Restore the last-used mode after login so switching into Dev/Root mode
   sticks across reloads (and a fresh "new chat" boots in that mode). */
function restoreMode() {
    let m = 'norm';
    try {
        m = localStorage.getItem('musa_mode_' + (user || 'anon')) || 'norm';
    }
    catch { }
    if (!['norm', 'dev', 'root'].includes(m))
        m = 'norm';
    currentMode = m;
}
function updateModeUI(m) {
    const chip = $('modeChip');
    chip.className = 'mode-chip ' + m;
    chip.textContent = modeChip(m);
    chip.title = modeLabel(m) + ' mode — ' + (MODE_META[m] || MODE_META.norm).desc;
    $('rootBanner').classList.toggle('on', m === 'root');
    $('backToNormBtn').style.display = m === 'norm' ? 'none' : 'flex';
    $('backToNormBtn').title = 'Back to Everyday mode';
    $('devPanel').classList.toggle('on', m === 'dev' || m === 'root');
    if (m === 'dev' || m === 'root') {
        renderDevLogFromStore();
    }
    ringModeSeg(m);
    /* Update welcome screen suggestion chips if on welcome screen */
    if (!$('welcome').classList.contains('gone')) {
        renderWelcomeSuggestions();
    }
}
$('backToNormBtn').onclick = () => setMode('norm');
