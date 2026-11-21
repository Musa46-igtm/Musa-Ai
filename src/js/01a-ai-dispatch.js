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
   ═══════════════════════════════════════════════════════════════ */
function defaultAIConfig() {
    return { enabled: false, baseUrl: '', apiKey: '', model: '', utilityModel: '' };
}
/* Deliberately NOT getSetting/setSetting: setSetting calls cloudPush. */
function getAIConfig() {
    const fallback = defaultAIConfig();
    try {
        const raw = localStorage.getItem(userKey('aiConnection'));
        const cfg = raw ? JSON.parse(raw) : null;
        if (!cfg || typeof cfg !== 'object')
            return fallback;
        return {
            enabled: !!cfg.enabled,
            baseUrl: String(cfg.baseUrl || '').trim(),
            apiKey: String(cfg.apiKey || '').trim(),
            model: String(cfg.model || '').trim(),
            utilityModel: String(cfg.utilityModel || '').trim(),
        };
    }
    catch {
        return fallback;
    }
}
function setAIConfig(cfg) {
    const next = { ...defaultAIConfig(), ...(cfg || {}) };
    try {
        localStorage.setItem(userKey('aiConnection'), JSON.stringify(next));
    }
    catch { }
    return next;
}
function aiConfigured() {
    const cfg = getAIConfig();
    return !!(cfg.enabled && cfg.baseUrl && cfg.apiKey);
}
/* Keep the user's key out of dev logs and error strings. */
function customApiModel(requested, cfg) {
    if (requested === UTILITY_MODEL && cfg.utilityModel)
        return cfg.utilityModel;
    return cfg.model || requested || 'gpt-4o-mini';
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
async function* openAiStream(body, signal) {
    if (!body)
        return;
    if (typeof body.getReader !== 'function') {
        const json = JSON.parse(await body.text());
        const text = normalizeOpenAiReply(json).text;
        if (text)
            yield { text };
        return;
    }
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
        while (!(signal && signal.aborted)) {
            const { value, done } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            let nl;
            while ((nl = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, nl).trim();
                buffer = buffer.slice(nl + 1);
                if (!line.startsWith('data:'))
                    continue;
                const data = line.slice(5).trim();
                if (data === '[DONE]')
                    return;
                if (!data)
                    continue;
                let json;
                try {
                    json = JSON.parse(data);
                }
                catch {
                    continue;
                }
                const delta = json && json.choices && json.choices[0]
                    ? (json.choices[0].delta ? json.choices[0].delta.content : json.choices[0].text)
                    : null;
                if (!delta)
                    continue;
                yield { text: Array.isArray(delta) ? delta.map(p => typeof p === 'string' ? p : (p && p.text) || '').join('') : String(delta) };
            }
        }
    }
    finally {
        try {
            reader.releaseLock();
        }
        catch { }
    }
}
async function aiChat(messages, opts = {}) {
    const cfg = getAIConfig();
    if (!cfg.enabled || !cfg.baseUrl || !cfg.apiKey) {
        return puter.ai.chat(messages, opts);
    }
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const stream = !!opts.stream;
    let res;
    try {
        res = await fetch(base + '/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + cfg.apiKey,
            },
            body: JSON.stringify({
                model: customApiModel(opts.model, cfg),
                messages: messages,
                stream: stream,
            }),
            signal: opts.signal,
        });
    }
    catch (e) {
        if (e && e.name === 'AbortError')
            throw e;
        throw new Error('Connection failed: ' + ((e && e.message) || e));
    }
    if (!res.ok) {
        let detail = '';
        try {
            detail = (await res.text()).slice(0, 300);
        }
        catch { }
        /* Include the status so isRateLimitError() still recognises 429s. */
        throw new Error('Custom API HTTP ' + res.status + (detail ? ': ' + detail : ''));
    }
    if (stream)
        return openAiStream(res.body, opts.signal);
    return normalizeOpenAiReply(await res.json());
}
/* Cheap connectivity check used by the Settings → Connections page. */
async function testAIConnection() {
    const cfg = getAIConfig();
    if (!cfg.enabled || !cfg.baseUrl || !cfg.apiKey)
        throw new Error('Enable the connection and fill in every field first.');
    const res = await aiChat([
        { role: 'system', content: 'Reply with exactly the word: ready' },
        { role: 'user', content: 'Connection test' },
    ], { model: UTILITY_MODEL });
    const text = (res && (res.text || (res.message && res.message.content))) || '';
    if (!text)
        throw new Error('The endpoint returned an empty response.');
    return String(text).trim().slice(0, 120);
}
