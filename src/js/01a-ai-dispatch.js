/* ═══════════════════════════════════════════════════════════════
   AI DISPATCH — Puter by default, optional OpenAI-compatible endpoint

   Every text generation in the app goes through `aiChat()`. Unless the user
   explicitly enables a custom connection in Settings → Connections, this is a
   transparent pass-through to `puter.ai.chat`, so the existing auth, model
   catalogue and sign-in flow keep working exactly as before.

   The custom connection speaks POST {baseUrl}/chat/completions and returns
   the same shapes the app already understands: an async iterable of
   `{ text }` for streaming, or a normalised object for one-shot calls.
   Credentials are written to localStorage only — never to the Puter KV that
   syncs settings between devices.

   Provider presets only fill in sensible defaults. OpenAI and NVIDIA NIM both
   speak this exact /chat/completions + Bearer + SSE dialect; "custom" keeps the
   original bring-your-own-URL behaviour.
   ═══════════════════════════════════════════════════════════════ */
/* The same endpoint the official Corsfix SDK uses (proxy.corsfix.com/?sdk=1&url=).
   Inlined so the static app stays a single classic bundle — no extra script. */
const CORSFIX_PROXY = 'https://proxy.corsfix.com/?sdk=1&url=';
const MODEL_TIERS = {
    instant: 'Instant',
    thinking: 'Thinking',
    smart: 'Super Smart',
};
const TIER_PREFERENCES = {
    puter: {
        instant: ['gpt-5.4-nano', 'gemini-3.5-flash-lite', 'deepseek-chat'],
        thinking: ['gpt-5.5', 'claude-sonnet-5', 'gpt-5.6-luna'],
        smart: ['claude-opus-4-8', 'gpt-5.6-luna', 'gpt-5.5', 'claude-sonnet-5'],
    },
    openai: {
        instant: ['gpt-5.4-nano', 'gpt-4.1-mini', 'gpt-4o-mini'],
        thinking: ['gpt-5.4-mini', 'o4-mini', 'gpt-4.1'],
        smart: ['gpt-5.5', 'gpt-5.4', 'gpt-4.1', 'gpt-4o'],
    },
    nvidia: {
        instant: ['nvidia/nemotron-3.5-lightning-30b-a3b', 'z-ai/glm-5.3-flash'],
        thinking: ['moonshotai/kimi-k3.1-pro', 'mistralai/mistral-large-4-1t-a52b'],
        smart: ['nvidia/nemotron-3-ultra-550b-a55b', 'mistralai/mistral-large-4-1t-a52b'],
    },
};
function modelTierForId(id) {
    const name = String(id || '').split('/').pop().toLowerCase();
    if (/(^o[134](?:$|-)|reason|think|deepseek-r1|sonnet|gpt-5\.5)/.test(name))
        return 'thinking';
    if (/(nano|mini|flash|lite|lightning|small|haiku|turbo)/.test(name))
        return 'instant';
    return 'smart';
}
function rankTierModels(tier, provider, ids, fallback = '') {
    const textModels = ids.filter(id => !/(embed|rerank|whisper|speech|transcri|moderation|image|dall-e|tts|realtime|audio)/i.test(id));
    const preferred = (TIER_PREFERENCES[provider]?.[tier] || []).map(id => textModels.find(available => available === id || available.endsWith('/' + id))).filter(Boolean);
    const matches = textModels.filter(id => modelTierForId(id) === tier &&
        (provider !== 'custom' || tier !== 'smart' || /(?:opus|ultra|max|large|pro|gpt-5|kimi-k)/i.test(id)));
    return [...new Set([...preferred, ...matches, fallback, ...textModels])].filter(Boolean);
}
const AI_PROVIDERS = {
    openai: {
        label: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
        corsProxy: 'direct',
        model: 'gpt-4o-mini',
        utilityModel: 'gpt-4o-mini',
        keyPlaceholder: 'sk-…',
        models: [
            { id: 'gpt-4o-mini', name: 'GPT-4o mini', context: 128000 },
            { id: 'gpt-4o', name: 'GPT-4o', context: 128000 },
            { id: 'gpt-4.1-mini', name: 'GPT-4.1 mini', context: 1047576 },
            { id: 'gpt-4.1', name: 'GPT-4.1', context: 1047576 },
            { id: 'o4-mini', name: 'o4-mini', context: 200000 },
        ],
    },
    nvidia: {
        label: 'NVIDIA NIM',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        /* NVIDIA sends no Access-Control-Allow-Origin header. Corsfix is opt-out
           so selecting the preset just works, with the key handling explained in
           the Connections note. */
        corsProxy: 'corsfix',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        utilityModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        keyPlaceholder: 'nvapi-…',
        models: [
            { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'Nemotron 3.5 Lightning', context: 1048576 },
            { id: 'nvidia/nemotron-3-ultra-550b-a55b', name: 'Nemotron 3 Ultra', context: 1048576 },
            { id: 'mistralai/mistral-large-4-1t-a52b', name: 'Mistral Large 4', context: 262144 },
            { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash', context: 1048576 },
            { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', context: 1048576 },
        ],
    },
    custom: {
        label: 'Custom',
        baseUrl: '',
        corsProxy: 'direct',
        model: '',
        utilityModel: '',
        keyPlaceholder: 'API key',
        models: [],
    },
};
function inferAIProvider(baseUrl) {
    try {
        const origin = new URL(baseUrl).origin;
        if (origin === 'https://integrate.api.nvidia.com')
            return 'nvidia';
        if (origin === 'https://api.openai.com')
            return 'openai';
    }
    catch { /* Incomplete URL while editing. */ }
    return 'custom';
}
function aiProviderModels(provider) {
    const preset = AI_PROVIDERS[provider] || AI_PROVIDERS.custom;
    return Array.isArray(preset.models) ? preset.models : [];
}
function defaultAIConfig() {
    return { enabled: false, provider: 'custom', baseUrl: '', apiKey: '', model: '', utilityModel: '', corsProxy: 'direct' };
}
function currentNvidiaModel(model) {
    return model === 'nvidia/nemotron-3.5-bolt-e4b'
        ? 'nvidia/nemotron-3.5-lightning-30b-a3b'
        : String(model || '').trim();
}
/* Deliberately NOT getSetting/setSetting: setSetting calls cloudPush. */
function getAIConfig() {
    const fallback = defaultAIConfig();
    try {
        const raw = localStorage.getItem(userKey('aiConnection'));
        const cfg = raw ? JSON.parse(raw) : null;
        if (!cfg || typeof cfg !== 'object')
            return fallback;
        const baseUrl = String(cfg.baseUrl || '').trim();
        /* Older saved connections have no provider field — recognise the two
           official gateways from their URLs so existing users keep working. */
        const inferred = inferAIProvider(baseUrl);
        const provider = inferred !== 'custom'
            ? inferred
            : (AI_PROVIDERS[cfg.provider] ? cfg.provider : 'custom');
        const savedProxy = String(cfg.corsProxy || '').trim();
        /* Older NIM connections predate the relay field — turn the relay on for
           them so upgrading does not reintroduce the CORS "Failed to fetch" bug. */
        const corsProxy = savedProxy === 'corsfix' || savedProxy === 'direct'
            ? savedProxy
            : (provider === 'nvidia' ? 'corsfix' : 'direct');
        return {
            enabled: !!cfg.enabled,
            provider,
            baseUrl,
            apiKey: String(cfg.apiKey || '').trim(),
            model: provider === 'nvidia' ? currentNvidiaModel(cfg.model) : String(cfg.model || '').trim(),
            utilityModel: provider === 'nvidia' ? currentNvidiaModel(cfg.utilityModel) : String(cfg.utilityModel || '').trim(),
            corsProxy,
        };
    }
    catch {
        return fallback;
    }
}
function setAIConfig(cfg) {
    const suppliedProxy = !!(cfg && Object.prototype.hasOwnProperty.call(cfg, 'corsProxy'));
    const next = { ...defaultAIConfig(), ...(cfg || {}) };
    next.baseUrl = String(next.baseUrl || '').trim();
    /* An explicit preset always wins — "Custom" must stay custom even while the
       field still holds a gateway URL the user is about to edit. Only configs
       with no usable provider fall back to URL inference. */
    next.provider = AI_PROVIDERS[next.provider]
        ? next.provider
        : (inferAIProvider(next.baseUrl) || 'custom');
    if (next.provider === 'nvidia') {
        next.model = currentNvidiaModel(next.model);
        next.utilityModel = currentNvidiaModel(next.utilityModel);
    }
    next.corsProxy = !suppliedProxy
        ? ((AI_PROVIDERS[next.provider] || AI_PROVIDERS.custom).corsProxy || 'direct')
        : (next.corsProxy === 'corsfix' || next.corsProxy === 'direct'
            ? next.corsProxy
            : ((AI_PROVIDERS[next.provider] || AI_PROVIDERS.custom).corsProxy || 'direct'));
    localStorage.setItem(userKey('aiConnection'), JSON.stringify(next));
    return next;
}
function aiConfigured() {
    const cfg = getAIConfig();
    return !!(cfg.enabled && cfg.baseUrl && cfg.apiKey);
}
/* Connections may expose a model catalog. Keep discoveries in memory
   and associate them with the exact connection that returned them. */
let connectionCatalog;
function connectionCatalogMatches(cfg) {
    return !!connectionCatalog && connectionCatalog.baseUrl === cfg.baseUrl && connectionCatalog.apiKey === cfg.apiKey;
}
function connectionCatalogModels(cfg) {
    return connectionCatalogMatches(cfg) ? connectionCatalog.ids : [];
}
function refreshConnectionCatalog(cfg = getAIConfig()) {
    if (!cfg.enabled || !cfg.apiKey || !cfg.baseUrl)
        return;
    if (connectionCatalogMatches(cfg) && (connectionCatalog.loading || connectionCatalog.until > Date.now())) {
        return connectionCatalog.loading;
    }
    const catalog = { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, ids: [], until: 0 };
    connectionCatalog = catalog;
    catalog.loading = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        try {
            const response = await relayFetch(cfg.baseUrl.replace(/\/+$/, '') + '/models', {
                headers: { Authorization: 'Bearer ' + cfg.apiKey, Accept: 'application/json' },
                signal: controller.signal,
            }, cfg.corsProxy);
            if (!response.ok)
                return;
            const payload = await response.json();
            const data = Array.isArray(payload) ? payload : payload?.data;
            if (Array.isArray(data))
                catalog.ids = data.flatMap(model => typeof model?.id === 'string' ? [model.id] : []);
        }
        catch { /* Some endpoints only support chat completions. */ }
        finally {
            clearTimeout(timeout);
            catalog.until = Date.now() + (catalog.ids.length ? 300000 : 60000);
            catalog.loading = undefined;
        }
    })();
    return catalog.loading;
}
/* Third-party error bodies are untrusted and sometimes echo request data.
   Keep only status-safe punctuation so they can be shown in a toast safely. */
function safeProviderError(err) {
    const raw = (err && (err.message || err.type || err.code)) || 'error';
    return String(raw).replace(/[^\w .:-]/g, '').slice(0, 120);
}
/* Inspect provider errors without exposing upstream bodies or credentials. */
function nvidiaRequestError(status, body, relayStatus = '') {
    const err = body?.error || body;
    const reason = [relayStatus, body?.corsfix_error, body?.message, body?.detail, err?.code, err?.type, err?.message, typeof err === 'string' ? err : '']
        .join(' ').toLowerCase().replace(/[_-]/g, ' ');
    const relayFailed = relayStatus && relayStatus !== 'success' && relayStatus !== 'preflight';
    if (relayFailed && (/relay|corsfix|free tier|trial|subscription/.test(reason) || relayStatus === 'rate_limited') && /rate limit|too many|quota|free tier|trial|subscription/.test(reason) && !/nvidia|cloud credits/.test(reason)) {
        return new Error('Corsfix has reached its relay allowance. Check the browser relay in Settings → Connections or try again later.');
    }
    if (status === 402 || /payment required|insufficient (?:quota|credits|balance|funds)|(?:credits?|quota|balance).{0,32}(?:expired|exhausted|depleted|used up|run out)|(?:out of|no remaining|not enough).{0,16}credits/.test(reason)) {
        return new Error('NVIDIA NIM credits or account quota have run out. Check your NVIDIA account or switch chat providers in Settings → Connections.');
    }
    if (relayFailed && /no response|timeout|timed out/.test(reason)) {
        return new Error('Corsfix did not receive a response from NVIDIA NIM. Try again shortly. If it keeps happening, check your NVIDIA credits and model access.');
    }
    if (status === 401)
        return new Error('NVIDIA NIM rejected the API key. Check it in Settings → Connections.');
    if (status === 403)
        return new Error('NVIDIA NIM denied access to this model. Check model access and the API key in Settings → Connections.');
    if (status === 429 || /rate limit|too many requests/.test(reason))
        return new Error('NVIDIA NIM is receiving too many requests. Wait a moment before retrying.');
    if (relayFailed)
        return new Error('Corsfix could not complete the NVIDIA NIM request (HTTP ' + status + '). Check the browser relay in Settings → Connections.');
    return new Error('NVIDIA NIM could not complete the request' + (status ? ' (HTTP ' + status + ')' : '') + '. Try again or check Settings → Connections.');
}
/* NVIDIA's hosted gateway deliberately sends no CORS headers, so a browser
   fetch always dies before it reaches the API. The Corsfix SDK endpoint is the
   same public relay the user already uses; inlining its tiny URL rewrite keeps
   Musa a single classic bundle. The relay DOES see the key — the Connections
   note says so, and the UI exposes a Direct toggle for trusted proxies. */
function isNvidiaEndpoint(url) {
    return /^https:\/\/(?:integrate|ai)\.api\.nvidia\.com\//i.test(String(url || ''));
}
function relayedUrl(url, proxy) {
    return proxy === 'corsfix' ? CORSFIX_PROXY + encodeURIComponent(url) : url;
}
function validateConnectionUrl(value, proxy) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new Error('Enter a valid provider URL.');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash)
        throw new Error('Use a base URL without credentials, query parameters or fragments.');
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:' && proxy === 'direct'))
        throw new Error('Use HTTPS or a direct connection to localhost.');
}
async function relayFetch(url, init, proxy) {
    validateConnectionUrl(url, proxy);
    let res;
    try {
        res = await fetch(relayedUrl(url, proxy), init);
    }
    catch (e) {
        if (e && e.name === 'AbortError')
            throw e;
        const msg = String((e && e.message) || e || '').slice(0, 120);
        if (proxy !== 'corsfix' && isNvidiaEndpoint(url)) {
            throw new Error('Connection failed: NVIDIA blocks browser requests (CORS). Open Connections -> Browser relay -> Corsfix.');
        }
        if (proxy === 'corsfix' && isNvidiaEndpoint(url))
            throw nvidiaRequestError(0, null, 'no_response');
        if (proxy === 'corsfix')
            throw new Error('Connection failed: Corsfix relay - ' + msg);
        throw new Error('Connection failed: ' + msg);
    }
    /* The SDK relay reports its own failures in a header. Surface the real
       reason (free-tier limit, bad key, NIM 403) instead of a generic HTTP error. */
    if (proxy === 'corsfix' && res && res.headers && typeof res.headers.get === 'function') {
        const status = res.headers.get('x-corsfix-status');
        if (status && status !== 'success' && status !== 'preflight') {
            let body = null;
            try {
                if (typeof res.clone === 'function')
                    body = await res.clone().json();
                else if (typeof res.json === 'function')
                    body = await res.json();
            }
            catch { }
            if (isNvidiaEndpoint(url))
                throw nvidiaRequestError(res.status || 0, body, status);
            const detail = safeProviderError({ message: (body && (body.message || body.corsfix_error)) || status });
            throw new Error('CORS relay HTTP ' + (res.status || 0) + ': ' + detail);
        }
    }
    return res;
}
/* Keep background work on the utility model and respect the chat route. */
function customApiModel(requested, cfg, chatModel = false) {
    if (!chatModel && requested === UTILITY_MODEL && cfg.utilityModel)
        return cfg.utilityModel;
    /* The catalog inserts a placeholder model id; never send it literally. */
    if (!requested || requested === 'custom-model') {
        return cfg.model || (AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.custom).model || 'gpt-4o-mini';
    }
    const known = aiProviderModels(cfg.provider).some(m => m.id === requested) || connectionCatalogModels(cfg).includes(requested);
    return known ? requested : (cfg.model || requested);
}
async function generateNvidiaImage(prompt, signal) {
    const cfg = getAIConfig();
    if (!aiConfigured() || cfg.provider !== 'nvidia') {
        throw new Error('Enable an NVIDIA NIM connection to use NVIDIA image generation.');
    }
    const endpoint = 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell';
    const res = await relayFetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Authorization': 'Bearer ' + cfg.apiKey,
        },
        body: JSON.stringify({ prompt: String(prompt || '').slice(0, 8000), steps: 4, seed: 0, width: 1024, height: 1024 }),
        signal,
    }, cfg.corsProxy);
    if (!res.ok)
        throw new Error('NVIDIA image API HTTP ' + res.status);
    let result;
    try {
        result = await res.json();
    }
    catch {
        throw new Error('NVIDIA image API returned an invalid response.');
    }
    const base64 = result && result.artifacts && result.artifacts[0] && result.artifacts[0].base64;
    if (typeof base64 !== 'string' || !base64.trim()) {
        throw new Error('NVIDIA image API returned no image.');
    }
    return 'data:image/jpeg;base64,' + base64;
}
function normalizeOpenAiReply(json) {
    const choice = json && Array.isArray(json.choices) ? json.choices[0] : null;
    let content = choice
        ? (choice.message && choice.message.content !== undefined ? choice.message.content : choice.text)
        : (json && (json.content !== undefined ? json.content : json.text));
    if (Array.isArray(content)) {
        content = content.map(p => typeof p === 'string' ? p : ((p && (p.text || p.content)) || '')).join('');
    }
    const text = typeof content === 'string' ? content : (content == null ? '' : String(content));
    const message = { role: 'assistant', content: text };
    /* Duplicating every shape keeps all eight existing one-shot parsers happy. */
    return {
        text,
        content: text,
        message,
        choices: [{ message, text }],
        output: text,
        usage: json && json.usage,
    };
}
/* SSE → the `{ text }` chunks the streaming consumers already expect. */
async function* openAiStream(body, signal, nvidia = false) {
    if (!body)
        return;
    if (typeof body.getReader !== 'function') {
        let json = null;
        try {
            json = JSON.parse(await body.text());
        }
        catch { }
        if (json?.error)
            throw nvidia ? nvidiaRequestError(0, json) : new Error('Custom API: ' + safeProviderError(json.error));
        const text = normalizeOpenAiReply(json).text;
        if (text)
            yield { text };
        return;
    }
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let dataLines = [];
    /* SSE allows data across several `data:` lines — join them before parsing. */
    const flushEvent = () => {
        if (!dataLines.length)
            return null;
        const data = dataLines.join('\n');
        dataLines = [];
        if (data === '[DONE]')
            return '__done__';
        let json;
        try {
            json = JSON.parse(data);
        }
        catch {
            return null;
        }
        /* Some providers report rate limits as HTTP-200 SSE error frames. If we
           swallow these, the app never sees a 429 and never offers a fallback. */
        if (json?.error)
            throw nvidia ? nvidiaRequestError(0, json) : new Error('Custom API: ' + safeProviderError(json.error) + ' (rate_limit_error)');
        const ch = json && Array.isArray(json.choices) ? json.choices[0] : null;
        const delta = ch ? (ch.delta ? ch.delta.content : ch.text) : null;
        if (!delta)
            return null;
        return Array.isArray(delta)
            ? delta.map(p => typeof p === 'string' ? p : (p && p.text) || '').join('')
            : String(delta);
    };
    const handleLine = line => {
        const l = String(line).trim();
        if (!l)
            return flushEvent(); // blank line ends the event
        if (!l.startsWith('data:'))
            return null;
        dataLines.push(l.slice(5).trim());
        return null;
    };
    try {
        while (!(signal && signal.aborted)) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
            let nl;
            while ((nl = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, nl);
                buffer = buffer.slice(nl + 1);
                const out = handleLine(line);
                if (out === '__done__')
                    return;
                if (out)
                    yield { text: out };
            }
            if (done)
                break;
        }
        if (!signal || !signal.aborted) {
            /* Parse the final unterminated line and flush a trailing multibyte char. */
            buffer += decoder.decode();
            if (buffer.trim()) {
                const out = handleLine(buffer);
                if (out === '__done__')
                    return;
                if (out)
                    yield { text: out };
            }
            const final = flushEvent();
            if (final && final !== '__done__')
                yield { text: final };
        }
    }
    finally {
        try {
            if (reader.cancel)
                reader.cancel();
        }
        catch { }
        try {
            reader.releaseLock();
        }
        catch { }
    }
}
async function aiChat(messages, opts = {}, cfg = getAIConfig()) {
    const { chatModel, ...providerOptions } = opts;
    if (!cfg.enabled || !cfg.baseUrl || !cfg.apiKey) {
        if (typeof assertPuterModelAvailable === 'function') {
            await assertPuterModelAvailable(opts.model || selectedModel);
        }
        return puter.ai.chat(messages, providerOptions);
    }
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const endpoint = base + '/chat/completions';
    const stream = !!opts.stream;
    const nvidia = cfg.provider === 'nvidia';
    const res = await relayFetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': stream ? 'text/event-stream' : 'application/json',
            'Authorization': 'Bearer ' + cfg.apiKey,
        },
        body: JSON.stringify({
            model: customApiModel(opts.model, cfg, chatModel),
            messages: messages,
            stream: stream,
            ...(opts.response_format ? { response_format: opts.response_format } : {}),
        }),
        signal: opts.signal,
    }, cfg.corsProxy);
    if (!res.ok) {
        if (nvidia) {
            let body = null;
            try {
                body = await res.json();
            }
            catch { }
            throw nvidiaRequestError(res.status, body);
        }
        /* Never echo an untrusted error body into toasts / chat / dev log. Keep
           only the numeric status so isRateLimitError() still recognises 429s. */
        const statusText = String(res.statusText || '').replace(/[^\w ]/g, '').slice(0, 60);
        const label = cfg.provider === 'nvidia' ? 'NVIDIA NIM' : 'Custom API';
        throw new Error(label + ' HTTP ' + res.status + (statusText ? ' ' + statusText : ''));
    }
    if (stream) {
        const ct = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
        /* Many compatible endpoints ignore stream:true and return plain JSON.
           Taking the SSE path unconditionally dropped those replies entirely. */
        if (!/text\/event-stream/i.test(ct)) {
            let json = null;
            try {
                json = await res.json();
            }
            catch { }
            if (json?.error)
                throw nvidia ? nvidiaRequestError(0, json) : new Error('Custom API: ' + safeProviderError(json.error));
            const text = normalizeOpenAiReply(json).text;
            return (async function* () { if (text)
                yield { text }; })();
        }
        return openAiStream(res.body, opts.signal, nvidia);
    }
    const json = await res.json().catch(() => null);
    if (json?.error)
        throw nvidia ? nvidiaRequestError(0, json) : new Error('Custom API: ' + safeProviderError(json.error));
    return normalizeOpenAiReply(json);
}
/* Cheap connectivity check used by the Settings → Connections page. */
async function testAIConnection(cfg = getAIConfig()) {
    if (!cfg.baseUrl || !cfg.apiKey)
        throw new Error('Enter a base URL and API key first.');
    const res = await aiChat([
        { role: 'system', content: 'Reply with exactly the word: ready' },
        { role: 'user', content: 'Connection test' },
    ], { model: UTILITY_MODEL }, { ...cfg, enabled: true });
    const text = (res && (res.text || (res.message && res.message.content))) || '';
    if (!text)
        throw new Error('The endpoint returned an empty response.');
    return String(text).trim().slice(0, 120);
}
