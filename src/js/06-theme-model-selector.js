/* ═══════════════════════════════════════

   THEME

   ═══════════════════════════════════════ */
/* Theme choice is 'dark' | 'light' | 'system' (follows the device). */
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
        choice = 'light';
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
    const eff = document.body.getAttribute('data-theme') || 'light';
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
/* ════════════════════════════════════════

   MERMAID THEME SYNC

   ════════════════════════════════════════ */
let _mermaidThemeTimer = null;
new MutationObserver(function () {
    if (_mermaidThemeTimer)
        clearTimeout(_mermaidThemeTimer);
    _mermaidThemeTimer = setTimeout(function () { refreshMermaid(); }, 150);
}).observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
/* ═══════════════════════════════════════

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
    document.querySelectorAll('.model-opt').forEach(function (o) {
        var on = o.dataset.model === model;
        o.classList.toggle('selected', on);
        o.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    updateRateLimitChip();
}
function defaultModelId() {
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
    var m = _models.find(function (x) { return x.id === id; }) || MODEL_FALLBACK.find(function (x) { return x.id === id; });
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
function renderModelPicker(searchValue) {
    var displayed = _models.filter(function (m) { return !searchValue || true; });
    var items = [];
    for (var i = 0; i < displayed.length; i++) {
        var m = displayed[i];
        var sel = m.id === selectedModel;
        var lim = isModelLimited(m.id);
        var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
        items.push('<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '<span class="model-dot ' + esc(m.provider) + '" style="background: hsl(--h:180, 80%, 55%)"></span>' + '<span class="model-opt-main">' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '</span>' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '</button>');
    }
    var html = items.join('');
    var listEl = $('modelList');
    if (listEl)
        listEl.innerHTML = html || '<div class="model-empty">No models available.</div>';
    var cnt = $('modelCount');
    if (cnt)
        count.textContent = _models.length + ' models available';
}
function openModelDrop() {
    var drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.classList.add('on');
    if (btn)
        btn.setAttribute('aria-expanded', 'true');
    renderModelPicker('');
    // Search input no longer used; just focus the model button
    if (btn)
        btn.focus();
}
function closeModelDrop() {
    var drop = $('modelDrop'), btn = $('modelBtn');
    if (!drop)
        return;
    drop.classList.remove('on');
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
});
// Model option selection via event delegation on modelList
var modelListEl = $('modelList');
if (modelListEl) {
    modelListEl.addEventListener('click', function (e) {
        var opt = e.target.closest('.model-opt');
        if (opt && opt.dataset.model) {
            var modelId = opt.dataset.model;
            applyModelUI(modelId);
            setSetting('model', modelId);
            closeModelDrop();
        }
    });
}
/* ═══════════════════════════════════════

   MODEL OPT NAVIGATION

   ════════════════════════════════════════ */
function modelOpts() {
    var list = $('modelList');
    return list ? Array.from(list.querySelectorAll('.model-opt')) : [];
}
function focusModelOpt(dir) {
    var opts = modelOpts();
    if (!opts.length)
        return;
    var i = opts.indexOf(document.activeElement);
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
function markModelLimited(id) {
    id = id || selectedModel;
    if (!id || _limitedModels.has(id))
        return false;
    var restoreIn = 5 * 60 * 1000;
    _limitedModels.set(id, Date.now() + restoreIn);
    renderModelPicker('');
    var next = pickFallbackModel(id);
    if (next) {
        applyModelUI(next);
        setSetting('model', selectedModel);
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
        prose.innerHTML = renderMarkdown(text);
    }
}
/* ═══════════════════════════════════════

   AI CALL LOGIC

   ═══════════════════════════════════════ */
async function callAI(userMsg, imgDataUrl, isRegen) {
    if (window.__aiRunning) {
        devLog('callAI ignored — already generating', 'warn');
        return;
    }
    if (_rateRetryTimer) {
        clearTimeout(_rateRetryTimer);
        _rateRetryTimer = null;
    }
    window.__aiRunning = true;
    var wantsDoc = !!documentIntent(userMsg);
    var sysPrompt = buildSysPrompt();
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
    showTyping();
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
    var trail = [];
    /* One model turn. The first turn paints into the visible streaming row;
  
       intermediate agent turns are gathered silently so tool traffic cannot
  
       flicker the UI or confuse the single final render. */
    var modelTurn = async function (msgs, display) {
        streamDirty = false;
        lastFlush = 0;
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
        fullText = await modelTurn(messages, true);
        removeTyping();
        removeStreaming();
        if (activeToolList().length && fullText.trim() && !abortRequested) {
            showTyping();
            try {
                var agent = await runAgentLoop({
                    messages: messages,
                    firstText: fullText.trim(),
                    callModel: function (msgs) { return modelTurn(msgs, false); },
                    signal: _signal,
                });
                fullText = agent.text;
                trail = agent.trail || [];
            }
            catch (e) {
                devLog('Agent loop failed: ' + ((e && e.message) || e), 'err');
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
            var switched = aiConfigured() ? false : markModelLimited(selectedModel);
            _modelRetryDepth++;
            if (!switched || _modelRetryDepth > 3) {
                _modelRetryDepth = 0;
                devLog('Rate limit: no alternative model available', 'err');
                removeTyping();
                renderMsg('That model is at its limit right now. Try again in a few minutes, or pick another model from the header.', 'ai', true);
                return;
            }
            _rateRetryTimer = setTimeout(function () {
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
            refreshHealthCheck();
    }
    /* Helper: push + render the final AI message (post-gen side effects) */
    function renderFinal(text, tone, aiIdx, animate) {
        if (!text) {
            devLog('AI returned empty', 'err');
            renderMsg('The AI returned an empty response. Try again.', 'ai', true);
            return null;
        }
        var marked = parseDocBlock(text);
        var parsed = marked || makeDocFromReply(userMsg, text);
        var effText = parsed ? parsed.content : text;
        var finalText = (!marked && parsed)
            ? '[DOCUMENT]\ntype: ' + parsed.type + '\ntitle: ' + parsed.title + '\n[CONTENT]\n' + parsed.content + '\n[END DOCUMENT]'
            : text;
        var ts = new Date().toISOString();
        chatMsgs.push({ role: 'ai', text: finalText, tone, ts, model: selectedModel });
        renderMsg(finalText, 'ai', animate, null, tone, aiIdx, false, ts, selectedModel);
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
        var chip = document.createElement('span');
        chip.className = 'rate-restore-chip';
        chip.id = 'rateLimitChip';
        chip.title = modelLabel(soonestId) + ' restores in about ' + mins + ' min';
        chip.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>' + mins + 'm';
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
            m.includes('limit exceeded') || m.includes('insufficient_quota') ||
            /\b429\b/.test(m);
    }
    /* ═══════════════════════════════════════
    
       MODEL OPT RERENDER (legacy IIFE)
    
       ════════════════════════════════════════ */
    (function () {
        'use strict';
        var listEl = $('modelList');
        if (!listEl)
            return;
        var items = [];
        for (var i = 0; i < _models.length; i++) {
            items.push(_models[i]);
        }
        listEl.innerHTML = items.map(function (m) {
            var sel = m.id === selectedModel;
            var lim = isModelLimited(m.id);
            var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
            return '<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '<span class="model-dot ' + esc(m.provider) + '" style="background: hsl(--h:180, 80%, 55%)"></span>' + '<span class="model-opt-main">' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '</span>' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '</button>';
        }).join('');
        '<div class="model-empty">No models available.</div>';
        var cnt = $('modelCount');
        if (cnt)
            count.textContent = _models.length + ' models available';
    })();
    (function () {
        'use strict';
        var listEl = $('modelList');
        if (!listEl)
            return;
        var html = '';
        for (var i = 0; i < _models.length; i++) {
            var m = _models[i];
            var sel = m.id === selectedModel;
            var lim = isModelLimited(m.id);
            var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
            html += '<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n' + '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n' + '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
        }
        join('');
        '<div class="model-empty">No models available.</div>';
        var cnt = $('modelCount');
        if (cnt)
            count.textContent = _models.length + ' models available';
    })();
    (function () {
        'use strict';
        var listEl = $('modelList');
        if (!listEl)
            return;
        var html = '`';
        for (var i = 0; i < _models.length; i++) {
            var m = _models[i];
            var sel = m.id === selectedModel;
            var lim = isModelLimited(m.id);
            var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
            html += String.fromCharCode(10); // newline
            html += '<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n' + '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n' + '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
        }
        join('');
        '<div class="model-empty">No models available.</div>';
        var cnt = $('modelCount');
        if (cnt)
            count.textContent = _models.length + ' models available';
    })();
    (function () {
        'use strict';
        var listEl = $('modelList');
        if (!listEl)
            return;
        var html = '<button type="button" class="model-opt'; // html string starts
        html += (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n';
        html += '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n';
        html += '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
    }).join('');
    '<div class="model-empty">No models available.</div>';
    var cnt = $('modelCount');
    if (cnt)
        count.textContent = _models.length + ' models available';
}
(function () {
    'use strict';
    var listEl = $('modelList');
    if (!listEl)
        return;
    var html = '';
    for (var i = 0; i < _models.length; i++) {
        var m = _models[i];
        var sel = m.id === selectedModel;
        var lim = isModelLimited(m.id);
        var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
        html += '<button type="button" class="model-opt' + (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n' + '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n' + '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
    }
    join('');
    '<div class="model-empty">No models available.</div>';
    var cnt = $('modelCount');
    if (cnt)
        count.textContent = _models.length + ' models available';
})(function () {
    'use strict';
    var listEl = $('modelList');
    if (!listEl)
        return;
    var html = '`<button type="button" class="model-opt'; // html string starts
    html += (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n';
    html += '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n';
    html += '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
}).join('');
'<div class="model-empty">No models available.</div>';
var cnt = $('modelCount');
if (cnt)
    count.textContent = _models.length + ' models available';
(function () {
    'use strict';
    var listEl = $('modelList');
    if (!listEl)
        return;
    var html = '';
    for (var i = 0; i < _models.length; i++) {
        var m = _models[i];
        var sel = m.id === selectedModel;
        var lim = isModelLimited(m.id);
        var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
        html += '`<button type="button" class="model-opt'; // html += '<button ...'
        html += (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n';
        html += '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n';
        html += '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
        join('');
        '<div class="model-empty">No models available.</div>';
        var cnt = $('modelCount');
        if (cnt)
            count.textContent = _models.length + ' models available';
    }
    (function () {
        'use strict';
        var listEl = $('modelList');
        if (!listEl)
            return;
        var html = '';
        for (var i = 0; i < _models.length; i++) {
            var m = _models[i];
            var sel = m.id === selectedModel;
            var lim = isModelLimited(m.id);
            var sub = MODEL_BLURBS[m.id] || PROVIDER_LABEL[m.provider] || m.provider;
            html += '`<button type="button" class="model-opt'; // html += '<button ...'
            html += (sel ? ' selected' : '') + (lim ? ' limited' : '') + '" data-model="' + esc(m.id) + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" tabindex="0">' + '\n';
            html += '<span class="model-dot ' + esc(m.provider) + '" style="background:' + providerDotColor(m.provider) + '"></span>' + '\n';
            html += '<span class="model-opt-main">' + '\n' + '<span class="model-opt-name">' + esc(m.name) + '</span>' + '\n' + '<span class="model-opt-sub">' + esc(sub) + (m.context ? ' · ' + contextLabel(m.context) : '') + '</span>' + '\n' + '</span>' + '\n' + (sel ? '<span class="model-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>' : '') + '\n' + '</button>' + '\n';
            join('');
            '<div class="model-empty">No models available.</div>';
            var cnt = $('modelCount');
            if (cnt)
                count.textContent = _models.length + ' models available';
        }
    });
});
