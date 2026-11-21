/* ═══════════════════════════════════════════════════════════════
   AGENT TOOLS — bounded, approval-gated actions for Agent Mode

   The model asks for a tool with a fenced `musa-tool` JSON block. Only tools
   on the allow-list below can run; unknown names are refused. Read-only tools
   run silently, while anything that changes state asks for confirmation when
   the "Ask before actions" setting is on. Tool traffic stays in the local
   `messages` array — chat history never sees intermediate turns.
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
/* Models wrap JSON in prose or fences surprisingly often. */
function parseToolCalls(text) {
    const calls = [];
    const re = /```(?:musa-tool|tool)\s*([\s\S]*?)```/gi;
    let m;
    while ((m = re.exec(String(text || '')))) {
        let obj;
        try {
            obj = JSON.parse(m[1].trim());
        }
        catch {
            continue;
        }
        for (const item of (Array.isArray(obj) ? obj : [obj])) {
            if (!item || typeof item !== 'object' || !item.name)
                continue;
            calls.push({
                name: String(item.name).trim().toLowerCase(),
                args: (item.args && typeof item.args === 'object') ? item.args : {},
            });
        }
    }
    return calls;
}
function stripToolBlocks(text) {
    return String(text || '')
        .replace(/```(?:musa-tool|tool)\s*[\s\S]*?```/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
function agentToolLabel(name, args) {
    const spec = AGENT_TOOL_LIST.find(t => t.name === name);
    const label = spec ? spec.label : name;
    const detail = name === 'calculator' ? String(args.expr || '')
        : name === 'search_memory' ? String(args.query || '')
            : name === 'remember' ? String(args.fact || '').slice(0, 90)
                : name === 'write_document' ? String(args.title || 'document')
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
    const spec = AGENT_TOOL_LIST.find(t => t.name === name);
    if (!spec)
        return { ok: false, error: 'Unknown tool: ' + name };
    if (ctx && ctx.signal && ctx.signal.aborted)
        return { ok: false, error: 'Stopped.' };
    const readOnly = (name === 'calculator' || name === 'search_memory' || name === 'chat_context' || name === 'list_chats');
    if (!readOnly && getSetting('agentapproval', true)) {
        const allowed = await confirmAgentTool(name, call.args, ctx && ctx.signal);
        if (ctx && ctx.signal && ctx.signal.aborted)
            return { ok: false, error: 'Stopped.' };
        if (!allowed)
            return { ok: false, error: 'The user declined this action. Continue without it.' };
    }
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
                tone: currentTone,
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
        return { ok: false, error: 'Tool not implemented.' };
    }
    catch (e) {
        return { ok: false, error: ((e && e.message) || String(e)).slice(0, 300) };
    }
}
/* The bounded loop. `callModel` is supplied by callAI so the SAME abort
   signal, busy state and streaming UI stay in charge of every turn. */
async function runAgentLoop(ctx) {
    const { messages, firstText, callModel, signal } = ctx;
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
        /* Keep the tool exchange out of chatMsgs — branching and pin indices rely
           on the final answer being the single message renderFinal pushes. */
        messages.push({ role: 'assistant', content: text });
        const results = [];
        for (const call of calls) {
            if (signal && signal.aborted)
                break;
            devLog('Agent tool: ' + call.name, 'ok');
            const result = await executeAgentTool(call, ctx);
            trail.push(agentToolLabel(call.name, call.args) + (result.ok ? '' : ' — declined/failed'));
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
/* Attach a small, collapsible activity log to the finished reply. */
function appendAgentActivity(ts, trail) {
    try {
        if (!trail || !trail.length || !ts)
            return;
        const rows = [...document.querySelectorAll('#chat .msg.ai')];
        const row = rows.find(r => r.dataset.ts === ts);
        const body = row && row.querySelector('.msg-body');
        if (!body || body.querySelector('.agent-trail'))
            return;
        const host = document.createElement('div');
        host.className = 'agent-trail';
        const items = trail.map(t => '<li>' + esc(t) + '</li>').join('');
        host.innerHTML = '<details><summary>✦ ' + trail.length + ' agent step' + (trail.length === 1 ? '' : 's') + '</summary><ul>' + items + '</ul></details>';
        const actions = body.querySelector('.msg-actions');
        if (actions)
            body.insertBefore(host, actions);
        else
            body.appendChild(host);
    }
    catch (e) {
        devLog('Agent activity render failed: ' + ((e && e.message) || e), 'warn');
    }
}
