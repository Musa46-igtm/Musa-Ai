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
/* Third-party error bodies are untrusted and sometimes echo request data.
   Keep only status-safe punctuation so they can be shown in a toast safely. */
function safeProviderError(err) {
    const raw = (err && (err.message || err.type || err.code)) || 'error';
    return String(raw).replace(/[^\w .:-]/g, '').slice(0, 120);
}
/* Keep the user's key out of dev logs and error strings. */
function customApiModel(requested, cfg) {
    if (requested === UTILITY_MODEL && cfg.utilityModel)
        return cfg.utilityModel;
    /* The catalog inserts a placeholder model id; never send it literally. */
    if (requested === 'custom-model')
        requested = '';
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
        let json = null;
        try {
            json = JSON.parse(await body.text());
        }
        catch { }
        if (json && json.error)
            throw new Error('Custom API: ' + safeProviderError(json.error));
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
        if (json && json.error)
            throw new Error('Custom API: ' + safeProviderError(json.error) + ' (rate_limit_error)');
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
                'Accept': stream ? 'text/event-stream' : 'application/json',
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
        /* Never echo an untrusted error body into toasts / chat / dev log. Keep
           only the numeric status so isRateLimitError() still recognises 429s. */
        const statusText = String(res.statusText || '').replace(/[^\w ]/g, '').slice(0, 60);
        throw new Error('Custom API HTTP ' + res.status + (statusText ? ' ' + statusText : ''));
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
            if (json && json.error)
                throw new Error('Custom API: ' + safeProviderError(json.error));
            const text = normalizeOpenAiReply(json).text;
            return (async function* () { if (text)
                yield { text }; })();
        }
        return openAiStream(res.body, opts.signal);
    }
    const json = await res.json().catch(() => null);
    if (json && json.error)
        throw new Error('Custom API: ' + safeProviderError(json.error));
    return normalizeOpenAiReply(json);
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
