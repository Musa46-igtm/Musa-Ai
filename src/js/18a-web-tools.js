/* ═══════════════════════════════════════════════════════════════
   WEB TOOLS — real search and page reading, with no API keys

   Search tries Puter's built-in `web_search` first, then DuckDuckGo HTML
   results through the r.jina.ai reader (which covers live/current queries the
   Instant Answer API cannot answer), then DuckDuckGo Instant Answer and
   Wikipedia opensearch. Page reading tries `puter.net.fetch` (CORS-free),
   then r.jina.ai, then a plain fetch.
   Only public http(s) URLs are accepted, and everything is clamped before it
   reaches the model so a hostile page cannot flood the conversation.
   ═══════════════════════════════════════════════════════════════ */
const WEB_SEARCH_MAX_RESULTS = 6;
const WEB_TEXT_MAX_CHARS = 9000;
const WEB_FETCH_TIMEOUT_MS = 12000;
/* ── URL safety ────────────────────────────────────────────────── */
function safeWebUrl(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s)
        return null;
    /* Bare domains are fine — assume https. Reject other schemes outright. */
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s))
        s = 'https://' + s;
    let u;
    try {
        u = new URL(s);
    }
    catch {
        return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:')
        return null;
    if (u.username || u.password)
        return null;
    const host = (u.hostname || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
    if (!host)
        return null;
    if (host === 'localhost' || host.endsWith('.localhost'))
        return null;
    if (/\.(local|internal|test|invalid|example)$/.test(host))
        return null;
    /* Bare numbers can resolve to loopback (e.g. 2130706433 === 127.0.0.1). */
    if (/^\d+$/.test(host))
        return null;
    if (host.includes(':')) {
        if (host === '::' || host === '::1' || /^::ffff:/.test(host) || /^f[cd]/.test(host) || /^fe80:/.test(host))
            return null;
    }
    else {
        const parts = host.split('.').map(Number);
        if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
            const [a, b] = parts;
            if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
                (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))
                return null;
        }
    }
    u.hash = '';
    return u.toString();
}
/* ── HTML → readable text ─────────────────────────────────────── */
function htmlToWebText(raw) {
    let s = String(raw || '');
    if (!s)
        return '';
    /* DOMParser gives real innerText in the browser; the regex fallbacks keep
       the helper testable in a plain VM and cover parser-less environments. */
    if (typeof DOMParser !== 'undefined') {
        try {
            const doc = new DOMParser().parseFromString(s, 'text/html');
            doc.querySelectorAll('script,style,noscript,svg,iframe,nav,header,footer,form').forEach(n => n.remove());
            s = (doc.body && (doc.body.innerText || doc.body.textContent)) || '';
        }
        catch { /* fall through to the regex cleanup below */ }
    }
    if (/<[a-z][\s\S]*>/i.test(s)) {
        s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
            .replace(/<[^>]+>/g, ' ');
    }
    s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const n = parseInt(hex, 16);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    })
        .replace(/&#(\d+);/g, (_, dec) => {
        const n = parseInt(dec, 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    })
        .replace(/&[a-z0-9]+;/gi, ' ');
    s = s.replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n').trim();
    return s.slice(0, WEB_TEXT_MAX_CHARS);
}
/* ── Fetch plumbing ───────────────────────────────────────────── */
async function webFetchResponse(url, signal, viaPuter = false) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    let timer = null;
    let onAbort = null;
    if (ctrl) {
        onAbort = () => { try {
            ctrl.abort();
        }
        catch { } };
        timer = setTimeout(onAbort, WEB_FETCH_TIMEOUT_MS);
        if (signal) {
            if (signal.aborted)
                onAbort();
            else
                signal.addEventListener('abort', onAbort, { once: true });
        }
    }
    try {
        const init = {
            redirect: 'follow',
            headers: { Accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.8' },
        };
        if (ctrl)
            init.signal = ctrl.signal;
        const usePuter = viaPuter && typeof puter !== 'undefined' && puter.net && typeof puter.net.fetch === 'function';
        return await (usePuter ? puter.net.fetch(url, init) : fetch(url, init));
    }
    finally {
        if (timer)
            clearTimeout(timer);
        if (ctrl && signal && onAbort) {
            try {
                signal.removeEventListener('abort', onAbort);
            }
            catch { }
        }
    }
}
async function webResponseText(res) {
    if (!res)
        return '';
    if (typeof res.text === 'function')
        return String((await res.text()) || '');
    return typeof res.body === 'string' ? res.body : '';
}
/* Some free endpoints do not send CORS headers. Prefer Puter's proxy when it
   is available, then fall back to a plain browser fetch. */
async function webFetchAny(url, signal) {
    if (typeof puter !== 'undefined' && puter.net && typeof puter.net.fetch === 'function') {
        try {
            const res = await webFetchResponse(url, signal, true);
            if (res && res.ok !== false)
                return res;
        }
        catch { /* try the direct route below */ }
    }
    return webFetchResponse(url, signal);
}
/* ── Search result parsing ────────────────────────────────────── */
function pushWebResult(list, seen, url, title, snippet) {
    const safe = safeWebUrl(url);
    if (!safe || seen.has(safe))
        return;
    seen.add(safe);
    list.push({
        title: String(title || 'Web result').replace(/\s+/g, ' ').trim().slice(0, 160),
        url: safe,
        snippet: String(snippet || '').replace(/\s+/g, ' ').trim().slice(0, 320),
    });
}
/* DuckDuckGo wraps result links in /l/?uddg=<target>. Cite the real page. */
function decodeDdgUrl(raw) {
    let s = String(raw || '').trim();
    if (!s)
        return '';
    if (s.startsWith('//'))
        s = 'https:' + s;
    try {
        const u = new URL(s);
        if (/^duckduckgo\.com$|^www\.duckduckgo\.com$/.test(u.hostname.toLowerCase())) {
            const target = u.searchParams.get('uddg');
            if (target) {
                const decoded = target.startsWith('//') ? 'https:' + target : target;
                if (safeWebUrl(decoded))
                    return decoded;
            }
        }
    }
    catch { /* not a redirect — fall through to the original link */ }
    return s;
}
/* Jina returns markdown, so snippets keep their bold markers and links. */
function stripJinaMarkdown(raw) {
    let s = String(raw || '');
    s = s.replace(/\*\*(?=\*\*)/g, ' ') /* **word****word** → two words */
        .replace(/\*\*|__|`/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/!\[[^\]]*\]/g, '')
        .replace(/\[truncated\]/gi, '');
    return s.replace(/\s+/g, ' ').trim();
}
/* Parse the `## [title](url)` + `[snippet](url)` shape of Jina's rendering
   of the DuckDuckGo HTML results page. */
function parseJinaDdg(raw) {
    const results = [];
    const seen = new Set();
    let current = null;
    const flush = () => {
        if (current)
            pushWebResult(results, seen, current.url, current.title, current.snippet);
        current = null;
    };
    for (const line of String(raw || '').split('\n')) {
        const heading = line.match(/^##\s+\[([^\]]+)\]\(([^)\s]+)\)\s*$/);
        if (heading) {
            flush();
            current = { title: stripJinaMarkdown(heading[1]), url: decodeDdgUrl(heading[2]), snippet: '' };
            continue;
        }
        if (!current)
            continue;
        /* The favicon line also carries a bare-domain link — it is not a snippet. */
        if (/!\[|external-content\.duckduckgo\.com/i.test(line))
            continue;
        const snippet = line.match(/^\[([^\]]+)\]\(([^)\s]+)\)\s*$/);
        if (snippet && current.snippet.length < 600) {
            const text = stripJinaMarkdown(snippet[1]);
            if (text)
                current.snippet += (current.snippet ? ' ' : '') + text;
        }
    }
    flush();
    return results.slice(0, WEB_SEARCH_MAX_RESULTS);
}
/* Puter replies arrive as a string, a normalized ChatResponse, or an
   OpenAI-style choice list depending on model and SDK version. */
function webReplyText(reply) {
    const parts = [];
    if (typeof reply === 'string')
        parts.push(reply);
    const obj = reply && typeof reply === 'object' ? reply : {};
    if (obj.text)
        parts.push(String(obj.text));
    if (obj.message && obj.message.content)
        parts.push(typeof obj.message.content === 'string' ? obj.message.content : JSON.stringify(obj.message.content));
    if (Array.isArray(obj.choices))
        for (const c of obj.choices) {
            if (c && c.message && c.message.content)
                parts.push(typeof c.message.content === 'string' ? c.message.content : JSON.stringify(c.message.content));
        }
    return parts.join('\n');
}
function parsePuterSearch(reply) {
    const results = [];
    const seen = new Set();
    const obj = reply && typeof reply === 'object' ? reply : {};
    /* Puter has shipped the list under a few different keys across versions. */
    for (const key of ['search_results', 'searchResults', 'results', 'sources', 'citations']) {
        if (!Array.isArray(obj[key]))
            continue;
        for (const item of obj[key]) {
            if (!item || typeof item !== 'object')
                continue;
            pushWebResult(results, seen, item.url || item.link || item.href || item.FirstURL || item.source, item.title || item.name || item.text, item.snippet || item.description || item.content || item.text);
        }
    }
    /* Built-in web_search usually answers in prose. Harvest both markdown links
       and bare URLs so its citations become usable sources for the next turn. */
    const allText = webReplyText(reply);
    const re = /\[([^\]\n]{2,140})\]\((https?:\/\/[^\s)]+)\)/g;
    let m;
    while ((m = re.exec(allText)) && results.length < WEB_SEARCH_MAX_RESULTS)
        pushWebResult(results, seen, m[2], m[1], '');
    const bareRe = /https?:\/\/[^\s<>"')\]}]+/g;
    while ((m = bareRe.exec(allText)) && results.length < WEB_SEARCH_MAX_RESULTS) {
        pushWebResult(results, seen, m[0], '', '');
    }
    return results.slice(0, WEB_SEARCH_MAX_RESULTS);
}
function parseDdgSearch(json) {
    const results = [];
    const seen = new Set();
    if (!json || typeof json !== 'object')
        return results;
    if (json.AbstractURL)
        pushWebResult(results, seen, json.AbstractURL, json.Heading || json.AbstractText || 'Answer', json.AbstractText || '');
    const walk = (topics) => {
        if (!Array.isArray(topics))
            return;
        for (const t of topics) {
            if (!t)
                continue;
            if (t.FirstURL)
                pushWebResult(results, seen, t.FirstURL, t.Text || 'Web result', t.Text || '');
            if (Array.isArray(t.Topics))
                walk(t.Topics);
        }
    };
    walk(json.RelatedTopics);
    return results.slice(0, WEB_SEARCH_MAX_RESULTS);
}
function parseWikipediaSearch(json) {
    const results = [];
    const seen = new Set();
    if (!Array.isArray(json) || json.length < 4)
        return results;
    const titles = json[1] || [], descriptions = json[2] || [], urls = json[3] || [];
    const n = Math.min(titles.length, urls.length, WEB_SEARCH_MAX_RESULTS);
    for (let i = 0; i < n; i++)
        pushWebResult(results, seen, urls[i], titles[i], descriptions[i] || '');
    return results;
}
/* ── Search ───────────────────────────────────────────────────── */
async function webSearch(rawQuery, signal) {
    const query = String(rawQuery || '').trim().slice(0, 200);
    if (!query)
        return { ok: false, error: 'Give me something to search for.' };
    const errors = [];
    if (typeof puter !== 'undefined' && puter.ai && typeof puter.ai.chat === 'function') {
        try {
            const reply = await puter.ai.chat('Search the web and answer this query. Finish with the source titles and full URLs you used.\n\nQuery: ' + query, { tools: [{ type: 'web_search' }], model: 'openai/gpt-6-luna', signal });
            const results = parsePuterSearch(reply);
            const answer = results.length ? '' : webReplyText(reply).replace(/\s+/g, ' ').trim().slice(0, 2000);
            if (results.length || answer)
                return { ok: true, results, source: 'Puter web search', answer };
        }
        catch (e) {
            errors.push('Puter: ' + ((e && e.message) || e));
        }
    }
    /* Full DDG search results via Jina's reader. The Instant Answer API below is
       fast but empty for live events (e.g. a score from today); these results
       carry real titles, snippets and source URLs. */
    try {
        const u = 'https://r.jina.ai/https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query);
        const res = await webFetchAny(u, signal);
        if (!res || res.ok === false)
            throw new Error('HTTP ' + (res && res.status));
        const raw = await webResponseText(res);
        if (/AssertionFailureError|Failed to goto|"status":\s*42\d/i.test(raw.slice(0, 500))) {
            throw new Error('reader could not load the results page');
        }
        const results = parseJinaDdg(raw);
        if (results.length)
            return { ok: true, results, source: 'DuckDuckGo web results' };
    }
    catch (e) {
        errors.push('DuckDuckGo HTML: ' + ((e && e.message) || e));
    }
    try {
        const u = 'https://api.duckduckgo.com/?q=' + encodeURIComponent(query) + '&format=json&no_html=1&skip_disambig=1';
        const res = await webFetchAny(u, signal);
        if (!res || res.ok === false)
            throw new Error('HTTP ' + (res && res.status));
        const results = parseDdgSearch(JSON.parse(await webResponseText(res)));
        if (results.length)
            return { ok: true, results, source: 'DuckDuckGo' };
    }
    catch (e) {
        errors.push('DuckDuckGo: ' + ((e && e.message) || e));
    }
    try {
        const u = 'https://en.wikipedia.org/w/api.php?action=opensearch&search=' + encodeURIComponent(query)
            + '&limit=' + WEB_SEARCH_MAX_RESULTS + '&namespace=0&format=json&origin=*';
        const res = await webFetchAny(u, signal);
        if (!res || res.ok === false)
            throw new Error('HTTP ' + (res && res.status));
        const results = parseWikipediaSearch(JSON.parse(await webResponseText(res)));
        if (results.length)
            return { ok: true, results, source: 'Wikipedia' };
    }
    catch (e) {
        errors.push('Wikipedia: ' + ((e && e.message) || e));
    }
    const detail = errors.map(e => String(e).replace(/\s+/g, ' ').slice(0, 80)).join(' | ').slice(0, 220);
    devLog('Web search failed: ' + detail, 'err');
    return {
        ok: false,
        error: 'Web search could not reach any source right now' + (detail ? ' (' + detail + ')' : '') + '.',
    };
}
/* ── Page reading ─────────────────────────────────────────────── */
async function visitWebpage(rawUrl, signal) {
    const url = safeWebUrl(rawUrl);
    if (!url)
        return { ok: false, error: 'That is not a safe public web address. Use a full http:// or https:// URL.' };
    const attempts = [];
    if (typeof puter !== 'undefined' && puter.net && typeof puter.net.fetch === 'function') {
        attempts.push({ name: 'Puter', run: () => webFetchResponse(url, signal, true) });
    }
    attempts.push({ name: 'Jina reader', run: () => webFetchResponse('https://r.jina.ai/' + url, signal) });
    attempts.push({ name: 'direct fetch', run: () => webFetchResponse(url, signal) });
    let lastError = 'no source responded';
    for (const attempt of attempts) {
        try {
            const res = await attempt.run();
            if (!res || res.ok === false) {
                lastError = 'HTTP ' + (res && res.status);
                continue;
            }
            const raw = await webResponseText(res);
            if (!raw || !raw.trim()) {
                lastError = 'empty response';
                continue;
            }
            const looksHtml = /<(!doctype|html|body|div|p|article|main|head|title)[\s>]/i.test(raw);
            const text = looksHtml ? htmlToWebText(raw) : String(raw).replace(/\s+/g, ' ').slice(0, WEB_TEXT_MAX_CHARS);
            if (!text.trim()) {
                lastError = 'no readable text';
                continue;
            }
            const tm = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const title = tm ? htmlToWebText(tm[1]).slice(0, 140) : (text.split('\n')[0] || '').slice(0, 140);
            return { ok: true, page: { url, title: title || url, text }, source: attempt.name };
        }
        catch (e) {
            lastError = (e && e.message) || String(e);
        }
    }
    devLog('Page open failed: ' + lastError, 'err');
    return { ok: false, error: 'I could not open that page (' + String(lastError).slice(0, 120) + ').' };
}
/* ── Prompt-friendly formatting ──────────────────────────────── */
function formatWebResults(results) {
    return (results || []).map((r, i) => (i + 1) + '. ' + (r.title || 'Web result') + '\n   ' + (r.url || '') + (r.snippet ? '\n   ' + r.snippet : '')).join('\n');
}
function formatWebPage(page) {
    const p = page || {};
    return 'Source: ' + (p.url || '') + '\nTitle: ' + (p.title || '') + '\n\n' + (p.text || '');
}
