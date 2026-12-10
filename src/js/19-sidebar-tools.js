/* ═══════════════════════════════════════════════════════════════
   SIDEBAR TOOLS — small local utilities opened from the Tools menu.

   These reuse existing app helpers (agentCalc, memory stores, settings and
   the Settings pages) so there is a single source of truth for each action.
   No credentials or memory data leave the device here.
   ═══════════════════════════════════════════════════════════════ */
function updateAgentDot() {
    const dot = $('sbAgentDot');
    if (!dot)
        return;
    const on = !!getSetting('agentmode', false);
    dot.classList.toggle('off', !on);
    dot.classList.toggle('norm', on);
    const item = $('sbAgentBtn');
    if (item)
        item.title = on ? 'Agent mode on — click to turn off' : 'Agent mode off — click to turn on';
}
/* ───────────────────────── Quick Calculator ───────────────────────── */
function openQuickCalc() {
    closeSb();
    const keys = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '(', ')', '+', '%', '^', '⌫', 'C'];
    openModal('Quick Calculator', `
    <p class="tool-lead">A safe calculator — numbers and operators only, no scripts.</p>
    <div class="calc-wrap">
      <input id="calcExpr" class="calc-input" type="text" autocomplete="off" spellcheck="false" placeholder="(12 + 8) * 3" aria-label="Expression">
      <button id="calcGo" class="tool-btn primary" type="button">Calculate</button>
    </div>
    <div id="calcResult" class="calc-result" aria-live="polite">Enter an expression and press Calculate.</div>
    <div class="calc-keys" id="calcKeys">
      ${keys.map(k => `<button type="button" class="calc-key" data-k="${k}">${k}</button>`).join('')}
    </div>
    <div class="tool-actions">
      <button id="calcCopy" class="tool-btn ghost" type="button">Copy result</button>
      <button id="calcClear" class="tool-btn ghost" type="button">Clear</button>
    </div>
  `);
    const expr = $('calcExpr'), out = $('calcResult');
    const reset = () => { out.textContent = 'Enter an expression and press Calculate.'; out.classList.remove('err'); };
    const run = () => {
        try {
            out.textContent = String(agentCalc(expr.value));
            out.classList.remove('err');
        }
        catch (e) {
            out.textContent = (e && e.message) ? e.message : 'Invalid expression';
            out.classList.add('err');
        }
    };
    $('calcGo').onclick = run;
    expr.onkeydown = e => { if (e.key === 'Enter') {
        e.preventDefault();
        run();
    } };
    $('calcKeys').onclick = e => {
        const b = e.target.closest && e.target.closest('.calc-key');
        if (!b)
            return;
        const k = b.dataset.k;
        if (k === 'C') {
            expr.value = '';
            reset();
        }
        else if (k === '⌫')
            expr.value = String(expr.value).slice(0, -1);
        else
            expr.value = String(expr.value) + k;
        expr.focus();
    };
    $('calcCopy').onclick = async () => {
        const txt = String(out.textContent || '');
        if (out.classList.contains('err') || /^Enter an expression/.test(txt)) {
            toast('Nothing to copy');
            return;
        }
        try {
            await navigator.clipboard.writeText(txt);
            toast('Result copied', 'ok');
        }
        catch {
            toast('Copy failed');
        }
    };
    $('calcClear').onclick = () => { expr.value = ''; reset(); expr.focus(); };
    expr.focus();
}
/* ───────────────────────── Memory Browser ───────────────────────── */
function openMemoryBrowser() {
    closeSb();
    const notes = String(getMemory() || '');
    const facts = (getAutoMem().items || []).slice().reverse();
    openModal('Memory Browser', `
    <p class="tool-lead">Everything Musa remembers about you, in one place. Nothing here is sent anywhere.</p>
    <input id="memFilter" class="mem-search" type="search" placeholder="Filter memories…" aria-label="Filter memories">
    <div class="mem-group-title">Saved notes <span id="memNoteCount">${notes.trim() ? '1' : '0'}</span></div>
    <div class="mem-note-box" id="memNoteBox">${notes.trim() ? esc(notes) : '<span class="mem-empty-inline">No saved notes yet.</span>'}</div>
    <div class="mem-group-title">Learned facts <span id="memFactCount">${facts.length}</span></div>
    <div class="mem-fact-list" id="memFactList">
      ${facts.length
        ? facts.map(f => `<div class="mem-fact" data-text="${esc(String(f.text || ''))}">${esc(String(f.text || ''))}</div>`).join('')
        : '<div class="mem-empty-inline">Nothing learned yet — Musa picks up facts as you chat.</div>'}
      <div id="memNoMatch" class="mem-empty-inline" style="display:none">No memories match that filter.</div>
    </div>
    <div class="tool-actions">
      <button id="memCopy" class="tool-btn ghost" type="button">Copy all</button>
      <button id="memEdit" class="tool-btn primary" type="button">Open Personalization</button>
    </div>
  `);
    $('memFilter').oninput = () => {
        const q = String($('memFilter').value || '').trim().toLowerCase();
        const noteBox = $('memNoteBox');
        const noteHit = !q || String(noteBox.textContent || '').toLowerCase().includes(q);
        noteBox.style.display = noteHit ? '' : 'none';
        let shown = 0;
        $('memFactList').querySelectorAll('.mem-fact').forEach(r => {
            const row = r;
            const hit = !q || String(row.dataset.text || '').toLowerCase().includes(q);
            row.style.display = hit ? '' : 'none';
            if (hit)
                shown++;
        });
        const noMatch = $('memNoMatch');
        if (noMatch)
            noMatch.style.display = (q && !noteHit && shown === 0) ? '' : 'none';
    };
    $('memCopy').onclick = async () => {
        const parts = [];
        if (notes.trim())
            parts.push('SAVED NOTES\n' + notes.trim());
        if (facts.length)
            parts.push('LEARNED FACTS\n' + facts.map(f => '• ' + String(f.text || '')).join('\n'));
        if (!parts.length) {
            toast('No memories to copy');
            return;
        }
        try {
            await navigator.clipboard.writeText(parts.join('\n\n'));
            toast('Memories copied', 'ok');
        }
        catch {
            toast('Copy failed');
        }
    };
    $('memEdit').onclick = () => { closeModal(); openProfile(); openSettingsPage('personal'); };
}
/* ───────────────────────── Menu wiring ───────────────────────── */
/* Keep utility navigation beside Home, Discover and Library. The markup stays
   near the history list as a readable fallback, then moves once during boot. */
const _sbNav = document.querySelector('.sb-nav');
const _sbTools = $('sbTools');
if (_sbNav && _sbTools)
    _sbNav.after(_sbTools);
const _hdrNewChat = $('hdrNewChatBtn');
if (_hdrNewChat)
    _hdrNewChat.onclick = () => startNewChat();
const _hdrProfile = $('hdrProfileBtn');
if (_hdrProfile)
    _hdrProfile.onclick = () => openProfile();
const _hdrShare = $('hdrShareBtn');
if (_hdrShare)
    _hdrShare.onclick = () => {
        if (chatId && chatMsgs.length)
            shareChat(chatId);
        else
            toast('Start a chat before sharing it.');
    };
updateAgentDot();
const _sbToolsBtn = $('sbToolsBtn');
if (_sbToolsBtn)
    _sbToolsBtn.addEventListener('click', updateAgentDot);
$('sbCalcBtn').onclick = openQuickCalc;
$('sbMemoryBtn').onclick = openMemoryBrowser;
$('sbAgentBtn').onclick = () => {
    const v = !getSetting('agentmode', false);
    setSetting('agentmode', v);
    try {
        ringSw('swAgentMode', v);
    }
    catch { }
    updateAgentDot();
    toast(v ? 'Agent mode on — Musa can use tools' : 'Agent mode off');
};
$('sbConnectionsBtn').onclick = () => {
    closeSb();
    openProfile();
    openSettingsPage('connection');
};
