/* ════════════════════════════════════════
   ATTACH
   ════════════════════════════════════════ */
const DOC_TEXT_EXTS = ['txt', 'md', 'markdown', 'csv', 'json', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'sql', 'xml', 'yml', 'yaml', 'log', 'ini', 'toml', 'env'];
const MAX_DOC_CHARS = 24000; /* per document */
const MAX_DOCS = 5;
let attachmentRevision = 0;
const draftAttachments = new Map();
function parkComposerAttachments() {
    const key = draftKey();
    if (key && attachments.length)
        draftAttachments.set(key, attachments.slice());
    clearComposerAttachments();
}
function restoreComposerAttachments() {
    const key = draftKey();
    if (!key || !draftAttachments.has(key))
        return;
    attachments = draftAttachments.get(key);
    draftAttachments.delete(key);
    renderAttachPreview();
}
function clearComposerAttachments() {
    attachmentRevision++;
    document.querySelectorAll('.file-read-status').forEach(node => node.remove());
    attachments = [];
    renderAttachPreview();
    updateSendBtn();
}
function fileExt(name) { return (name.split('.').pop() || '').toLowerCase(); }
async function ensurePdfJs() {
    if (!window.pdfjsLib) {
        try {
            await loadScriptOnce('./vendor/pdfjs/pdf.min.js');
        }
        catch {
            throw new Error('PDF reader could not be loaded — connect once to cache it');
        }
    }
    if (!window.pdfjsLib)
        throw new Error('PDF reader failed to load');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', document.baseURI).href;
    return window.pdfjsLib;
}
async function extractPdfText(f) {
    /* PDF.js is ~1.4 MB and only needed for PDF attachments, so it loads here
       rather than on first paint. */
    const lib = await ensurePdfJs();
    const buf = await f.arrayBuffer();
    const pdf = await lib.getDocument({ data: buf }).promise;
    try {
        let out = '';
        const pages = Math.min(pdf.numPages, 60);
        for (let p = 1; p <= pages; p++) {
            const page = await pdf.getPage(p);
            const content = await page.getTextContent();
            out += content.items.map(it => it.str).join(' ') + '\n\n';
            if (out.length > MAX_DOC_CHARS)
                break;
        }
        if (pdf.numPages > pages)
            out += `\n…(${pdf.numPages - pages} more pages omitted)`;
        return out;
    }
    finally {
        await pdf.destroy();
    }
}
function readAsText(f) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = e => resolve(e.target.result);
        fr.onerror = () => reject(new Error('Failed to read file'));
        fr.readAsText(f);
    });
}
async function addFiles(files) {
    const revision = attachmentRevision;
    const owner = user;
    const status = document.createElement('div');
    status.className = 'file-read-status';
    status.setAttribute('role', 'status');
    const host = document.querySelector('#expandedAttachPreview') || $('attachPreview');
    host?.before(status);
    try {
        await readComposerBatch(files, revision, owner, status);
    }
    finally {
        status.remove();
    }
}
async function readComposerBatch(files, revision, owner, status) {
    let index = 0;
    for (const f of files) {
        if (owner !== user || revision !== attachmentRevision)
            return;
        status.textContent = 'Reading file ' + (++index) + ' of ' + files.length;
        if (f.size > 25 * 1024 * 1024) {
            toast('File too large (max 25MB)', 'err');
            continue;
        }
        try {
            if (f.type.startsWith('image/')) {
                const dataUrl = await compressImage(f);
                if (owner !== user || revision !== attachmentRevision)
                    return;
                attachments.push({ file: f, kind: 'image', dataUrl, name: f.name });
            }
            else if (f.type === 'application/pdf' || fileExt(f.name) === 'pdf') {
                const text = (await extractPdfText(f)).trim();
                if (owner !== user || revision !== attachmentRevision)
                    return;
                if (!text) {
                    toast(`No text found in ${f.name}`, 'err');
                    continue;
                }
                attachments.push({ file: f, kind: 'doc', name: f.name, ext: 'pdf', text: text.slice(0, MAX_DOC_CHARS) });
            }
            else if (f.type.startsWith('text/') || DOC_TEXT_EXTS.includes(fileExt(f.name))) {
                // @ts-ignore legacy classic-script port
                const text = (await readAsText(f)).trim();
                if (owner !== user || revision !== attachmentRevision)
                    return;
                if (!text) {
                    toast(`${f.name} is empty`, 'err');
                    continue;
                }
                attachments.push({ file: f, kind: 'doc', name: f.name, ext: fileExt(f.name), text: text.slice(0, MAX_DOC_CHARS) });
            }
            else {
                toast(`Unsupported file type: ${f.name}`, 'err');
            }
        }
        catch (err) {
            if (owner !== user || revision !== attachmentRevision)
                return;
            toast('Could not read file ' + index, 'err', 7000, 'toast', {
                label: 'Retry',
                handler: () => {
                    if (owner === user && revision === attachmentRevision)
                        void addFiles([f]);
                    else
                        toast('Return to the draft and select the file again.');
                }
            });
        }
    }
    if (attachments.filter(a => a.kind === 'doc').length > MAX_DOCS) {
        toast(`You can attach up to ${MAX_DOCS} documents`, 'err');
        while (attachments.filter(a => a.kind === 'doc').length > MAX_DOCS) {
            attachments.splice(attachments.map(a => a.kind).lastIndexOf('doc'), 1);
        }
    }
    renderAttachPreview();
    updateSendBtn();
}
$('attachBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = async (e) => {
    const files = [...e.target.files];
    if (!files.length)
        return;
    try {
        await addFiles(files);
    }
    finally {
        $('fileInput').value = '';
    }
};
function toDataUrl(f) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = e => resolve(e.target.result);
        fr.onerror = () => reject(new Error('Failed to read file'));
        fr.readAsDataURL(f);
    });
}
function loadImageEl(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not decode image'));
        img.src = src;
    });
}
/* Downscale photos before they enter the store. A 4 MB phone photo becomes
   ~100 KB, which keeps chats under Puter's 400 KB KV value limit and keeps
   local storage from filling up. */
async function compressImage(file, maxDim = 1280, quality = 0.82) {
    const dataUrl = await toDataUrl(file);
    try {
        const img = await loadImageEl(dataUrl);
        // @ts-ignore legacy classic-script port
        const longSide = Math.max(img.width, img.height);
        if (longSide <= maxDim && file.size <= 260 * 1024)
            return dataUrl;
        const scale = Math.min(1, maxDim / longSide);
        const canvas = document.createElement('canvas');
        // @ts-ignore legacy classic-script port
        canvas.width = Math.max(1, Math.round(img.width * scale));
        // @ts-ignore legacy classic-script port
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return dataUrl;
        const keepPng = /png/i.test(file.type) && file.size <= 120 * 1024;
        if (!keepPng) {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        // @ts-ignore legacy classic-script port
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
        // @ts-ignore legacy classic-script port
        return out.length < dataUrl.length ? out : dataUrl;
    }
    catch {
        return dataUrl;
    }
}
/* ════════════════════════════════════════
   VOICE INPUT
   Live dictation via the Web Speech API where the browser supports it.
   Everywhere else we record audio and transcribe it with Puter (speech2txt),
   so voice input also works in Firefox and other browsers without speech
   recognition.
   ════════════════════════════════════════ */
let _recog = null, _recogListening = false, _voiceBase = '';
let _mediaRec = null, _mediaStream = null, _mediaChunks = [], _transcribing = false;
function initRecognition() {
    if (!SpeechRecognition)
        return null;
    const r = new SpeechRecognition();
    r.lang = (navigator.language || 'en-US');
    r.interimResults = true;
    r.continuous = false;
    r.onresult = e => {
        let transcript = '';
        for (let i = e.resultIndex; i < e.results.length; i++)
            transcript += e.results[i][0].transcript;
        const inp = $('inp');
        if (!inp)
            return;
        /* Rebuild the field from the text that existed before dictation plus the
           live transcript, so interim results replace each other cleanly. */
        inp.value = _voiceBase + (_voiceBase && transcript ? ' ' : '') + transcript;
        autoResize(inp);
        updateSendBtn();
    };
    r.onerror = ev => {
        stopVoiceInput(false);
        if (ev && ev.error === 'not-allowed')
            toast('Microphone permission denied', 'err');
        else if (ev && ev.error === 'network')
            toast('Speech service unreachable — try recording instead', 'err');
    };
    r.onend = () => stopVoiceInput(false);
    return r;
}
function startVoiceInput() {
    if (!SpeechRecognition) {
        startPuterRecording();
        return;
    }
    if (_recogListening) {
        try {
            _recog.stop();
        }
        catch { }
        stopVoiceInput(false);
        return;
    }
    if (!_recog)
        _recog = initRecognition();
    if (!_recog) {
        startPuterRecording();
        return;
    }
    _recogListening = true;
    _voiceBase = $('inp').value.trim();
    $('micBtn').classList.add('listening');
    autoResize($('inp'));
    updateSendBtn();
    try {
        _recog.start();
    }
    catch { /* already started */ }
    toast('Listening… tap mic again to stop', 'ok');
}
function stopVoiceInput(errored) {
    _recogListening = false;
    $('micBtn').classList.remove('listening');
    const inp = $('inp');
    autoResize(inp);
    updateSendBtn();
    if (errored)
        toast('Voice input stopped', 'err');
}
/* Record → Puter speech2txt. Used when the browser has no live recognition. */
async function startPuterRecording() {
    if (_transcribing)
        return;
    if (_mediaRec && _mediaRec.state === 'recording') {
        try {
            _mediaRec.stop();
        }
        catch { }
        return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        toast('Voice input is not supported in this browser', 'err');
        return;
    }
    if (!window.puter || !puter.ai || typeof puter.ai.speech2txt !== 'function') {
        toast('Voice input is not supported in this browser', 'err');
        return;
    }
    try {
        _mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    catch {
        toast('Microphone permission denied', 'err');
        return;
    }
    _voiceBase = $('inp').value.trim();
    _mediaChunks = [];
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find(t => { try {
        return MediaRecorder.isTypeSupported(t);
    }
    catch {
        return false;
    } }) || '';
    try {
        _mediaRec = new MediaRecorder(_mediaStream, mime ? { mimeType: mime } : undefined);
    }
    catch {
        try {
            _mediaStream.getTracks().forEach(t => t.stop());
        }
        catch { }
        toast('Could not start recording', 'err');
        return;
    }
    _mediaRec.ondataavailable = e => { if (e.data && e.data.size)
        _mediaChunks.push(e.data); };
    _mediaRec.onstop = async () => {
        try {
            _mediaStream.getTracks().forEach(t => t.stop());
        }
        catch { }
        $('micBtn').classList.remove('listening');
        const blob = new Blob(_mediaChunks, { type: _mediaRec.mimeType || 'audio/webm' });
        if (!blob.size) {
            toast('No audio captured', 'err');
            return;
        }
        _transcribing = true;
        $('micBtn').classList.add('transcribing');
        try {
            const res = await puter.ai.speech2txt(blob, { provider: 'openai', response_format: 'text' });
            const text = typeof res === 'string' ? res : ((res && res.text) || '');
            if (text.trim()) {
                const inp = $('inp');
                inp.value = _voiceBase + (_voiceBase ? ' ' : '') + text.trim();
                autoResize(inp);
                updateSendBtn();
                inp.focus();
            }
            else {
                toast('No speech detected — try again', 'err');
            }
        }
        catch (e) {
            devLog('Transcription failed: ' + (e && e.message || e), 'err');
            toast('Could not transcribe that — please try again', 'err');
        }
        finally {
            _transcribing = false;
            $('micBtn').classList.remove('transcribing');
        }
    };
    _mediaRec.start();
    $('micBtn').classList.add('listening');
    toast('Recording… tap mic again to transcribe', 'ok');
}
$('micBtn').onclick = () => {
    if (_mediaRec && _mediaRec.state === 'recording') {
        try {
            _mediaRec.stop();
        }
        catch { }
        return;
    }
    startVoiceInput();
};
/* ════════════════════════════════════════
   ATTACH PREVIEW  (restore — was clobbered by voice-input patch)
   ════════════════════════════════════════ */
function renderAttachPreview() {
    for (const id of ['attachPreview', 'expandedAttachPreview']) {
        const preview = $(id);
        if (preview)
            renderAttachmentList(preview);
    }
}
function renderAttachmentList(p) {
    p.replaceChildren();
    p.classList.toggle('has', attachments.length > 0);
    attachments.forEach((a, i) => {
        const d = window.musaUiElement?.('card', 'a-thumb') || document.createElement('div');
        d.className = 'a-thumb';
        const rm = `<button class="a-thumb-rm" type="button" data-i="${i}" title="Remove" aria-label="Remove ${esc(a.name || 'attachment')}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`;
        if (a.kind === 'doc') {
            const kb = Math.max(1, Math.round((a.text || '').length / 1024));
            d.classList.add('a-doc');
            d.innerHTML = `<div class="a-doc-ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></div><div class="a-doc-meta"><span class="a-doc-name">${esc(a.name || 'document')}</span><span class="a-doc-sub">${esc((a.ext || 'txt').toUpperCase())} · ~${kb} KB text</span></div>${rm}`;
        }
        else {
            d.innerHTML = `<img src="${safeImgSrc(a.dataUrl)}" alt="${esc(a.name || 'image')}">${rm}`;
        }
        p.appendChild(d);
    });
    p.querySelectorAll('.a-thumb-rm').forEach(btn => {
        btn.onclick = () => { attachments.splice(+btn.dataset.i, 1); renderAttachPreview(); updateSendBtn(); };
    });
}
/* ════════════════════════════════════════
   STORAGE
   ════════════════════════════════════════ */
async function genTitle(msg) {
    if (!navigator.onLine)
        return cleanTitle('', msg);
    try {
        const res = await aiChat([
            { role: 'system', content: 'Generate a concise chat title (3-5 words). Return ONLY the title, no punctuation at end, no quotes.' },
            { role: 'user', content: msg }
        ], { model: UTILITY_MODEL });
        let t = '';
        if (typeof res === 'string')
            t = res;
        else if (res?.message?.content)
            t = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
        else if (res?.text)
            t = res.text;
        return cleanTitle(t, msg);
    }
    catch {
        return cleanTitle('', msg);
    }
}
/* Titles are displayed in a narrow sidebar, so keep them plain and short.
   Models occasionally return a paragraph or a markdown reply instead of a
   title — reject anything that doesn't look like one and fall back to the
   user's own words. */
function cleanTitle(raw, fallback) {
    let t = String(raw || '').replace(/\r/g, '').split('\n').map(l => l.trim()).find(Boolean) || '';
    t = t.replace(/^#{1,6}\s*/, '').replace(/\*\*|__|`/g, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    t = t.replace(/\s+/g, ' ').replace(/[\s,;:.!?\-–—]+$/, '');
    const words = t.split(' ').filter(Boolean);
    if (!t || t.length > 60 || words.length > 10 || /^(sure|here|i'?m |i am |as an ai|of course)/i.test(t)) {
        t = String(fallback || 'New chat').replace(/\s+/g, ' ').trim();
        if (t.length > 42)
            t = t.slice(0, 42).replace(/[\s,;:.!?\-–—]+$/, '') + '…';
    }
    return t || 'New chat';
}
/* Display-only cleanup so older stored titles don't show raw markdown. */
function titleText(title) {
    return String(title || 'New chat').replace(/\*\*|__|`/g, '').replace(/^#{1,6}\s*/, '').trim() || 'New chat';
}
/* ════════════════════════════════════════
   SAVE CHAT
   ════════════════════════════════════════ */
async function saveChat() {
    if (!user || !chatId)
        return;
    /* Temporary conversations never touch storage — not local, not cloud. */
    if (tempChat)
        return;
    const d = store();
    const i = d.chats.findIndex(c => c.id === chatId);
    if (i !== -1) {
        if (activeBranch === null) {
            // Save main thread
            d.chats[i].msgs = [...chatMsgs];
        }
        else {
            // Save into the active branch
            const br = branches.find(b => b.id === activeBranch);
            if (br)
                br.msgs = [...chatMsgs];
            d.chats[i].branches = branches.map(b => ({ ...b }));
            d.chats[i].branchCounter = branchCounter;
        }
        d.chats[i].updatedAt = Date.now(); // so a later edit wins the cross-device merge
        save(d);
        renderHistory();
    }
}
