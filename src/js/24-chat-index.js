async function copyChatText(text) {
    try {
        await navigator.clipboard.writeText(text);
        toast('Copied!', 'ok');
    }
    catch {
        toast('Could not copy. Check clipboard access.', 'err');
    }
}
// Use a DOM range so a match can cross inline formatting without rewriting the reply.
function findThreadRange(prose, query) {
    const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
    const parts = [];
    let text = '';
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest('button, nav, .code-hdr, .action-disclosure, [hidden]'))
            continue;
        parts.push({ node, start: text.length });
        text += node.textContent;
    }
    const match = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu').exec(text);
    if (!match)
        return null;
    const end = match.index + match[0].length;
    const first = parts.findLast(part => part.start <= match.index);
    const last = parts.findLast(part => part.start < end);
    const range = document.createRange();
    range.setStart(first.node, match.index - first.start);
    range.setEnd(last.node, end - last.start);
    return range;
}
function jumpToThreadMessage(row, query = '') {
    const feed = $('chat');
    row.querySelector('.fold-answer[aria-expanded="false"]')?.click();
    const prose = row.querySelector('.msg-prose');
    const range = query && prose ? findThreadRange(prose, query) : null;
    const rect = feed.getBoundingClientRect();
    const top = range?.getClientRects()[0]?.top ?? row.getBoundingClientRect().top;
    feed.scrollBy({ top: top - rect.top - rect.height * .4,
        behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    if (range && CSS.highlights && typeof window.Highlight === 'function') {
        const highlight = new window.Highlight(range);
        CSS.highlights.set('musa-match', highlight);
        setTimeout(() => {
            if (CSS.highlights.get('musa-match') === highlight)
                CSS.highlights.delete('musa-match');
        }, 3500);
    }
    else {
        row.classList.add('pin-flash');
        setTimeout(() => row.classList.remove('pin-flash'), 1600);
    }
}
function openChatIndex() {
    const feed = $('chat');
    const owner = replyOwner();
    // The rendered thread includes a branch's shared prefix. Never search hidden forks.
    const entries = [...feed.querySelectorAll(':scope > .msg[data-role]')]
        .filter(row => typeof row.indexText === 'string')
        .map((row, id) => {
        const text = row.indexText.trim();
        const author = row.dataset.role === 'user' ? 'You' : 'Musa AI';
        const preview = text || (row.querySelector('.is-image, img') ? 'Image' : 'Attachment or interactive card');
        return { row, id, author, text, preview, search: preview.replace(/\s+/g, ' ').toLowerCase(),
            pinned: row.classList.contains('pinned'), code: /```/.test(text) || !!row.querySelector('.msg-prose pre') };
    });
    const selected = new Set();
    const filters = ['All', 'Questions', 'Replies', 'Code', 'Pinned', 'Selected'];
    const bounds = feed.getBoundingClientRect();
    const anchor = bounds.top + bounds.height * .4;
    const questions = entries.filter(item => item.author === 'You');
    const previous = questions.findLast(item => item.row.getBoundingClientRect().top < anchor - 3);
    const next = questions.find(item => item.row.getBoundingClientRect().top > anchor + 3);
    openModal('Find & select', `
    <section class="chat-index" aria-label="Messages in this thread">
      <div class="ci-search">
        <input type="search" id="ciQuery" placeholder="Find in this chat" aria-label="Find in this chat" autocomplete="off">
        <button type="button" id="ciPrev" aria-label="Previous question" title="Previous question"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>
        <button type="button" id="ciNext" aria-label="Next question" title="Next question"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
      </div>
      <div class="ci-filters" role="group" aria-label="Filter messages">
        ${filters.map(name => `<button type="button" data-filter="${name}" aria-pressed="false">${name}</button>`).join('')}
      </div>
      <div class="ci-status"><span id="ciCount" role="status"></span><button type="button" id="ciClear" hidden>Clear</button></div>
      <div id="ciResults" role="region" aria-label="Matching messages"></div>
      <div class="ci-actions" hidden>
        <button type="button" id="ciCopy">Copy</button>
        <button type="button" id="ciExport" title="Download Markdown">Export</button>
        <button type="button" id="ciAsk">Ask Musa</button>
      </div>
    </section>`);
    const panel = document.querySelector('#modalBody .chat-index');
    const input = $('ciQuery');
    const results = $('ciResults');
    const buttons = panel.querySelectorAll('[data-filter]');
    let filter = 'All';
    let matches = entries;
    let limit = 40;
    const valid = (entry) => owner === replyOwner() && feed.contains(entry.row) && entry.text === entry.row.indexText.trim();
    function stale() {
        closeModal();
        toast('This chat changed. Reopen Find & select.', 'err');
    }
    function jump(entry) {
        if (!valid(entry))
            return stale();
        closeModal();
        jumpToThreadMessage(entry.row, input.value.trim());
    }
    $('ciPrev').disabled = !previous;
    $('ciNext').disabled = !next;
    $('ciPrev').onclick = () => jump(previous);
    $('ciNext').onclick = () => jump(next);
    function updateCount() {
        $('ciCount').textContent = matches.length + (matches.length === 1 ? ' message' : ' messages') +
            (selected.size ? ' · ' + selected.size + ' selected' : '');
        $('ciClear').hidden = !selected.size;
        panel.querySelector('.ci-actions').hidden = !selected.size;
    }
    function render(reset = true) {
        if (reset) {
            limit = 40;
            results.scrollTop = 0;
        }
        const query = input.value.trim().replace(/\s+/g, ' ').toLowerCase();
        buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
        matches = entries.filter(item => {
            if (query && !item.search.includes(query))
                return false;
            switch (filter) {
                case 'Questions': return item.author === 'You';
                case 'Replies': return item.author === 'Musa AI';
                case 'Pinned': return item.pinned;
                case 'Code': return item.code;
                case 'Selected': return selected.has(item.id);
                default: return true;
            }
        });
        results.innerHTML = matches.slice(0, limit).map(item => `
      <div class="ci-row">
        <label><input type="checkbox" aria-label="Select message ${item.id + 1} from ${item.author}"
          value="${item.id}" ${selected.has(item.id) ? 'checked' : ''} ${item.text ? '' : 'disabled'}></label>
        <button type="button" data-jump="${item.id}" title="Jump to message">
          <strong>${item.author}<small>#${item.id + 1}${item.pinned ? ' · Pinned' : ''}</small></strong>
          <span>${highlightSnippet(item.preview, query)}</span>
        </button>
      </div>`).join('') || '<p>' + (entries.length ? 'No matching messages' : 'No messages yet') + '</p>';
        if (matches.length > limit)
            results.insertAdjacentHTML('beforeend', '<button type="button" id="ciMore">Show more</button>');
        updateCount();
    }
    results.onclick = event => {
        const button = event.target.closest('button');
        if (!button)
            return;
        if (button.id === 'ciMore') {
            const firstNew = matches[limit];
            limit += 40;
            render(false);
            results.querySelector(`[data-jump="${firstNew.id}"]`)?.focus();
        }
        else
            jump(entries[Number(button.dataset.jump)]);
    };
    results.onchange = event => {
        const box = event.target;
        if (box.checked)
            selected.add(Number(box.value));
        else
            selected.delete(Number(box.value));
        if (filter === 'Selected')
            render(false);
        else
            updateCount();
    };
    buttons.forEach(button => button.onclick = () => {
        filter = button.dataset.filter;
        render();
    });
    input.oninput = () => render();
    $('ciClear').onclick = () => {
        selected.clear();
        if (filter === 'Selected')
            filter = 'All';
        render(false);
    };
    function useSelection(action) {
        const chosen = entries.filter(item => selected.has(item.id));
        if (!chosen.length || !chosen.every(valid))
            return stale();
        if (action === 'export') {
            const md = chosen.map(item => '## ' + item.author + '\n\n' + item.text).join('\n\n');
            saveDocFile(new Blob([md + '\n'], { type: 'text/markdown;charset=utf-8' }), 'Musa-selection.md');
            return;
        }
        const text = chosen.map(item => item.author + ':\n' + item.text).join('\n\n');
        if (action === 'copy')
            return copyChatText(text);
        if (text.length > 12000)
            return toast('Select less text to ask Musa (12,000 characters max).', 'err');
        closeModal();
        appendQuote(text, chosen.map(item => item.row));
    }
    $('ciAsk').onclick = () => useSelection('ask');
    $('ciCopy').onclick = () => useSelection('copy');
    $('ciExport').onclick = () => useSelection('export');
    render();
}
