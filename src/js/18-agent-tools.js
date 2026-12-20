"use strict";
/* ═══════════════════════════════════════════════════════════════
   AGENT TOOLS — bounded, approval-gated actions for Agent Mode

   The model asks for a tool with a JSON block; the documented `musa-tool`
   fence is preferred, but plain `json` fences, OpenAI-style `tool_calls` and
   bare JSON lines are accepted too. Only tools on the active allow-list can
   run; unknown names are refused. Read-only tools — including web search and
   page reading — run silently, while tools that change local state ask for
   confirmation when the "Ask before actions" setting is on. Tool traffic stays
   in the local `messages` array; chat history never sees it.
   ═══════════════════════════════════════════════════════════════ */
const AGENT_MAX_STEPS = 4;
const AGENT_TOOL_LIST = [
    { name: 'calculator', label: 'Calculator', description: 'Evaluate an arithmetic expression using + - * / % ^ and parentheses.', args: '{"expr":"(12 + 8) * 3"}' },
    { name: 'search_memory', label: 'Search memory', description: 'Search saved notes and learned facts for a phrase.', args: '{"query":"favourite colour"}' },
    { name: 'remember', label: 'Save a note', description: 'Add a durable note to memory.', args: '{"fact":"The user prefers concise answers"}' },
    { name: 'write_document', label: 'Create a document', description: 'Attach a real PDF/DOCX/ODT download card to the final reply.', args: '{"title":"Trip plan","type":"pdf","content":"# Trip plan\\n\\n..."}' },
    { name: 'chat_context', label: 'Chat context', description: 'Read-only summary of the current chat, mode and date.', args: '{}' },
    { name: 'list_chats', label: 'List chats', description: 'Read-only list of the most recent conversation titles.', args: '{}' },
];
/* Web tools are a separate switch so the assistant can look up unfamiliar or
   current topics WITHOUT turning on full agent mode. Agent mode simply adds
   the local state/document tools on top. */
const WEB_TOOL_LIST = [
    { name: 'web_search', label: 'Web search', description: 'Search the live web for current, recent or unfamiliar topics. Use this instead of guessing when a fact may have changed or you are unsure.', args: '{"query":"latest web framework release notes"}' },
    { name: 'visit_website', label: 'Open website', description: 'Open a specific public http(s) page and read its text so you can summarise or quote it. Cite the URL in your answer.', args: '{"url":"https://example.com/article"}' },
];
function webAccessEnabled() { return getSetting('webaccess', true) !== false; }
function activeToolList() {
    const base = getSetting('agentmode', false) ? AGENT_TOOL_LIST.filter(tool => {
        if (tool.name === 'search_memory')
            return chatUsesPersonalization();
        if (tool.name === 'remember' || tool.name === 'list_chats')
            return !tempChat;
        return true;
    }) : [];
    return webAccessEnabled() ? base.concat(WEB_TOOL_LIST) : base;
}
/* Tiny arithmetic evaluator — no eval, no identifiers, no function calls. */
function agentCalc(input) {
    const s = String(input == null ? '' : input).replace(/\s+/g, '');
    if (!s || !/^[0-9+\-*/().%^]+$/.test(s))
        throw new Error('Only numbers and + - * / % ^ ( ) are allowed');
    let i = 0;
    const peek = () => s[i];
    const atom = () => {
        if (peek() === '(') {
            i++;
            const v = expr();
            if (peek() !== ')')
                throw new Error('Missing closing parenthesis');
            i++;
            return v;
        }
        if (peek() === '-') {
            i++;
            return -atom();
        }
        if (peek() === '+') {
            i++;
            return atom();
        }
        const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
        if (!m)
            throw new Error('Invalid expression');
        i += m[0].length;
        return parseFloat(m[0]);
    };
    const power = () => {
        const v = atom();
        if (peek() === '^') {
            i++;
            return Math.pow(v, power());
        }
        return v;
    };
    const term = () => {
        let v = power();
        while (peek() === '*' || peek() === '/' || peek() === '%') {
            const op = s[i++], r = power();
            if ((op === '/' || op === '%') && r === 0)
                throw new Error('Division by zero');
            v = op === '*' ? v * r : op === '/' ? v / r : v % r;
        }
        return v;
    };
    const expr = () => {
        let v = term();
        while (peek() === '+' || peek() === '-') {
            const op = s[i++], r = term();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    };
    const value = expr();
    if (i !== s.length)
        throw new Error('Unexpected character in expression');
    if (!isFinite(value))
        throw new Error('Result is not a finite number');
    return Math.round(value * 1e10) / 1e10;
}
/* Models wrap tool JSON in all sorts of shells: the documented fence, a plain
   ```json fence, an OpenAI-style tool_calls array, or sometimes a bare JSON
   line. Accept any of them, but only strip blocks that really parsed as a tool
   call so ordinary JSON examples in an answer survive untouched. */
function tryToolJson(raw) {
    let obj;
    try {
        obj = JSON.parse(String(raw == null ? '' : raw).trim());
    }
    catch {
        return [];
    }
    const out = [];
    const add = (item) => {
        if (!item || typeof item !== 'object')
            return;
        const src = (!item.name && !item.tool && !item.tool_name && item.function) ? item.function : item;
        const name = src.name || src.tool || src.tool_name;
        if (!name)
            return;
        let args = src.args != null ? src.args
            : src.arguments != null ? src.arguments
                : src.parameters != null ? src.parameters
                    : src.input != null ? src.input
                        : {};
        if (typeof args === 'string') {
            try {
                args = JSON.parse(args);
            }
            catch {
                args = {};
            }
        }
        if (!args || typeof args !== 'object' || Array.isArray(args))
            args = {};
        out.push({ name: String(name).trim().toLowerCase(), args });
    };
    if (Array.isArray(obj))
        obj.forEach(add);
    else if (obj && typeof obj === 'object') {
        if (Array.isArray(obj.tool_calls))
            obj.tool_calls.forEach(add);
        else
            add(obj);
    }
    return out;
}
function findToolBlocks(text) {
    const s = String(text || '');
    const blocks = [];
    const record = (start, end, raw) => {
        const calls = tryToolJson(raw);
        if (calls.length)
            blocks.push({ start, end, calls });
    };
    const fenceRe = /```[a-z0-9_-]*\s*([\s\S]*?)```/gi;
    let m;
    while ((m = fenceRe.exec(s)))
        record(m.index, m.index + m[0].length, m[1]);
    /* Even a malformed tool block must never leak into the visible reply, but an
       ordinary ```json code example that is not a call is left alone. */
    const strictRe = /```(?:musa-tool|tool)\s*[\s\S]*?```/gi;
    while ((m = strictRe.exec(s))) {
        if (!blocks.some(b => m.index >= b.start && m.index < b.end)) {
            blocks.push({ start: m.index, end: m.index + m[0].length, calls: [] });
        }
    }
    const bareRe = /^[ \t]*([\[{][^\n]*[\]}])[ \t]*$/gm;
    while ((m = bareRe.exec(s))) {
        if (blocks.some(b => m.index >= b.start && m.index < b.end))
            continue;
        record(m.index, m.index + m[0].length, m[1]);
    }
    return blocks.sort((a, b) => a.start - b.start);
}
function parseToolCalls(text) {
    return [].concat(...findToolBlocks(text).map(b => b.calls));
}
function stripToolBlocks(text) {
    const s = String(text || '');
    const blocks = findToolBlocks(s);
    if (!blocks.length)
        return s.trim();
    let out = '';
    let pos = 0;
    for (const b of blocks) {
        out += s.slice(pos, b.start);
        pos = b.end;
    }
    out += s.slice(pos);
    return out.replace(/\n{3,}/g, '\n\n').trim();
}
function agentToolLabel(name, args) {
    /* Labels are a display concern: look across the full catalogue so trails
       still read nicely even when a switch has since disabled that tool. */
    const spec = AGENT_TOOL_LIST.concat(WEB_TOOL_LIST).find(t => t.name === name);
    const label = spec ? spec.label : name;
    const detail = name === 'calculator' ? String(args.expr || '')
        : name === 'search_memory' ? String(args.query || '')
            : name === 'remember' ? String(args.fact || '').slice(0, 90)
                : name === 'write_document' ? String(args.title || 'document')
                    : name === 'web_search' ? String(args.query || '').slice(0, 90)
                        : name === 'visit_website' ? String(args.url || '').slice(0, 90)
                            : '';
    return label + (detail ? ' — ' + detail : '');
}
/* Resolve from the buttons AND from Escape / overlay dismissal so a modal can
   never leave a tool call hanging. */
function confirmAgentTool(name, args, signal) {
    return new Promise((resolve) => {
        let settled = false, closeAfter = true;
        const finish = (allowed) => {
            if (settled)
                return;
            settled = true;
            const ov = $('modalOverlay');
            if (ov && ov._onClose)
                ov._onClose = null;
            /* Escape/overlay already called closeModal; calling it again from the
               onClose callback used to schedule a second, untracked hide timer. */
            if (closeAfter)
                closeModal();
            resolve(!!allowed);
        };
        const safeArgs = esc(agentToolLabel(name, args || {}));
        openModal('Agent wants to act', '<div class="agent-approve"><div class="agent-approve-icon">✦</div>' +
            '<div class="agent-approve-title">' + safeArgs + '</div>' +
            '<div class="agent-approve-note">Musa AI is asking permission to run this tool. ' +
            'Deny it and the agent will carry on without this step.</div>' +
            '<div class="agent-approve-actions">' +
            '<button class="field-save agent-deny">Don’t allow</button>' +
            '<button class="field-save agent-allow">Allow once</button>' +
            '</div></div>', () => { closeAfter = false; finish(false); });
        const body = $('modalBody');
        if (!body) {
            finish(false);
            return;
        }
        const allow = body.querySelector('.agent-allow');
        const deny = body.querySelector('.agent-deny');
        if (allow)
            allow.onclick = () => finish(true);
        if (deny)
            deny.onclick = () => finish(false);
        /* STOP / watchdog must release a pending approval instead of leaving the
           app stuck in "Generating…" until the user touches the modal. */
        if (signal) {
            if (signal.aborted)
                finish(false);
            else
                signal.addEventListener('abort', () => finish(false), { once: true });
        }
    });
}
async function executeAgentTool(call, ctx) {
    const name = call.name;
    if (name === 'write_document' && ctx?.allowDocument === false)
        return { ok: false, error: 'Answer in chat. No document was requested.' };
    const spec = activeToolList().find(t => t.name === name);
    if (!spec)
        return { ok: false, error: 'Unknown tool: ' + name };
    if (ctx && ctx.signal && ctx.signal.aborted)
        return { ok: false, error: 'Stopped.' };
    /* Web reads pass a public URL/query to a public source but change no local
       state, so they run like the other read-only tools. State-changing tools
       still go through the approval gate. */
    const readOnly = (name === 'calculator' || name === 'search_memory' || name === 'chat_context'
        || name === 'list_chats' || name === 'web_search' || name === 'visit_website');
    if (!readOnly && getSetting('agentapproval', true)) {
        const allowed = await confirmAgentTool(name, call.args, ctx && ctx.signal);
        if (ctx && ctx.signal && ctx.signal.aborted)
            return { ok: false, error: 'Stopped.' };
        if (!allowed)
            return { ok: false, error: 'The user declined this action. Continue without it.' };
    }
    ctx?.report?.(agentToolLabel(name, call.args) + '…', 'running');
    try {
        if (name === 'calculator')
            return { ok: true, result: agentCalc(call.args.expr) };
        if (name === 'search_memory') {
            const q = String(call.args.query || '').toLowerCase().trim();
            if (!q)
                return { ok: false, error: 'A search query is required.' };
            const manual = String(getMemory() || '').split('\n')
                .map(l => l.replace(/^[\s•*-]+/, '').trim())
                .filter(l => l.toLowerCase().includes(q))
                .slice(0, 5);
            const learned = (getAutoMem().items || [])
                .map(m => String(m.text || ''))
                .filter(t => t.toLowerCase().includes(q))
                .slice(0, 5);
            const matches = [...new Set([...manual, ...learned])].slice(0, 8);
            return { ok: true, matches, note: matches.length ? 'Matches found' : 'Nothing saved matches that phrase.' };
        }
        if (name === 'remember') {
            const fact = String(call.args.fact || '').trim().slice(0, 300);
            if (fact.length < 4)
                return { ok: false, error: 'The note is too short.' };
            saveToMemory(fact);
            return { ok: true, note: 'Saved to memory.' };
        }
        if (name === 'write_document') {
            const content = cleanDocText(call.args.content);
            if (content.length < 20)
                return { ok: false, error: 'The document body is empty or too short.' };
            const d = {
                type: /odt|odf|open.?office/i.test(String(call.args.type || '')) ? 'odt'
                    : /pdf/i.test(String(call.args.type || '')) ? 'pdf' : 'word',
                title: cleanDocTitle(call.args.title) || 'Document',
                content,
            };
            if (!ctx.pendingDocs)
                ctx.pendingDocs = [];
            if (ctx.pendingDocs.length < 3)
                ctx.pendingDocs.push(d);
            return { ok: true, note: 'Document prepared. It will be attached to the final reply.' };
        }
        if (name === 'chat_context') {
            return {
                ok: true,
                date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
                model: modelLabel(selectedModel),
                mode: currentMode,
                tone: chatUsesPersonalization() ? currentTone : 'default',
                messages: chatMsgs.length,
                title: (chatId && (store().chats.find(c => c.id === chatId) || {}).title) || 'Untitled chat',
            };
        }
        if (name === 'list_chats') {
            const chats = (store().chats || []).slice(-8).map(c => ({
                title: c.title || 'Untitled chat',
                updatedAt: c.updatedAt || null,
            }));
            return { ok: true, chats };
        }
        if (name === 'web_search') {
            const query = String(call.args.query || '').trim().slice(0, 200);
            if (!query)
                return { ok: false, error: 'A search query is required.' };
            const r = await webSearch(query, ctx?.signal, ctx?.report);
            if (!r.ok)
                return { ok: false, error: r.error };
            ctx?.collectSources?.(r);
            const note = formatWebResults(r.results);
            return { ok: true, results: r.results, source: r.source, note };
        }
        if (name === 'visit_website') {
            const url = String(call.args.url || '').trim().slice(0, 2000);
            if (!url)
                return { ok: false, error: 'A URL is required.' };
            const r = await visitWebpage(url, ctx && ctx.signal);
            if (!r.ok)
                return { ok: false, error: r.error };
            ctx?.collectSources?.(r);
            return { ok: true, page: r.page, source: r.source, note: formatWebPage(r.page) };
        }
        return { ok: false, error: 'Tool not implemented.' };
    }
    catch (e) {
        return { ok: false, error: ((e && e.message) || String(e)).slice(0, 300) };
    }
}
/* The bounded loop. `callModel` is supplied by callAI so the SAME abort
   signal, busy state and streaming UI stay in charge of every turn. */
async function runAgentLoop(ctx) {
    const { messages, firstText, callModel, signal, report } = ctx;
    let text = String(firstText || '');
    const trail = [];
    const pendingDocs = [];
    ctx.pendingDocs = pendingDocs;
    for (let step = 0; step < AGENT_MAX_STEPS; step++) {
        if (signal && signal.aborted)
            break;
        const calls = parseToolCalls(text);
        if (!calls.length)
            break;
        /* The command layer may already have attached /search results. A second
           web_search in the FIRST turn would waste a round trip and can fail,
           which looks like the assistant gave up. Skip that one redundant call;
           later turns can still search for a genuinely new sub-question. */
        const preflighted = step === 0 && hasWebResults(messages);
        /* Keep the tool exchange out of chatMsgs — branching and pin indices rely
           on the final answer being the single message renderFinal pushes. */
        messages.push({ role: 'assistant', content: text });
        const results = [];
        let skippedPreflightSearch = false;
        for (const call of calls) {
            if (signal && signal.aborted)
                break;
            if (preflighted && !skippedPreflightSearch && call.name === 'web_search') {
                skippedPreflightSearch = true;
                results.push({ tool: call.name, ok: true, skipped: true,
                    note: 'A web search was already attached to this turn. Use those results instead of a second lookup.' });
                continue;
            }
            devLog('Agent tool: ' + call.name, 'ok');
            const label = agentToolLabel(call.name, call.args);
            report?.('Queued · ' + label, 'queued');
            let result;
            try {
                result = await executeAgentTool(call, ctx);
            }
            catch (error) {
                result = { ok: false, error: signal?.aborted ? 'Stopped' : String(error?.message || 'Tool failed') };
            }
            const reason = result.ok ? '' : ' — ' + String(result.error || 'failed').replace(/\s+/g, ' ').slice(0, 120);
            const outcome = label + (reason || (result.source ? ' — ' + result.source : ' — done'));
            trail.push(outcome);
            report?.(outcome, result.ok ? 'done' : 'failed');
            results.push({ tool: call.name, ...result });
        }
        messages.push({
            role: 'user',
            content: 'TOOL RESULTS:\n' + JSON.stringify(results) +
                '\n\nContinue the task using these results. When you are done, reply with the final answer only — no tool block, no mention of tools.',
        });
        /* A memory write should be visible to the model on the next turn. */
        if (results.some(r => r.tool === 'remember' && r.ok))
            messages[0].content = buildSysPrompt();
        text = await callModel(messages);
        if (!text)
            break;
    }
    let finalText = stripToolBlocks(text);
    /* Hitting the step bound while the last turn still held a tool block used to
       strip it to '' and show "empty response". Report the work actually done. */
    if (!finalText.trim() && trail.length) {
        finalText = 'I reached the tool limit for this turn. Here is what I found:\n\n' +
            trail.map(t => '• ' + t).join('\n');
    }
    if (!/\[DOCUMENT\]/i.test(finalText)) {
        for (const d of pendingDocs) {
            finalText += '\n\n[DOCUMENT]\ntype: ' + d.type + '\ntitle: ' + d.title + '\n[CONTENT]\n' + d.content + '\n[END DOCUMENT]';
        }
    }
    return { text: finalText.trim(), trail };
}
/* Keep one activity panel across the loading, streaming, and final states. */
function createResponseActivity() {
    const host = document.createElement('div');
    host.className = 'agent-trail response-activity';
    const details = document.createElement('details');
    const title = document.createElement('summary');
    const status = document.createElement('span');
    status.className = 'activity-status';
    status.setAttribute('role', 'status');
    status.textContent = 'Preparing response…';
    const icon = document.createElement('span');
    icon.className = 'activity-icon';
    icon.setAttribute('aria-hidden', 'true');
    title.append(icon, status);
    const list = document.createElement('ul');
    details.append(title, list);
    host.appendChild(details);
    $('chat').appendChild(host);
    const report = (label, state) => {
        status.textContent = label;
        icon.dataset.state = state || '';
        icon.textContent = state === 'done' ? '✓' : state === 'failed' ? '!' : '';
        const item = document.createElement('li');
        item.dataset.state = state || '';
        item.textContent = label;
        list.appendChild(item);
        if (!_userScrolled)
            scrollBot(false);
    };
    function finish(label) {
        const count = list.childElementCount;
        report(label);
        status.textContent = 'Activity · ' + count + (count === 1 ? ' step' : ' steps');
        const row = $('chat').lastElementChild;
        const body = row?.classList.contains('ai') && row.querySelector('.msg-body');
        if (host.isConnected && body)
            body.insertBefore(host, body.querySelector('.msg-actions'));
    }
    return { report, finish, remove: () => host.remove() };
}
