/* ════════════════════════════════════════
   TEMPORARY CHAT
   Conversations in temporary mode are never persisted — no recent entry,
   no cloud mirror, nothing on disk. Personalization can read saved context
   for this session. Switching temporary mode always starts a fresh chat.
   ════════════════════════════════════════ */
function setTempChat(on) {
    if (busy) {
        toast('Wait for the current response to finish.', 'err');
        return;
    }
    clearPendingReplyState();
    undoPendingSend();
    clearComposerAttachments();
    tempChat = !!on;
    temporaryPersonalized = false;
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
    /* Keep the toggle state in sync with the temporary-session notice. */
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
function chatUsesPersonalization() {
    return !tempChat || temporaryPersonalized;
}
const temporaryPersonalizationPicker = $('temporaryPersonalization');
if (temporaryPersonalizationPicker) {
    const trigger = temporaryPersonalizationPicker.querySelector('summary');
    temporaryPersonalizationPicker.addEventListener('change', event => {
        const option = event.target;
        temporaryPersonalized = option.value === 'on';
        $('temporaryPersonalizationLabel').textContent = temporaryPersonalized ? 'Personalized' : 'Unpersonalized';
    });
    temporaryPersonalizationPicker.addEventListener('click', event => {
        if (!event.detail || !(event.target instanceof HTMLInputElement))
            return;
        queueMicrotask(() => {
            temporaryPersonalizationPicker.open = false;
            trigger?.focus();
        });
    });
    temporaryPersonalizationPicker.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !temporaryPersonalizationPicker.open)
            return;
        event.preventDefault();
        temporaryPersonalizationPicker.open = false;
        trigger?.focus();
    });
    document.addEventListener('pointerdown', event => {
        if (temporaryPersonalizationPicker.open && !temporaryPersonalizationPicker.contains(event.target)) {
            temporaryPersonalizationPicker.open = false;
        }
    });
}
function profileForDisplay(profile = getUserProfile()) {
    return pendingProfileAvatar === null ? profile : { ...profile, avatar: pendingProfileAvatar };
}
function resizeProfilePhoto(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            try {
                const size = 256;
                if (!image.naturalWidth || !image.naturalHeight)
                    throw new Error('The selected image has no usable dimensions.');
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const context = canvas.getContext('2d');
                if (!context)
                    throw new Error('Image processing is unavailable in this browser.');
                const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
                const width = image.naturalWidth * scale;
                const height = image.naturalHeight * scale;
                context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
                const webp = canvas.toDataURL('image/webp', 0.82);
                const output = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.82);
                if (output.length > 350000)
                    throw new Error('The resized photo is still too large. Choose a simpler image.');
                resolve(output);
            }
            catch (e) {
                reject(e);
            }
            finally {
                URL.revokeObjectURL(url);
            }
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('The selected file could not be decoded as an image.'));
        };
        image.src = url;
    });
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
    const changed = document.body.dataset.accent !== key;
    document.body.setAttribute('data-accent', key);
    document.querySelectorAll('.accent-dot').forEach(b => {
        const on = b.dataset.accent === key;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    if (changed && window.mermaid)
        void refreshMermaid();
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
    if (connectionDirty && !confirm('Discard unsaved connection changes?'))
        return false;
    if (profileEditorDirty && typeof confirm === 'function' && !confirm('Discard your unsaved profile changes?'))
        return false;
    if (connectionDirty) {
        connectionDirty = false;
        syncConnectionUI();
    }
    const m = $('profileModal');
    if (profileEditorDirty) {
        profileEditorDirty = false;
        pendingProfileAvatar = null;
        syncProfileUI();
    }
    if (m && m.classList.contains('on'))
        dialogClose(m);
    if (m)
        m.classList.remove('on');
    try {
        document.body.style.overflow = '';
    }
    catch { }
    return true;
}
let profileEditorDirty = false;
let pendingProfileAvatar = null;
let profileSaving = false;
function profileStorageKey() { return 'musa_profile_' + (user || 'anon'); }
function emptyUserProfile() {
    return { username: '', fullName: '', dateOfBirth: '', avatar: '', updatedAt: 0 };
}
function normalizeUserProfile(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return null;
    const avatar = typeof value.avatar === 'string' && /^data:image\/(?:webp|jpeg|png);base64,/i.test(value.avatar) && value.avatar.length <= 350000
        ? value.avatar : '';
    return {
        username: typeof value.username === 'string' ? value.username.trim().slice(0, 32) : '',
        fullName: typeof value.fullName === 'string' ? value.fullName.trim().slice(0, 80) : '',
        dateOfBirth: typeof value.dateOfBirth === 'string' && isValidProfileDate(value.dateOfBirth) ? value.dateOfBirth : '',
        avatar,
        updatedAt: Number.isFinite(Number(value.updatedAt)) ? Number(value.updatedAt) : 0,
    };
}
function getUserProfile() {
    try {
        return normalizeUserProfile(JSON.parse(localStorage.getItem(profileStorageKey()) || 'null')) || emptyUserProfile();
    }
    catch (e) {
        devLog('Could not read the saved profile: ' + (e && e.message || e), 'warn');
        return emptyUserProfile();
    }
}
function profileSidebarName(profile, accountId) {
    const fullName = profile.fullName.trim().replace(/\s+/g, ' ');
    if (fullName)
        return fullName;
    return profile.username || accountId.split('@')[0] || 'Guest';
}
function isValidProfileDate(value, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
    if (!value)
        return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today)
        return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setFullYear(year, month - 1, day);
    date.setHours(0, 0, 0, 0);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}
async function syncProfileFromCloud(pushLocal = false) {
    if (!user || typeof cloudPull !== 'function')
        return;
    const key = profileStorageKey();
    const local = getUserProfile();
    const remote = normalizeUserProfile(await cloudPull(key));
    if (key !== profileStorageKey() || profileEditorDirty)
        return;
    if (!remote) {
        if (pushLocal && local.updatedAt)
            await cloudPush(key, local);
        return;
    }
    if (remote.updatedAt > local.updatedAt) {
        try {
            localStorage.setItem(key, JSON.stringify(remote));
            if (!profileEditorDirty)
                syncProfileUI();
        }
        catch (e) {
            devLog('Could not cache the synced profile: ' + (e && e.message || e), 'warn');
            toast('Your profile synced but could not be cached on this device.', 'warn');
        }
    }
    else if (pushLocal && local.updatedAt > remote.updatedAt) {
        await cloudPush(key, local);
    }
}
function applyProfileIdentity(profile = profileForDisplay()) {
    const fallback = user ? user.split('@')[0] : 'Guest';
    const display = profile.fullName || profile.username || fallback;
    const initial = (display.trim()[0] || 'U').toUpperCase();
    const photo = profile.avatar;
    const name = $('profName'), account = $('profAcct');
    if (name)
        name.textContent = display;
    if (account)
        account.textContent = profileEmail || (user ? 'Email unavailable' : 'Signed out');
    for (const [avatarId, imageId, initialId] of [
        ['profAvatar', 'profAvatarImage', 'profAvatarInitial'],
        ['profPhotoPreview', 'profPhotoImage', 'profPhotoInitial'],
    ]) {
        const avatar = $(avatarId), image = $(imageId), initialEl = $(initialId);
        if (!avatar || !image || !initialEl)
            continue;
        if (photo)
            image.src = photo;
        else
            image.removeAttribute('src');
        image.hidden = !photo;
        initialEl.hidden = !!photo;
        initialEl.textContent = initial;
        avatar.setAttribute('aria-label', photo ? 'Profile photo' : 'Profile initials ' + initial);
    }
    for (const id of ['sbAvatar', 'threadProfile', 'desktopSidebarAvatar']) {
        const el = $(id);
        if (!el)
            continue;
        el.textContent = photo ? '' : initial;
        el.style.backgroundImage = photo ? `url("${photo}")` : '';
        el.style.backgroundSize = photo ? 'cover' : '';
        el.style.backgroundPosition = photo ? 'center' : '';
    }
    const sidebarDisplayName = profileSidebarName(profile, user || '');
    for (const id of ['sbUname', 'desktopSidebarName']) {
        const sidebarName = $(id);
        if (sidebarName) {
            sidebarName.textContent = sidebarDisplayName;
            sidebarName.title = sidebarDisplayName;
        }
    }
    if (typeof setGreeting === 'function')
        setGreeting();
}
function syncProfileFields(profile = getUserProfile()) {
    const username = $('profUsername');
    const fullName = $('profFullName');
    const dob = $('profDob');
    const email = $('profEmail');
    if (!profileEditorDirty && username && document.activeElement !== username)
        username.value = profile.username;
    if (!profileEditorDirty && fullName && document.activeElement !== fullName)
        fullName.value = profile.fullName;
    if (!profileEditorDirty && dob && document.activeElement !== dob)
        dob.value = profile.dateOfBirth;
    if (email)
        email.value = profileEmail || 'Email unavailable';
    if (dob)
        dob.max = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function syncProfileUI() {
    const uname = $('sbUname');
    const fallback = (uname && uname.textContent && uname.textContent !== 'Loading…') ? uname.textContent : (user || 'Guest');
    const profile = getUserProfile();
    const display = profile.fullName || profile.username || fallback;
    const nm = $('profName'), ac = $('profAcct');
    if (nm)
        nm.textContent = display;
    if (ac)
        ac.textContent = profileEmail || (user ? 'Email unavailable' : 'Signed out');
    applyProfileIdentity(profileForDisplay(profile));
    syncProfileFields(profile);
    const status = $('profSyncStatus');
    if (status && !profileEditorDirty)
        status.textContent = user ? 'Profile details sync to your Puter account.' : 'Sign in to save profile details.';
    const saveButton = $('profSaveBtn');
    if (saveButton && !profileSaving)
        saveButton.disabled = !profileEditorDirty;
    ringSeg('profMode', 'seg-btn', data => data.dataset.mode, currentMode);
    ringSeg('profDensity', 'seg-btn', data => data.dataset.density, getSetting('density', 'comfortable'));
    applyAccent(getSetting('accent', 'sand'));
    ringSw('swMotion', !!getSetting('reducemotion', false));
    ringSw('swDraftWarn', !!getSetting('draftwarn', true));
    $('sendDelay').value = String(getSetting('sendDelay', 0));
    $('sendDelay').onchange = () => setSetting('sendDelay', Number($('sendDelay').value));
    if ($('enterSends')) {
        $('enterSends').value = String(getSetting('enterSends', 'auto'));
        $('enterSends').onchange = () => setSetting('enterSends', $('enterSends').value);
    }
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
    if (!connectionDirty)
        syncConnectionUI();
}
/* One place owns the Connections page: ring, field values, placeholders and
   hints. Keeping it here stops the preset buttons and Saved settings from
   drifting apart. */
let connectionDirty = false;
function connectionStatus(text, dirty = true) {
    connectionDirty = dirty;
    $('aiStatus').textContent = text;
    $('aiReset').hidden = !dirty;
}
function syncConnectionUI(cfg = getAIConfig()) {
    if (!connectionDirty)
        connectionStatus(cfg.enabled ? 'Custom connection enabled' : 'Using Puter', false);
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
            ? 'Example: nvidia/nemotron-3.5-lightning-30b-a3b'
            : cfg.provider === 'openai'
                ? 'Example: gpt-4o-mini'
                : 'Used if your endpoint does not list a suitable tier model';
    const fastHint = $('aiFastHint');
    if (fastHint)
        fastHint.textContent = 'Optional — used for titles, follow-ups and memory';
    const corsHint = $('aiCorsHint');
    if (corsHint)
        corsHint.textContent = cfg.corsProxy === 'corsfix'
            ? 'Required for NVIDIA — carries your key through Corsfix'
            : 'Direct only — needs an endpoint that allows browser calls';
    const note = $('aiNote');
    if (note) {
        const routing = cfg.corsProxy === 'corsfix' ? ' Corsfix forwards the authenticated request to your provider.' : '';
        const media = cfg.provider === 'nvidia'
            ? ' NVIDIA uses FLUX.1 Schnell for text-to-image and supports device speech. Switch to Puter for image variations and upscaling.'
            : ' Image generation and natural speech use Puter.';
        note.innerHTML = 'The connection uses <code>/chat/completions</code>. Chat requests include the API key and any context used in the reply, such as history, instructions, and memory. Musa saves the key in this browser.' + routing + media;
    }
}
/* Presets are drafts. Never transfer credentials to another provider. */
function applyAIProviderPreset(provider) {
    const preset = AI_PROVIDERS[provider];
    const draft = readConnectionFromUI();
    if (!preset || draft.provider === provider)
        return null;
    const saved = getAIConfig();
    const next = saved.provider === provider ? saved : {
        ...defaultAIConfig(), provider, baseUrl: preset.baseUrl, model: preset.model,
        utilityModel: preset.utilityModel, corsProxy: preset.corsProxy, enabled: draft.enabled,
    };
    connectionStatus('Preview only. Save to apply this provider.');
    syncConnectionUI(next);
    return next;
}
/* Read the current form without changing the active connection. */
function readConnectionFromUI() {
    const active = $('aiProvider') && $('aiProvider').querySelector('.seg-btn.on');
    const relay = $('aiCors') && $('aiCors').querySelector('.seg-btn.on');
    return {
        enabled: !!($('swCustomAI') && $('swCustomAI').classList.contains('on')),
        provider: active ? active.dataset.provider : getAIConfig().provider,
        baseUrl: (($('aiBaseUrl') || {}).value || '').trim(),
        apiKey: (($('aiApiKey') || {}).value || '').trim(),
        model: (($('aiModel') || {}).value || '').trim(),
        utilityModel: (($('aiUtilityModel') || {}).value || '').trim(),
        corsProxy: relay ? relay.dataset.proxy : getAIConfig().corsProxy,
    };
}
function saveConnectionFromUI() {
    const draft = readConnectionFromUI();
    if (draft.enabled && (!draft.baseUrl || !draft.apiKey)) {
        connectionStatus('Enter a base URL and API key to enable this connection.');
        return;
    }
    try {
        if (draft.baseUrl || draft.apiKey)
            validateConnectionUrl(draft.baseUrl, draft.corsProxy);
    }
    catch (error) {
        connectionStatus(error.message);
        return;
    }
    try {
        setAIConfig(draft);
    }
    catch {
        connectionStatus('Could not save. Check browser storage and retry.');
        return;
    }
    connectionDirty = false;
    syncConnectionUI();
    syncConnectivityModel();
    toast('Connection saved on this device', 'ok');
}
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
    if (!s)
        return;
    s.classList.toggle('on', !!on);
    s.setAttribute('aria-checked', String(!!on));
}
function settingsButtonType(type) {
    return type === 'submit' || type === 'reset' ? type : 'button';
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
                attrs.type = settingsButtonType(old.getAttribute('type'));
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
    $('findPreference').onclick = () => {
        const search = document.createElement('dialog');
        search.className = 'preference-finder';
        search.setAttribute('aria-label', 'Search settings');
        search.innerHTML = '<form method="dialog"><input class="field-input" type="search" placeholder="Search settings…" aria-label="Find a setting" autofocus><button class="utility-pill">Done</button></form><div class="preference-results"></div>';
        m.append(search);
        const field = search.querySelector('input');
        const results = search.querySelector('.preference-results');
        const render = () => {
            results.replaceChildren();
            m.querySelectorAll('.prof-page .pref-label').forEach(label => {
                if (label.closest('[hidden]'))
                    return;
                const page = label.closest('.prof-page');
                const section = page.querySelector('.prof-page-title')?.textContent || '';
                const title = label.textContent.trim();
                if (!(section + ' ' + title).toLowerCase().includes(field.value.toLowerCase().trim()))
                    return;
                const option = document.createElement('button');
                option.type = 'button';
                option.textContent = title;
                const context = document.createElement('small');
                context.textContent = section;
                option.append(context);
                option.onclick = () => {
                    search.close();
                    openSettingsPage(page.id.slice(3));
                    requestAnimationFrame(() => {
                        const row = label.closest('.pref-row') || label;
                        row.tabIndex = -1;
                        row.focus();
                        row.scrollIntoView({ block: 'center', behavior: 'instant' });
                    });
                };
                results.append(option);
            });
            if (!results.children.length)
                results.textContent = 'No matching settings.';
        };
        field.oninput = render;
        field.onkeydown = event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                results.querySelector('button')?.click();
            }
        };
        search.onkeydown = event => event.stopPropagation();
        search.onclose = () => search.remove();
        render();
        search.showModal();
    };
    $('profThemeBtn').onclick = () => { toggleTheme(); syncProfileUI(); };
    $('profFontRow').onclick = () => { if (closeProfile())
        openFontModal(); };
    $('profTourRow').onclick = () => { if (closeProfile())
        setTimeout(openOnboarding, 120); };
    const profileForm = $('profileForm');
    profileForm?.addEventListener('input', () => {
        profileEditorDirty = true;
        if (!profileSaving)
            $('profSaveBtn').disabled = false;
        const status = $('profSyncStatus');
        if (status)
            status.textContent = 'Unsaved changes';
    });
    $('profPhotoChoose').onclick = () => $('profPhotoInput').click();
    $('profPhotoRemove').onclick = () => {
        pendingProfileAvatar = '';
        profileEditorDirty = true;
        $('profSaveBtn').disabled = false;
        applyProfileIdentity(profileForDisplay());
        const status = $('profSyncStatus');
        if (status)
            status.textContent = 'Photo removed from preview. Save profile to apply.';
    };
    $('profPhotoInput').onchange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file)
            return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            toast('Choose a JPG, PNG, or WebP image.', 'err');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast('Choose an image smaller than 5 MB.', 'err');
            return;
        }
        try {
            const avatarData = await resizeProfilePhoto(file);
            pendingProfileAvatar = avatarData;
            profileEditorDirty = true;
            $('profSaveBtn').disabled = false;
            applyProfileIdentity(profileForDisplay());
            const status = $('profSyncStatus');
            if (status)
                status.textContent = 'Photo ready. Save profile to sync it to your Puter account.';
        }
        catch (err) {
            toast('Could not read that image: ' + (err && err.message || err), 'err');
        }
    };
    $('profileForm').onsubmit = async (e) => {
        e.preventDefault();
        const username = $('profUsername').value.trim();
        const fullName = $('profFullName').value.trim();
        const dateOfBirth = $('profDob').value;
        if (username && !/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
            toast('Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.', 'err');
            $('profUsername').focus();
            return;
        }
        if (fullName.length > 80) {
            toast('Full name must be 80 characters or fewer.', 'err');
            return;
        }
        if (!isValidProfileDate(dateOfBirth)) {
            toast('Date of birth must be a valid date that is not in the future.', 'err');
            $('profDob').focus();
            return;
        }
        if (!profileEditorDirty || profileSaving)
            return;
        const previous = getUserProfile();
        const profile = {
            ...previous,
            avatar: pendingProfileAvatar === null ? previous.avatar : pendingProfileAvatar,
            username,
            fullName,
            dateOfBirth,
            updatedAt: Math.max(Date.now(), previous.updatedAt + 1),
        };
        const status = $('profSyncStatus');
        const button = $('profSaveBtn');
        profileSaving = true;
        button.disabled = true;
        if (status)
            status.textContent = 'Saving profile…';
        try {
            localStorage.setItem(profileStorageKey(), JSON.stringify(profile));
        }
        catch (err) {
            if (status)
                status.textContent = 'Could not save locally. Free up browser storage and try again.';
            toast('Could not save the profile on this device: ' + (err && err.message || err), 'err');
            profileSaving = false;
            button.disabled = !profileEditorDirty;
            return;
        }
        profileEditorDirty = false;
        pendingProfileAvatar = null;
        applyProfileIdentity();
        syncProfileFields(profile);
        const synced = user ? await cloudPush(profileStorageKey(), profile) : false;
        profileSaving = false;
        button.disabled = !profileEditorDirty;
        if (status)
            status.textContent = synced
                ? 'Profile saved and synced to your Puter account.'
                : 'Profile saved on this device. Cloud sync will resume when Puter is available.';
        if (profileEditorDirty && status)
            status.textContent = 'Saved. You have newer profile changes to save.';
        if (profileEditorDirty) {
            toast('Earlier changes saved. Save your newer profile changes when ready.', 'warn');
        }
        else if (synced) {
            broadcastChange();
            toast('Profile saved and synced.', 'ok');
        }
        else
            toast('Profile saved on this device; cloud sync is pending.', 'warn');
    };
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
        setGreeting();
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
    $('memForgetChatBtn').onclick = () => {
        const account = user;
        const chats = store().chats;
        const ids = new Set(getAutoMem().items.map(memory => memory.chatId));
        const options = chats.filter(chat => ids.has(chat.id));
        if (!options.length) {
            toast('No memories linked to saved chats.');
            return;
        }
        const picker = document.createElement('dialog');
        picker.className = 'preference-finder';
        picker.setAttribute('aria-label', 'Forget by chat');
        picker.innerHTML = '<form method="dialog"><strong>Forget by chat</strong><button class="utility-pill">Cancel</button></form><p>Remove learned facts. Your chats and saved notes stay intact.</p><div class="preference-results"></div>';
        for (const chat of options) {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = chat.title || 'Untitled chat';
            option.onclick = () => {
                if (!confirm('Forget all facts learned from this chat?') || account !== user)
                    return;
                memoryRevision++;
                purgeAutoMemoryForChats([chat.id]);
                picker.close();
                renderLearnedMemList();
                toast('Learned facts removed', 'ok');
            };
            picker.querySelector('.preference-results').append(option);
        }
        picker.onkeydown = event => event.stopPropagation();
        picker.onclose = () => picker.remove();
        m.append(picker);
        picker.showModal();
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
        if (busy) {
            toast('Wait for the current reply to finish.');
            return;
        }
        undoPendingSend();
        if (chatId)
            clearComposerAttachments();
        tombstoneChats(d.chats.map(c => c.id));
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
    /* The composer owns the tier picker on both Home and chat. */
    $('profModelOpen').onclick = () => {
        if (!closeProfile())
            return;
        closeSb();
        focusModelPicker();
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
            toast('Provider preview loaded. Save to apply.');
        });
    const markConnectionDraft = () => connectionStatus('Unsaved changes. Test or save to continue.');
    const resetKey = () => {
        if (!$('aiApiKey').value) {
            markConnectionDraft();
            return;
        }
        $('aiApiKey').value = '';
        connectionStatus('Destination changed. Re-enter the key for this connection.');
    };
    $('aiBaseUrl').addEventListener('input', resetKey);
    for (const id of ['aiApiKey', 'aiModel', 'aiUtilityModel'])
        $(id).addEventListener('input', markConnectionDraft);
    const corsBox = $('aiCors');
    corsBox.addEventListener('click', e => {
        const button = e.target.closest('.seg-btn');
        if (!button || button.classList.contains('on'))
            return;
        resetKey();
        syncConnectionUI({ ...readConnectionFromUI(), corsProxy: button.dataset.proxy });
    });
    $('swCustomAI').onclick = () => {
        ringSw('swCustomAI', !readConnectionFromUI().enabled);
        markConnectionDraft();
    };
    $('aiReset').onclick = () => { connectionDirty = false; syncConnectionUI(); };
    $('aiSave').onclick = saveConnectionFromUI;
    const testApi = $('aiTest');
    if (testApi)
        testApi.onclick = async () => {
            const b = testApi, old = b.textContent;
            const draft = readConnectionFromUI();
            b.disabled = true;
            b.textContent = 'Testing…';
            try {
                await testAIConnection(draft);
                if (JSON.stringify(draft) === JSON.stringify(readConnectionFromUI()))
                    toast(connectionDirty ? 'Connected. Save to apply changes.' : 'Connection verified.', 'ok');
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
        if (!v)
            memoryRevision++;
        setSetting('memlearning', v);
        ringSw('swMemory', v);
        toast(v ? 'Background memory on' : 'Background memory off');
        if (!v) {
            try {
                window.clearPendingLearnFns?.();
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
    // Browsers require a user gesture. Escape and system gestures can exit independently.
    const fullscreen = $('swFullscreen');
    if (document.fullscreenEnabled && document.documentElement.requestFullscreen && document.exitFullscreen) {
        $('fullscreenRow').hidden = false;
        const button = $('fullscreenBtn');
        button.hidden = false;
        const syncFullscreen = () => {
            const active = !!document.fullscreenElement;
            ringSw('swFullscreen', active);
            button.classList.toggle('is-fullscreen', active);
            button.title = active ? 'Exit full screen' : 'Enter full screen';
            button.setAttribute('aria-label', button.title);
        };
        document.addEventListener('fullscreenchange', syncFullscreen);
        syncFullscreen();
        button.onclick = fullscreen.onclick = async () => {
            button.disabled = fullscreen.disabled = true;
            try {
                if (document.fullscreenElement)
                    await document.exitFullscreen();
                else
                    await document.documentElement.requestFullscreen();
            }
            catch {
                toast('Your browser blocked the full screen change.', 'err');
            }
            finally {
                button.disabled = fullscreen.disabled = false;
                syncFullscreen();
            }
        };
    }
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
        setTimeout(() => {
            if (user && !busy && !chatId && !$('inp').value && !isOverlayOpen() &&
                document.activeElement !== $('inp') && document.body.classList.contains('on-welcome'))
                openOnboarding();
        }, 700);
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
        const raw = localStorage.getItem(userKey('mode'));
        m = getSetting('mode', raw || 'norm');
    }
    catch { /* Keep the default if storage is unavailable. */ }
    if (!['norm', 'dev', 'root'].includes(m))
        m = 'norm';
    currentMode = m;
}
function updateModeUI(m) {
    const picker = $('composerModePicker');
    if (picker) {
        $('composerModeDot').className = 'mode-dot ' + m;
        picker.querySelector('summary').setAttribute('aria-label', 'Chat mode: ' + modeLabel(m));
        picker.querySelectorAll('button[data-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === m)));
    }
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
const composerModePicker = $('composerModePicker');
composerModePicker?.addEventListener('mousedown', event => {
    if (document.activeElement === $('inp'))
        event.preventDefault();
});
composerModePicker?.addEventListener('click', event => {
    const button = event.target.closest('button[data-mode]');
    if (!button)
        return;
    composerModePicker.open = false;
    setMode(button.dataset.mode);
});
document.addEventListener('click', event => {
    if (composerModePicker?.open && !composerModePicker.contains(event.target))
        composerModePicker.open = false;
});
$('backToNormBtn').onclick = () => setMode('norm');
