/* ════════════════════════════════════════
   USAGE TRACKING
   ════════════════════════════════════════ */
const USAGE_DAILY_LIMIT = 100; /* soft visual limit — Puter free tier is ~100 GPT-4o calls/day */
/* Some Puter SDK builds don't expose ai.getLimits() at all. Detect that once
   instead of throwing "is not a function" on every usage refresh. */
let _limitsApiMissing = false;
let _limitRefreshPromise = null;
function usageKey() {
    if (!user)
        return null;
    /* UTC date — NOT local. Two devices in different timezones must share the
       SAME daily key, otherwise each builds musa_usage_v2_<user>_<localdate>
       and never merges (this was why phone showed 1 msg and laptop 17). */
    const d = new Date();
    const dateStr = d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate();
    return 'musa_usage_v2_' + user + '_' + dateStr;
}
/* Epoch ms of the next UTC midnight — the authoritative daily reset boundary,
   shared by every device regardless of local timezone. Stored inside the
   cloud-synced usage object so all devices show the SAME "Resets in"
   countdown. (Local midnight would split devices across timezones.) */
/* One-time migration (guarded PER USER) from the old LOCAL-date usage keys,
   plus permanent housekeeping: any stored usage entry from a PAST UTC day is
   deleted so yesterday's counter can never leak into today's key.
   (Old behaviour re-merged the MAX of every previous day into today's key on
   each boot — that's why the counter appeared to never reset: yesterday's 70
   showed up even after 2 new messages.) */
function migrateLocalUsage() {
    if (!user)
        return;
    const prefix = 'musa_usage_v2_' + user + '_';
    const utcKey = usageKey();
    const today = utcKey.slice(prefix.length);
    /* Always prune past-day keys for this user (walk backwards because we
       remove items while iterating localStorage). */
    let staleRemoved = false;
    for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(prefix) || k === utcKey)
            continue;
        if (k.slice(prefix.length) !== today) {
            localStorage.removeItem(k);
            staleRemoved = true;
        }
    }
    /* Run the legacy fold only ONCE per user — never again after the first fix. */
    const flagKey = 'musa_usage_migrated_v2_' + user;
    if (localStorage.getItem(flagKey))
        return;
    localStorage.setItem(flagKey, '1');
    let best = null;
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(prefix) || k === utcKey)
            continue;
        if (k.slice(prefix.length) !== today)
            continue; // never reuse another day
        try {
            const rec = JSON.parse(localStorage.getItem(k) || '{}');
            if (!rec || typeof rec !== 'object')
                continue;
            if (!best)
                best = { calls: 0, tokens: 0, resetAt: 0 };
            best.calls = Math.max(best.calls, rec.calls || 0);
            best.tokens = Math.max(best.tokens, rec.tokens || 0);
            best.resetAt = Math.max(best.resetAt, rec.resetAt || 0);
        }
        catch { }
    }
    /* Replace today's entry with the SAME-DAY leftover instead of merging on
       top of the old bug's inflated number. If there's no same-day record,
       drop today's key entirely so the counter starts fresh — its value was
       inflated by the old bug. */
    if (best) {
        localStorage.setItem(utcKey, JSON.stringify({
            calls: best.calls,
            tokens: best.tokens,
            resetAt: best.resetAt || nextMidnight()
        }));
        window.__usageNeedsCloudFix = true;
    }
    else if (staleRemoved) {
        localStorage.removeItem(utcKey);
        window.__usageNeedsCloudFix = true;
    }
}
/* One-time cloud fix: the bug's inflated number was also mirrored to the
   cloud for today. Overwrite today's cloud record with the corrected value
   once (runs only after the local migration above flagged it). */
async function pushUsageCorrection() {
    if (!user || !window.__usageNeedsCloudFix)
        return;
    window.__usageNeedsCloudFix = false;
    try {
        const k = usageKey();
        if (!k)
            return;
        const local = getUsage();
        const val = { calls: local.calls, tokens: local.tokens, resetAt: local.resetAt || nextMidnight() };
        await cloudPush(k, val);
        bumpCloudVersion();
        renderUsageMeter(true);
    }
    catch { /* cloud unavailable — local fix still applies */ }
}
function getUsage() {
    const k = usageKey();
    if (!k)
        return { calls: 0, tokens: 0, resetAt: nextMidnight() };
    let raw;
    try {
        raw = JSON.parse(localStorage.getItem(k) || '{}');
    }
    catch {
        raw = {};
    }
    if (!raw || typeof raw !== 'object')
        raw = {};
    return {
        calls: raw.calls || 0,
        tokens: raw.tokens || 0,
        resetAt: (typeof raw.resetAt === 'number' && raw.resetAt > Date.now()) ? raw.resetAt : nextMidnight()
    };
}
function trackUsage(inputChars, outputChars) {
    const k = usageKey();
    if (!k)
        return;
    const u = getUsage();
    u.calls += 1;
    /* rough token estimate: 4 chars ≈ 1 token */
    u.tokens += Math.round((inputChars + outputChars) / 4);
    u.resetAt = u.resetAt || nextMidnight(); // lock in this day's reset boundary
    localStorage.setItem(k, JSON.stringify(u));
    /* Mirror daily usage to the cloud so it's viewable across devices.
       Keyed per-day (usageKey already includes the date) so two devices
       just need to merge their shares when they pull.
       DO A READ-MERGE-WRITE, not a blind push: Puter KV is last-write-wins,
       so a plain push from a device with fewer calls would OVERWRITE the
       cloud with its lower number and the other device's usage would be
       lost. Merge (max) against whatever the cloud currently holds first. */
    (async () => {
        try {
            const remote = await cloudPull(k);
            const base = (remote && typeof remote === 'object') ? remote : {};
            const merged = {
                calls: Math.max(u.calls, base.calls || 0),
                tokens: Math.max(u.tokens, base.tokens || 0),
                resetAt: Math.max(u.resetAt, base.resetAt || 0) || nextMidnight()
            };
            cloudPush(k, merged);
            bumpCloudVersion(); // let other devices pull usage live
            // adopt the merged value locally too so this device shows the union
            localStorage.setItem(k, JSON.stringify(merged));
        }
        catch {
            cloudPush(k, u);
            bumpCloudVersion();
        }
        renderUsageMeter();
    })();
}
function puterLimitForModel(limits, model) {
    return limits && model && typeof limits === 'object' ? limits[model] : null;
}
async function refreshPuterLimitCache(force = false) {
    if (!user || !window.puter || !puter.ai || _limitsApiMissing)
        return;
    if (typeof puter.ai.getLimits !== 'function') {
        _limitsApiMissing = true;
        devLog('getLimits unavailable in this Puter build — using local usage estimate', 'warn');
        return;
    }
    if (!force && Date.now() - _limitCacheTs < LIMIT_NET_MIN_MS)
        return;
    if (_limitRefreshPromise) {
        await _limitRefreshPromise;
        return;
    }
    _limitInFlight = true;
    _limitRefreshPromise = (async () => {
        try {
            _limitCache = await puter.ai.getLimits();
        }
        catch (error) {
            devLog('getLimits failed: ' + (error?.message || error), 'warn');
        }
        finally {
            _limitCacheTs = Date.now();
            _limitInFlight = false;
            _limitRefreshPromise = null;
        }
    })();
    await _limitRefreshPromise;
}
async function assertPuterModelAvailable(model) {
    if (aiConfigured() || !model)
        return;
    let modelLimit = puterLimitForModel(_limitCache, model);
    if (modelLimit && Number(modelLimit.remaining) <= 2) {
        await refreshPuterLimitCache(true);
        modelLimit = puterLimitForModel(_limitCache, model);
    }
    else {
        await refreshPuterLimitCache();
        modelLimit = puterLimitForModel(_limitCache, model);
    }
    if (modelLimit && Number(modelLimit.remaining) <= 0) {
        throw new Error('Puter usage limit reached for the selected model.');
    }
}
function isPuterUsageLimitError(error) {
    const message = String(error?.message || error || '');
    return /puter.{0,30}(?:usage|model).{0,30}limit reached/i.test(message) ||
        /(?:usage|daily|quota).{0,30}(?:limit|allowance|quota).{0,20}(?:reach|exhaust|exceed|used up)?/i.test(message) ||
        /(?:quota|allowance).{0,20}(?:exhaust|exceed|used up)/i.test(message);
}
/* Pull a remote day's usage and merge it with local (max of each field
   so concurrent device usage is additive without double-counting). */
async function syncUsageFromCloud() {
    const k = usageKey();
    if (!k)
        return;
    try {
        const remote = await cloudPull(k);
        if (!remote || typeof remote !== 'object')
            return;
        const local = getUsage();
        const merged = {
            calls: Math.max(local.calls, remote.calls || 0),
            tokens: Math.max(local.tokens, remote.tokens || 0),
            // reset boundary = later of the two, so both devices land on the same day
            resetAt: Math.max(local.resetAt || 0, remote.resetAt || 0) || nextMidnight()
        };
        /* Use the larger count — additive-counting across devices isn't
           perfectly accurate but never loses data and never double counts. */
        localStorage.setItem(k, JSON.stringify(merged));
        /* Propagate the authoritative boundary back to the cloud so the OTHER
           device converges to the SAME reset time. Without this, the device that
           pushed last keeps its own number and the two stay split (this was the
           cause of the laptop=9h/phone=1h mismatch across timezones). Only push
           when we actually have a later boundary than the cloud currently holds. */
        if (merged.resetAt > (remote.resetAt || 0)) {
            cloudPush(k, merged);
            bumpCloudVersion();
        }
        renderUsageMeter();
    }
    catch { /* cloud unavailable — keep local */ }
}
function resetTimeStr() {
    const u = getUsage();
    const resetAt = u.resetAt || nextMidnight();
    const diff = Math.max(0, resetAt - Date.now());
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    if (h === 0)
        return `Resets in ${m}m`;
    return `Resets in ${h}h ${m}m`;
}
async function renderUsageMeter(force = false) {
    const u = getUsage();
    const callsEl = document.getElementById('usageCallsVal');
    const tokensEl = document.getElementById('usageTokensVal');
    const barEl = document.getElementById('usageBarFill');
    const resetEl = document.getElementById('usageResetTime');
    if (!callsEl)
        return;
    // Fetch real limits from Puter
    let pct = Math.min(100, (u.calls / USAGE_DAILY_LIMIT) * 100);
    if (user && window.puter) {
        const now = Date.now();
        try {
            /* `force` re-renders from cache immediately, but the network round trip
               is always rate-limited to LIMIT_NET_MIN_MS and never runs twice at
               once — see the note where LIMIT_NET_MIN_MS is declared. */
            /* Puter quotas say nothing about a custom endpoint's usage. */
            if (!aiConfigured() && !cloudSuspended() && !_limitsApiMissing && !_limitInFlight && (now - _limitCacheTs >= LIMIT_NET_MIN_MS))
                await refreshPuterLimitCache();
            const limits = _limitCache;
            const modelLimit = puterLimitForModel(limits, selectedModel);
            if (modelLimit) {
                pct = Math.min(100, (1 - (modelLimit.remaining / modelLimit.limit)) * 100);
                /* If the currently-selected model is out of quota, trigger the fallback
                   — but never yank the model out from under an in-flight response. */
                if (Number(modelLimit.remaining) <= 0 && !busy)
                    markModelLimited(selectedModel, true);
            }
        }
        catch (e) { /* fallback to local count */ }
    }
    callsEl.textContent = u.calls;
    tokensEl.textContent = u.tokens >= 1000 ? (u.tokens / 1000).toFixed(1) + 'k' : u.tokens;
    const callsUnit = document.getElementById('usageCallsUnit');
    if (callsUnit)
        callsUnit.textContent = u.calls === 1 ? 'message' : 'messages';
    const tokensUnit = document.getElementById('usageTokensUnit');
    if (tokensUnit)
        tokensUnit.textContent = u.tokens === 1 ? 'token' : 'tokens';
    barEl.style.width = pct + '%';
    barEl.className = 'usage-bar-fill' + (pct >= 90 ? ' over' : pct >= 65 ? ' warn' : '');
    if (resetEl)
        resetEl.textContent = resetTimeStr();
}
/* ── BRANCH STATE ──
   branches: array of { id, name, forkIndex, msgs }
   forkIndex = the index into the parent (main) msgs at which this branch diverges.
   activeBranch = null means we're on main thread. Otherwise = branch id. */
let branches = []; // all branches for current chat
let activeBranch = null; // null = main, else branch id
let branchCounter = 0; // monotonically increasing for naming
const $ = (id) => document.getElementById(id);
/* Legacy label map — keeps old persisted chats readable. Live model names
   come from the Puter catalog (see modelEntry/modelLabel). */
const MODELS = {
    'gpt-4o': { label: 'GPT-4o', dot: 'gpt' },
    'gpt-4o-mini': { label: 'GPT-4o Mini', dot: 'musa' },
    'gpt-5.4-nano': { label: 'GPT-5.4 Nano', dot: 'gpt' },
};
/* Cheap model for background tasks: titles, memory mining, follow-up
   suggestions. Kept separate from the user's chosen chat model. */
const UTILITY_MODEL = 'gpt-5.4-nano';
/* How each working mode presents itself. The storage keys (norm/dev/root)
   stay stable so existing chats keep their mode; only the language changed. */
const MODE_META = {
    norm: { label: 'Everyday', chip: 'Everyday', short: 'Everyday', desc: 'Balanced help for everyday tasks' },
    dev: { label: 'Developer', chip: 'Developer', short: 'Developer', desc: 'Code, systems and debugging' },
    root: { label: 'Deep Research', chip: 'Research', short: 'Deep Research', desc: 'Thorough analysis and long-form reasoning' },
};
function modeLabel(m) { return (MODE_META[m] || MODE_META.norm).label; }
function modeChip(m) { return (MODE_META[m] || MODE_META.norm).chip; }
/* ════════════════════════════════════════
   MODEL CATALOG
   The live list comes from puter.ai.listModels(); this curated set is the
   offline/fallback view and defines the recommended order.
   ════════════════════════════════════════ */
const MODEL_FALLBACK = [
    { id: 'gpt-5.4-nano', name: 'GPT-5.4 Nano', provider: 'openai', context: 128000 },
    { id: 'gpt-5.5', name: 'GPT-5.5', provider: 'openai', context: 400000 },
    { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', provider: 'openai', context: 400000 },
    { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', provider: 'claude', context: 200000 },
    { id: 'claude-opus-4-8', name: 'Claude Opus 4.8', provider: 'claude', context: 200000 },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite', provider: 'gemini', context: 1000000 },
    { id: 'deepseek-chat', name: 'DeepSeek Chat', provider: 'deepseek', context: 66000 },
];
const LOCAL_MODEL_CATALOG = [
    { id: 'gemma-3-270m-it-q4', name: 'Gemma 3 · 270M IT', provider: 'gemma', context: 2048, local: true, autoDownload: true, blurb: 'On-device · auto-downloads once' },
    { id: 'gemma-3-1b-it-q4', name: 'Gemma 3 · 1B IT', provider: 'gemma', context: 4096, local: true, autoDownload: false, blurb: 'On-device · manual download' },
    { id: 'llama-3.2-1b-it-q4', name: 'Llama 3.2 · 1B IT', provider: 'llama', context: 4096, local: true, autoDownload: false, blurb: 'On-device · manual download' },
];
const RECOMMENDED_IDS = ['gpt-5.4-nano', 'gpt-5.5', 'gpt-5.6-luna', 'claude-sonnet-5', 'gemini-3.5-flash-lite', 'claude-opus-4-8'];
const MODEL_BLURBS = {
    'gpt-5.4-nano': 'Fast · everyday tasks',
    'gpt-5.5': 'Smart · best all-round',
    'gpt-5.6-luna': 'Smart · long context',
    'claude-sonnet-5': 'Strong writing & code',
    'claude-opus-4-8': 'Deepest reasoning',
    'gemini-3.5-flash-lite': 'Fast · huge context',
    'deepseek-chat': 'Fast · low cost',
};
const PROVIDER_LABEL = {
    openai: 'OpenAI', nvidia: 'NVIDIA NIM', claude: 'Anthropic', anthropic: 'Anthropic', gemini: 'Google', google: 'Google',
    deepseek: 'DeepSeek', xai: 'xAI', meta: 'Meta', mistral: 'Mistral', openrouter: 'OpenRouter',
    infron: 'Infron', reka: 'Reka', alibaba: 'Alibaba', qwen: 'Qwen', perplexity: 'Perplexity',
};
/* Every provider gets its own dot colour. Known brands keep the exact colours
   the stylesheet already uses; anything else gets a hue hashed out of its name
   (3600 possible tenths-of-a-degree), with a golden-angle nudge to skip any
   slot a previous provider already claimed — so no two providers in the picker
   can end up sharing a colour. */
const PROVIDER_DOT = {
    gpt: '#19c37d', openai: '#19c37d', nvidia: '#76b900', musa: 'var(--accent)',
    claude: '#d97757', anthropic: '#d97757',
    gemini: '#4285f4', google: '#4285f4', deepseek: '#4d6bfe',
    meta: '#0866ff', llama: '#0866ff', mistral: '#ff7000', xai: '#c9c9c9',
    openrouter: '#4d6bfe', infron: '#8b5cf6', reka: '#ec4899', alibaba: '#ff6a00',
    qwen: '#615ced', perplexity: '#20b8c4', other: 'var(--text-3)',
};
let _dotColor = {};
const _dotUsed = new Set();
function providerDotColor(provider) {
    const p = String(provider || 'other').toLowerCase();
    if (PROVIDER_DOT[p])
        return PROVIDER_DOT[p];
    if (_dotColor[p])
        return _dotColor[p];
    let h = 2166136261;
    for (let i = 0; i < p.length; i++) {
        h ^= p.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    /* 3600 possible tenths-of-a-degree; if two names ever land on the same one,
       step around the wheel in golden-angle jumps until the slot is free. */
    let hue = ((h >>> 0) % 3600) / 10;
    for (let n = 0; n < 3600 && _dotUsed.has(hue.toFixed(1)); n++)
        hue = (hue + 137.5) % 360;
    const key = hue.toFixed(1);
    _dotUsed.add(key);
    return _dotColor[p] = 'hsl(' + key + ', 70%, 58%)';
}
let _models = [];
let _modelsLoadedAt = 0;
const _limitedModels = new Map(); // model id -> restore epoch ms
function isModelLimited(id) { return _limitedModels.has(id); }
const CHIP_DATA = {
    norm: [
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>', title: 'Write', sub: 'Develop an idea or edit a draft', p: 'Help me shape a rough idea into a clear first draft. Ask me about the audience, purpose, and tone before writing.' },
        { icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/></svg>', title: 'Build', sub: 'Plan a feature or debug code', p: 'Help me plan a small software feature. Ask what I want it to do and what stack I use, then suggest a first implementation and how to verify it.' },
        { icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h6a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H4zm16 0h-4a3 3 0 0 0-3 3v12a3 3 0 0 1 3-3h4z"/></svg>', title: 'Learn', sub: 'Break down a difficult topic', p: 'Teach me a topic step by step. Start by asking what topic I want to learn and what I already know, then use an example and give me one practice question.' },
        { icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m21 16-5-5-7 9"/></svg>', title: 'Create an image', sub: 'Start with a visual concept', p: 'Create an image of a modern reading room at dusk, with warm lamps, rain on the windows, and a deep blue and amber palette.' }
    ],
    dev: [
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>', title: 'Security Audit', sub: 'Analyze attack vectors', p: 'Perform a thorough security audit of this web architecture: React, Node.js, PostgreSQL. What attack vectors are most critical?' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>', title: 'Creative Coding', sub: 'Interactive Particle System', p: 'Write a complete HTML canvas app with a physics-based particle system that reacts to mouse movement.' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>', title: 'System Design', sub: 'Distributed Consensus', p: 'Explain how distributed systems handle consensus with Raft and Paxos, including CAP theorem trade-offs.' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>', title: 'Refactor Code', sub: 'Optimize for performance', p: 'Show me advanced patterns for optimizing React re-renders in a large-scale data dashboard.' }
    ],
    root: [
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>', title: 'Deep Dive', sub: 'Weigh both sides of an issue', p: 'Give me a structured analysis of the strongest arguments for and against remote work for early-career engineers, including the evidence and the main uncertainties.' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>', title: 'Research Brief', sub: 'Map a complex topic', p: 'Build a research brief on the state of solid-state batteries: key approaches, leading players, remaining technical barriers, and what to watch over the next three years.' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>', title: 'Strategy Memo', sub: 'Compare explanations of the Fermi paradox', p: 'Write a strategy memo comparing the leading proposed solutions to the Fermi Paradox and assess which is most defensible given current evidence.' },
        { icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 9-9"/><path d="M14.5 6.5 18 3l3 3-3 3"/><path d="M3 14l1.5-1.5"/><path d="m14 21-1-1"/></svg>', title: 'Explain Deeply', sub: 'How AI models learn', p: 'Explain how large language models are trained and aligned, focusing on the actual mechanisms and the open questions rather than analogies.' }
    ]
};
const TONES = {
    'default': { label: 'Default', color: 'var(--tone-default)', prompt: '' },
    'creative': { label: 'Creative', color: 'var(--tone-creative)', prompt: 'Adopt a highly creative, imaginative, and evocative tone. Use vivid metaphors and rich descriptions.' },
    'concise': { label: 'Concise', color: 'var(--tone-concise)', prompt: 'Be extremely concise. Provide direct answers with absolutely no filler or preamble.' },
    'brutal': { label: 'Brutally Honest', color: 'var(--tone-brutal)', prompt: 'Be brutally honest and direct. Focus on objective facts and direct critique without politeness filters.' },
    'playful': { label: 'Playful', color: 'var(--tone-playful)', prompt: 'Adopt a playful, witty, and humorous tone. Use puns and a lighthearted style.' }
};
const CHAOS_PROMPTS = [
    "Rewrite the following message as a noir detective investigating a case. Keep the core intent but change the style and framing entirely.",
    "Rewrite the following message as a medieval scholar from the 14th century. Use archaic language and framing.",
    "Rewrite the following message as an alien anthropologist observing human culture. Use a clinical yet bewildered tone.",
    "Rewrite the following message as a trickster god who enjoys metaphors and riddles.",
    "Rewrite the following message as a time traveler from the year 2050 who is nostalgic for primitive 2024 technology."
];
