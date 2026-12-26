/* ════════════════════════════════════════
   IMAGE GENERATION + GALLERY
   Generated images are saved to Puter cloud storage and referenced by a
   long-lived signed URL, so chats and the gallery stay lightweight.
   ════════════════════════════════════════ */
function getGallery() {
    const value = unwrapTs(getSetting('gallery', []), 'v', []);
    return Array.isArray(value) ? value : [];
}
/* Keep the image's own layout and controls intact while its pixels decode. */
function watchAppImage(img) {
    const source = img.getAttribute('src') || '';
    if (!source)
        return;
    img.classList.add('app-image-loading');
    async function reveal() {
        if (img.getAttribute('src') !== source)
            return;
        try {
            if (img.decode)
                await img.decode();
        }
        catch { }
        if (img.getAttribute('src') === source)
            img.classList.remove('app-image-loading');
    }
    if (img.complete)
        void reveal();
    else {
        const settled = () => {
            img.removeEventListener('load', settled);
            img.removeEventListener('error', settled);
            void reveal();
        };
        img.addEventListener('load', settled);
        img.addEventListener('error', settled);
    }
}
new MutationObserver(records => {
    for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof HTMLImageElement)
            watchAppImage(record.target);
        for (const node of record.addedNodes) {
            if (node instanceof HTMLImageElement)
                watchAppImage(node);
            else if (node instanceof Element)
                node.querySelectorAll('img').forEach(watchAppImage);
        }
    }
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
document.querySelectorAll('img').forEach(watchAppImage);
function setGallery(list) { setSetting('gallery', { ts: Date.now(), v: list }); }
async function persistGeneratedImage(dataUrl, account = user) {
    if (tempChat || account !== user)
        return null;
    const id = 'gen_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    let url = dataUrl;
    try {
        const blob = await (await fetch(dataUrl)).blob();
        const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const path = `musa-ai/gallery/${id}.${ext}`;
        if (tempChat || account !== user)
            return null;
        await puter.fs.write(path, blob, { createMissingParents: true });
        if (account !== user)
            return null;
        const signed = await puter.fs.getReadURL(path, '365d');
        if (signed)
            url = signed;
    }
    catch (e) {
        devLog('Could not persist generated image: ' + e.message, 'err');
    }
    return { id, url };
}
function addToGallery(entry) {
    if (tempChat)
        return; // gallery is persistent — skip temporary images
    const list = getGallery();
    list.unshift(entry);
    setGallery(list.slice(0, 60));
}
/* ════════════════════════════════════════
   IMAGE CARD + ACTIONS (save / share / copy)
   Generated images render as a compact card (like a chat image attachment).
   Tapping it opens a full-screen viewer that keeps the same three actions.
   ════════════════════════════════════════ */
const ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
const ICON_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="10.6" x2="15.4" y2="6.4"/><line x1="8.6" y1="13.4" x2="15.4" y2="17.6"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const ICON_EXPAND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const ICON_IMAGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
const ICON_VARY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5l-1.9-4.6L5.5 9l4.6-1.4z"/><path d="M18.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg>';
const ICON_UPSCALE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21V7"/><polyline points="7 12 12 7 17 12"/><path d="M5 3h14"/></svg>';
const ICON_PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/></svg>';
function buildImageCard(img) {
    const label = img.label || img.prompt || 'Generated image';
    const title = img.kind === 'variation' ? 'Image variation' : img.kind === 'upscale' ? 'Enhanced image' : 'Generated image';
    return `
    <figure class="gen-image render-output">
      <div class="render-output-head gen-image-head">
        <span class="render-output-icon" aria-hidden="true">${ICON_IMAGE}</span>
        <span class="render-output-heading"><strong>${title}</strong><span class="gen-image-dimensions" hidden></span></span>
      </div>
      <button type="button" class="gen-image-thumb" aria-label="Open full-size image">
        <img src="${esc(img.url)}" alt="${esc(img.alt || label)}" loading="lazy" decoding="async" />
        <span class="gen-image-expand" aria-hidden="true">${ICON_EXPAND}</span>
      </button>
      <p class="gen-image-unavailable" role="status" hidden>Image preview unavailable</p>
      <figcaption class="gen-image-foot">
        ${img.label || img.prompt ? `<p class="gen-image-prompt">${esc(label)}</p>` : ''}
        <div class="gen-image-acts render-output-actions" role="group" aria-label="Image actions">
          <button type="button" class="render-primary" data-act="save">${ICON_DOWNLOAD}Save</button>
          <button type="button" data-act="share">${ICON_SHARE}Share</button>
          <button type="button" data-act="copy" aria-label="Copy image">${ICON_COPY}Copy</button>
          <button type="button" data-act="vary" aria-label="Create image variation">${ICON_VARY}Vary</button>
          <button type="button" data-act="upscale">${ICON_UPSCALE}Upscale</button>
        </div>
      </figcaption>
    </figure>`;
}
function wireImageCard(scope, img) {
    const thumb = scope.querySelector('.gen-image-thumb');
    const thumbImg = thumb?.querySelector('img');
    const label = img.label || img.prompt;
    if (thumb && thumbImg) {
        const dimensions = scope.querySelector('.gen-image-dimensions');
        const unavailable = scope.querySelector('.gen-image-unavailable');
        const update = () => {
            const ready = thumbImg.naturalWidth > 0;
            thumb.hidden = !ready;
            unavailable.hidden = ready;
            dimensions.hidden = !ready;
            dimensions.textContent = ready ? thumbImg.naturalWidth + ' × ' + thumbImg.naturalHeight + ' px' : '';
            if (ready)
                thumb.style.setProperty('--image-ratio', String(thumbImg.naturalWidth / thumbImg.naturalHeight));
        };
        thumbImg.addEventListener('load', update);
        thumbImg.addEventListener('error', update);
        if (thumbImg.complete)
            update();
        thumb.onclick = () => openImageViewer(thumbImg.currentSrc || thumbImg.src || img.url, label, img.url, img);
    }
    const acts = {
        save: () => saveImageSmart(img),
        share: () => shareImage(img.url, label),
        copy: () => copyImage(img.url),
        vary: () => createImageVariation(img),
        upscale: () => upscaleImage(img),
    };
    scope.querySelectorAll('.gen-image-acts [data-act]').forEach(b => { b.onclick = acts[b.dataset.act]; });
}
/* Image-to-image: ask the model for a fresh take or a higher-detail version
   of an existing image, using it as the input reference. */
function createImageVariation(img) {
    if (busy || window.__aiRunning)
        return;
    const base = img.label || img.prompt || 'this image';
    generateImage(`Create a fresh variation of the attached image. Keep the same subject and overall style, but change the composition, camera angle, pose, lighting, and finer details. Original description: ${img.prompt || base}`, { inputImage: img.url, quality: 'medium', kind: 'variation', label: `Variation of: ${base}` });
}
function upscaleImage(img) {
    if (busy || window.__aiRunning)
        return;
    const base = img.label || img.prompt || 'this image';
    generateImage(`Upscale and enhance the attached image. Increase resolution, sharpness, and fine detail while preserving the exact composition, subject, and content. Original description: ${img.prompt || base}`, { inputImage: img.url, quality: 'high', kind: 'upscale', label: `Upscale of: ${base}` });
}
async function fetchImageBlob(url) {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok)
        throw new Error('fetch failed');
    return await res.blob();
}
function blobToPng(blob) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(blob);
        img.onload = () => {
            try {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth;
                c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                c.toBlob(b => { URL.revokeObjectURL(objUrl); b ? resolve(b) : reject(new Error('convert failed')); }, 'image/png');
            }
            catch (e) {
                URL.revokeObjectURL(objUrl);
                reject(e);
            }
        };
        img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('load failed')); };
        img.src = objUrl;
    });
}
/* Ask the AI for a short, descriptive kebab-case filename for an image.
   Falls back to a slug of the prompt if the model/network is unavailable. */
const _imgNameCache = {};
function slugifyName(s) {
    return String(s || '').toLowerCase()
        .replace(/\.(png|jpe?g|webp|gif)$/i, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        .split('-').filter(Boolean).slice(0, 5).join('-') || 'musa-ai-image';
}
async function aiImageName(img) {
    const basis = (typeof img === 'string' ? img : (img && (img.prompt || img.label))) || '';
    if (!basis.trim())
        return 'musa-ai-image';
    const key = basis.slice(0, 160);
    if (_imgNameCache[key])
        return _imgNameCache[key];
    try {
        if (window.puter && typeof puter.ai?.chat === 'function') {
            const res = await aiChat([
                { role: 'system', content: 'You name image files. Reply with ONLY a short lowercase filename in kebab-case: 2 to 5 words, letters/numbers/hyphens only, no extension, no quotes, no punctuation, no explanation.' },
                { role: 'user', content: 'Image description: ' + basis },
            ], { model: UTILITY_MODEL });
            let raw = typeof res === 'string' ? res : (res?.message?.content ?? res?.text ?? '');
            if (Array.isArray(raw))
                raw = raw[0]?.text || '';
            const slug = slugifyName(raw);
            if (slug && slug !== 'musa-ai-image') {
                _imgNameCache[key] = slug;
                return slug;
            }
        }
    }
    catch { /* fall back below */ }
    const fallback = slugifyName(basis);
    _imgNameCache[key] = fallback;
    return fallback;
}
/* Save/download an image, letting the AI pick a descriptive filename first. */
async function saveImageSmart(img, label = '') {
    const url = (typeof img === 'string') ? img : (img && img.url);
    if (!url)
        return;
    const basis = (typeof img === 'string') ? (label || '') : img;
    let name = 'musa-ai-image';
    try {
        name = await aiImageName(basis);
    }
    catch { /* keep default */ }
    downloadImage(url, name + '.png');
}
async function downloadImage(url, name = 'musa-ai-image.png') {
    try {
        const blob = await fetchImageBlob(url);
        const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name.replace(/\.png$/, '.' + ext);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Image saved', 'ok');
    }
    catch {
        window.open(url, '_blank', 'noopener');
    }
}
async function copyImage(url) {
    try {
        if (!navigator.clipboard || !window.ClipboardItem)
            throw new Error('unsupported');
        let blob = await fetchImageBlob(url);
        // @ts-ignore legacy classic-script port
        if (blob.type !== 'image/png')
            blob = await blobToPng(blob);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Image copied', 'ok');
    }
    catch {
        try {
            await navigator.clipboard.writeText(url);
            toast('Image link copied', 'ok');
        }
        catch {
            toast('Could not copy image', 'err');
        }
    }
}
async function shareImage(url, prompt) {
    try {
        const blob = await fetchImageBlob(url);
        const file = new File([blob], 'musa-ai-image.png', { type: blob.type || 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'Musa AI image', text: prompt || '' });
            return;
        }
        if (navigator.share) {
            await navigator.share({ title: 'Musa AI image', text: prompt || '', url });
            return;
        }
        throw new Error('share unsupported');
    }
    catch (e) {
        if (e && e.name === 'AbortError')
            return;
        try {
            await navigator.clipboard.writeText(url);
            toast('Link copied — share it anywhere', 'ok');
        }
        catch {
            toast('Sharing not supported on this device', 'err');
        }
    }
}
function openImageViewer(url, prompt, actionUrl, source) {
    document.querySelectorAll('.img-viewer').forEach(el => el.querySelector('[data-act=close]')?.click());
    const acts = actionUrl || url;
    const canEdit = !!source;
    const el = document.createElement('div');
    el.className = 'img-viewer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Image viewer');
    el.innerHTML = `
    <div class="img-viewer-bar">
      <span class="img-viewer-title">${esc((prompt || 'Generated image').slice(0, 90))}</span>
      <div class="img-viewer-acts">
        <button type="button" data-act="save" title="Save">${ICON_DOWNLOAD}<span>Save</span></button>
        <button type="button" data-act="share" title="Share">${ICON_SHARE}<span>Share</span></button>
        <button type="button" data-act="copy" title="Copy">${ICON_COPY}<span>Copy</span></button>
        ${canEdit ? `<button type="button" data-act="vary" title="Create a variation">${ICON_VARY}<span>Vary</span></button>
        <button type="button" data-act="upscale" title="Upscale and enhance">${ICON_UPSCALE}<span>Upscale</span></button>` : ''}
        <button type="button" data-act="close" class="iv-close" title="Close">${ICON_CLOSE}</button>
      </div>
    </div>
    <div class="img-viewer-stage">
      <div class="img-viewer-spinner" aria-hidden="true"></div>
      <p class="img-viewer-unavailable" role="status" hidden>Image preview unavailable</p>
      <img class="iv-img" src="${esc(url)}" alt="${esc(prompt || 'Generated image')}" decoding="async" />
    </div>`;
    document.body.appendChild(el);
    el.querySelectorAll('.img-viewer-acts button').forEach(b => { b.setAttribute('aria-label', b.title); });
    const stage = el.querySelector('.img-viewer-stage');
    const img = el.querySelector('.iv-img');
    const reveal = () => {
        stage.classList.add('loaded');
        const failed = !img.naturalWidth;
        img.hidden = failed;
        el.querySelector('.img-viewer-unavailable').hidden = !failed;
    };
    if (img.complete)
        reveal();
    else {
        img.addEventListener('load', reveal, { once: true });
        img.addEventListener('error', reveal, { once: true });
    }
    requestAnimationFrame(() => el.classList.add('on'));
    let closed = false;
    const close = () => { if (closed)
        return; closed = true; dialogClose(el); el.classList.remove('on'); setTimeout(() => el.remove(), 180); document.removeEventListener('keydown', onKey); };
    dialogOpen(el);
    el.addEventListener('click', e => {
        if (e.target === el || e.target === stage)
            close();
    });
    el.querySelector('[data-act="save"]').onclick = () => saveImageSmart({ url: acts, prompt: (source && (source.prompt || source.label)) || prompt }, prompt);
    el.querySelector('[data-act="share"]').onclick = () => shareImage(acts, prompt);
    el.querySelector('[data-act="copy"]').onclick = () => copyImage(acts);
    if (canEdit) {
        el.querySelector('[data-act="vary"]').onclick = () => { close(); createImageVariation(source); };
        el.querySelector('[data-act="upscale"]').onclick = () => { close(); upscaleImage(source); };
    }
    el.querySelector('[data-act="close"]').onclick = close;
    const onKey = e => { if (e.key === 'Escape')
        close(); };
    document.addEventListener('keydown', onKey);
}
function openGallery() {
    closeSb();
    const list = getGallery();
    const grid = list.length
        ? `<div class="gallery-grid">${list.map((g, i) => `
        <div class="gallery-item" data-prompt="${esc(g.prompt || '')}">
          <img src="${esc(g.url)}" alt="${esc(g.prompt || 'Generated image')}" loading="lazy" />
          <div class="gallery-meta">
            <span class="gallery-prompt" title="${esc(g.prompt || '')}">${esc(g.prompt || 'Untitled')}</span>
            <div class="gallery-acts">
              <button data-dl="${i}" title="Download"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></button>
              <button data-del="${i}" title="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
            </div>
          </div>
        </div>`).join('')}</div>`
        : `<div class="gallery-empty">No images yet. Turn on <b>Image Mode</b> and describe something to create.</div>`;
    openModal('Image Gallery', `<div class="gallery-intro">Everything you've generated, synced across devices.</div>${grid}`);
    const body = $('modalBody');
    body.querySelectorAll('[data-dl]').forEach(btn => {
        btn.onclick = () => {
            const g = getGallery()[+btn.dataset.dl];
            if (g)
                saveImageSmart(g);
        };
    });
    body.querySelectorAll('[data-del]').forEach(btn => {
        btn.onclick = () => {
            const l = getGallery();
            l.splice(+btn.dataset.del, 1);
            setGallery(l);
            openGallery();
        };
    });
    body.querySelectorAll('.gallery-item').forEach(item => {
        const img = item.querySelector('img');
        const prompt = item.dataset.prompt || 'Generated image';
        if (img)
            img.onclick = () => openImageViewer(img.src, prompt, img.src, { url: img.src, prompt });
    });
}
function buildImageLoader() {
    return `
    <div class="gen-image gen-image-loading render-output" role="status">
      <div class="render-output-head gen-image-head">
        <span class="render-output-icon" aria-hidden="true">${ICON_IMAGE}</span>
        <span class="render-output-heading"><strong>Generating image</strong></span>
      </div>
      <div class="gen-image-thumb gen-loader">
        <span class="img-viewer-spinner" aria-hidden="true"></span>
      </div>
    </div>`;
}
/* Swap the temporary in-memory data URL for the persisted signed URL in the
   saved chat, even if the user has since navigated to another conversation. */
function patchStoredImageMessage(genChatId, ts, msg) {
    if (tempChat)
        return; // nothing was ever stored
    if (chatId === genChatId) {
        saveChat().catch(e => devLog('saveChat failed: ' + (e && e.message || e), 'err'));
        return;
    }
    try {
        const d = store();
        const ci = d.chats.findIndex(c => c.id === genChatId);
        if (ci === -1)
            return;
        const list = d.chats[ci].msgs || [];
        const mi = list.findIndex(m => m.ts === ts);
        if (mi !== -1) {
            list[mi] = msg;
            d.chats[ci].msgs = list;
            d.chats[ci].updatedAt = Date.now();
            save(d);
        }
    }
    catch { /* non-fatal */ }
}
/* Puter retires and renames image model IDs fairly often — the old
   `nano-banana` alias now throws "Model not found" on every call. Keep an
   ordered list of currently supported IDs so a single stale ID can never
   break generation again. Quality vocabularies differ per provider (OpenAI
   uses low/medium/high, Gemini uses 1K/2K/4K), so each candidate maps the
   app's low/medium/high onto its own tiers. */
const IMAGE_MODELS = [
    { model: 'gpt-image-2.6-flare', quality: { low: 'low', medium: 'medium', high: 'high' } },
    { model: 'gemini-3.1-flash-image', quality: { low: '512', medium: '1K', high: '2K' } },
    { model: 'gemini-3-pro-image', quality: { low: '1K', medium: '2K', high: '4K' } },
];
function imageQualityFor(candidate, quality) {
    return (candidate.quality && candidate.quality[quality]) || candidate.quality.low || 'low';
}
function imageErrorIsRetryable(e) {
    const msg = String((e && e.message) || e || '').toLowerCase();
    /* These fail identically on every model — retrying just wastes credits. */
    return !/moderation|content.filter|prompt_required|insufficient|balance|access_denied|permission/.test(msg);
}
async function generateImage(prompt, opts = {}) {
    if (!navigator.onLine) {
        toast('Image generation needs internet.', 'warn');
        return;
    }
    if (window.__aiRunning)
        return;
    const owner = { account: user, chatId, temporary: tempChat, branch: activeBranch };
    window.__aiRunning = true;
    setBusy(true);
    _userScrolled = false;
    // @ts-ignore legacy classic-script port
    const quality = opts.quality || 'low';
    // @ts-ignore legacy classic-script port
    const label = opts.label || prompt;
    const pending = document.createElement('div');
    pending.className = 'msg ai';
    pending.innerHTML = `<div class="msg-inner"><div class="ai-av"><svg viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg></div><div class="msg-body"><div class="msg-meta"><span class="msg-name">Musa AI</span></div>${buildImageLoader()}</div></div>`;
    $('chat').appendChild(pending);
    scrollBot(true);
    const controller = new AbortController();
    abortRequested = false;
    _stopSignal = () => {
        controller.abort();
        pending.remove();
        window.__aiRunning = false;
        _stopSignal = null;
        setBusy(false);
        toast('Image generation stopped');
    };
    try {
        /* Try each supported model in turn. A retired/unavailable ID (or a
           transient upstream failure) advances to the next candidate; genuine
           prompt/balance errors are rethrown so the user sees the real cause. */
        let dataUrl = '';
        const aiConfig = getAIConfig();
        if (aiConfigured() && aiConfig.provider === 'nvidia') {
            if (opts.inputImage) {
                throw new Error('NVIDIA FLUX.1 Schnell supports text-to-image only here; image variations and upscaling still use Puter.');
            }
            dataUrl = await generateNvidiaImage(prompt, controller.signal);
        }
        else {
            let imgEl = null, lastErr = null;
            for (const candidate of IMAGE_MODELS) {
                const req = { model: candidate.model, quality: imageQualityFor(candidate, quality) };
                // @ts-ignore legacy classic-script port
                if (opts.inputImage)
                    req.input_image = opts.inputImage;
                try {
                    imgEl = await puter.ai.txt2img(prompt, req);
                    break;
                }
                catch (e) {
                    if (controller.signal.aborted)
                        return;
                    lastErr = e;
                    if (!imageErrorIsRetryable(e))
                        throw e;
                    devLog('Image model ' + candidate.model + ' unavailable — trying fallback', 'warn');
                }
            }
            if (!imgEl)
                throw lastErr || new Error('no image model available');
            dataUrl = imgEl?.src || '';
        }
        if (controller.signal.aborted)
            return;
        if (user !== owner.account || chatId !== owner.chatId || tempChat !== owner.temporary || activeBranch !== owner.branch) {
            pending.remove();
            return;
        }
        if (!dataUrl)
            throw new Error('no image was returned');
        /* Paint instantly from the in-memory data URL, then persist to cloud in
           the background and swap the stored reference to a lightweight signed
           URL. This removes the long wait before the image appears. */
        const alt = String(label).replace(/[[\]()]/g, ' ').trim().slice(0, 80) || 'Generated image';
        const image = { url: dataUrl, prompt, label, alt, pending: true };
        // @ts-ignore legacy classic-script port
        if (opts.kind)
            image.kind = opts.kind;
        // @ts-ignore legacy classic-script port
        if (opts.inputImage) {
            image.input = opts.inputImage;
            image.quality = quality;
        }
        const ts = new Date().toISOString();
        const msg = { role: 'ai', text: `![${alt}](${dataUrl})\n\n*"${label}"*`, image, tone: 'default', ts, model: selectedModel };
        const genChatId = chatId;
        chatMsgs.push(msg);
        pending.remove();
        renderMsg(msg.text, 'ai', false, null, null, chatMsgs.length - 1, false, ts, selectedModel, image);
        /* Smooth reveal: blur/scale the freshly generated card into place. */
        requestAnimationFrame(() => {
            const card = $('chat').querySelector('.msg.ai:last-child .gen-image');
            if (card)
                card.classList.add('gen-reveal');
        });
        trackUsage(prompt.length, 0);
        toast('Image ready!', 'ok');
        /* Suggest what to do with the image next — variations, edits, styles. */
        addImageFollowups(label || prompt, ts, genChatId).catch(() => { });
        if (owner.temporary) {
            image.pending = false;
            return;
        }
        persistGeneratedImage(dataUrl, owner.account).then(result => {
            if (!result || user !== owner.account)
                return;
            const { id, url } = result;
            image.url = url;
            image.pending = false;
            msg.text = `![${alt}](${url})\n\n*"${label}"*`;
            addToGallery({ id, prompt: label, url, ts: Date.now() });
            patchStoredImageMessage(genChatId, ts, msg);
        }).catch(() => {
            if (user === owner.account)
                patchStoredImageMessage(genChatId, ts, msg);
        });
    }
    catch (e) {
        pending.remove();
        const msg = (e && e.message) || 'unknown error';
        if (controller.signal.aborted)
            return;
        devLog('Image generation failed: ' + msg, 'err');
        renderMsg('Image generation failed: ' + msg, 'ai', false);
    }
    finally {
        // Intentional: the Stop handler already reset busy state for an aborted run.
        /* eslint-disable no-unsafe-finally */
        if (controller.signal.aborted)
            return;
        /* eslint-enable no-unsafe-finally */
        _stopSignal = null;
        window.__aiRunning = false;
        setBusy(false);
        if (tempChat)
            refreshHistory();
    }
}
/* Follow-up chips for a freshly generated image — variations, edits, styles.
   Shares the chip UI with text follow-ups but asks image-forward questions. */
async function addImageFollowups(desc, msgTs = null, ownerChatId = null) {
    if (!getSetting('followups', true))
        return;
    try {
        const res = await aiChat([
            { role: 'system', content: 'The user just generated the image described below. Suggest 3 short follow-up actions they might want next: variations, edits, style changes, or scenes to extend it. Return ONLY a JSON array of 3 strings. No markdown, no preamble.' },
            { role: 'user', content: (desc || '').substring(0, 400) }
        ], { model: UTILITY_MODEL });
        let raw = '';
        if (typeof res === 'string')
            raw = res;
        else if (res?.message?.content)
            raw = Array.isArray(res.message.content) ? res.message.content[0].text : res.message.content;
        else if (res?.text)
            raw = res.text;
        const suggestions = parseFollowupJson(raw);
        if (!suggestions)
            return;
        const lastAi = findFollowupTarget(msgTs, ownerChatId);
        renderFollowups({ kind: 'image', suggestions, lastAi, ownerChatId });
    }
    catch (e) {
        devLog('Image followup gen failed: ' + e.message, 'err');
    }
}
/* ════════════════════════════════════════
   DOCUMENT GENERATION — PDF / DOCX / ODT
   The preferred model output is a [DOCUMENT]…[CONTENT]…[END DOCUMENT] block,
   but models often ignore it and just write the document body. When the user
   asked for a document we package that reply into a real file ourselves, and
   accept a cut-off marker too, so a file is always produced.
   ════════════════════════════════════════ */
function normalizeDocType(value) {
    const v = String(value || '').toLowerCase();
    if (/odt|odf|open.?office|libre/.test(v))
        return 'odt';
    if (/pdf/.test(v))
        return 'pdf';
    return 'word';
}
function cleanDocText(text) {
    return String(text || '').trim()
        .replace(/^```(?:markdown|md)?\s*$/im, '')
        .replace(/^```\s*$/m, '')
        .trim();
}
/* Accept the full marker, a stream that stopped after [CONTENT], or a header
   with no body at all (which is not a document yet). */
function parseDocBlock(text) {
    const src = String(text || '');
    const full = /\[DOCUMENT\]\s*([\s\S]*?)\[CONTENT\]\s*([\s\S]*?)\[END\s*DOCUMENT\]/i.exec(src);
    const partial = full ? null : /\[DOCUMENT\]\s*([\s\S]*?)\[CONTENT\]\s*([\s\S]*)$/i.exec(src);
    if (!full && !partial)
        return null;
    const head = (full || partial)[1] || '';
    const content = cleanDocText((full || partial)[2]);
    if (!content)
        return null;
    const type = /type\s*[:=]\s*([a-z0-9]+)/i.exec(head);
    const ttl = /title\s*[:=]\s*([^\n\r]+)/i.exec(head);
    return {
        type: normalizeDocType(type ? type[1] : 'pdf'),
        title: cleanDocTitle(ttl ? ttl[1] : '') || 'Document',
        content
    };
}
/* Does this user turn actually ask for a downloadable document? */
function documentIntent(prompt) {
    const p = String(prompt || '').toLowerCase();
    if (!p.trim())
        return null;
    const fmt = /\b(?:as|in|to)\s+(?:an?\s+)?(pdf|docx?|odt|odf|word(?:\s+document)?|openoffice)\b/.exec(p)
        || /\b(pdf|docx?|odt|odf|word\s+document|openoffice)\s+(?:file|document|version)\b/.exec(p);
    const noun = /\b(report|essay|article|letter|memo|proposal|resume|cv|summary|outline|notes|document|doc|manual|guide|brochure|script|story|poem|assignment|thesis|write[- ]?up|specification|spec|contract|invoice|plan|list)\b/.exec(p);
    const verb = /\b(write|create|generate|make|draft|prepare|produce|export|save|build|compose|give me|make me)\b/.test(p);
    if (!fmt && !(verb && noun))
        return null;
    /* "create a word document…" has no "as/in/to" prefix but still names the
       format — honour it instead of defaulting to PDF. */
    const direct = /\b(pdf|docx?|odt|odf|word(?:\s+document)?|openoffice)\b/.exec(p);
    return { type: normalizeDocType(fmt ? fmt[1] : direct ? direct[0] : 'pdf') };
}
function cleanDocTitle(value) {
    return String(value || '')
        .replace(/^[\s"'*_#]+|[\s"'*_#]+$/g, '')
        .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
}
function inferDocTitle(prompt, content) {
    const heading = /^\s*#{1,3}\s+(.+?)\s*#*\s*$/m.exec(String(content || ''));
    if (heading && cleanDocTitle(heading[1]).length > 2)
        return cleanDocTitle(heading[1]);
    const p = String(prompt || '').trim()
        .replace(/^(?:please\s+)?(?:can|could|would)\s+you\s+/i, '')
        .replace(/^(?:please\s+)?(?:write|create|generate|make|draft|prepare|produce|export|save|build|compose|give me|make me)\s+(?:me\s+)?(?:an?\s+|the\s+)?/i, '')
        .replace(/\b(?:as|in|to)\s+(?:an?\s+)?(?:pdf|docx?|odt|odf|word(?:\s+document)?|openoffice)\b.*$/i, '')
        .replace(/\b(?:pdf|docx?|odt|odf|word|openoffice)\s+(?:file|document)\b.*$/i, '')
        .replace(/[.!?]+\s*$/, '')
        .trim();
    return cleanDocTitle(p) || 'Document';
}
/* Wrap a marker-less model reply into the same descriptor the card expects. */
function makeDocFromReply(prompt, reply) {
    const intent = documentIntent(prompt);
    if (!intent)
        return null;
    let content = cleanDocText(reply);
    if (content.length < 30)
        return null;
    /* Skip a conversational "Sure, here's your report:" lead-in when a real
       heading follows — the heading reads better as the document's opening. */
    const heading = content.search(/^#{1,3}\s+\S/m);
    if (heading > 0 && heading < 240)
        content = content.slice(heading).trim();
    return { type: intent.type, title: inferDocTitle(prompt, content), content };
}
/* Fallback for a document stream that got cut off mid-marker: strip the
   wrapper lines so the user never sees raw [DOCUMENT]/[CONTENT]/[END
   DOCUMENT] text — just the partial document body. */
function cleanPartialDoc(text) {
    const i = text.search(/\[CONTENT\]/i);
    if (i >= 0) {
        const head = text.slice(0, i)
            .replace(/^\s*\[DOCUMENT\]\s*$/gim, '')
            .replace(/^\s*(type|title)\s*[:=]\s*[^\n\r]*$/gim, '')
            .trim();
        const body = text.slice(i)
            .replace(/^\s*\[CONTENT\]\s*$/gim, '')
            .replace(/\s*\[END\s*DOCUMENT\]\s*$/i, '');
        return (head ? head + '\n\n' : '') + body;
    }
    return text
        .replace(/^\s*\[DOCUMENT\]\s*$/gim, '')
        .replace(/^\s*(type|title)\s*[:=]\s*[^\n\r]*$/gim, '')
        .replace(/\s*\[END\s*DOCUMENT\]\s*$/i, '')
        .trim();
}
const ICON_DOC_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8m-8 4h6"/></svg>';
const ICON_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
document.addEventListener('click', event => {
    if (!(event.target instanceof Element))
        return;
    const target = event.target;
    document.querySelectorAll('.action-disclosure[open]').forEach(menu => {
        if (!menu.contains(target) || target.closest('.action-disclosure-items button')) {
            if (menu.contains(target))
                menu.querySelector('summary').focus();
            menu.open = false;
        }
    });
}, true);
document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !(event.target instanceof Element))
        return;
    const menu = event.target.closest('.action-disclosure[open]');
    if (!menu)
        return;
    menu.open = false;
    menu.querySelector('summary').focus();
    event.stopPropagation();
    event.preventDefault();
}, true);
function buildDocCard(d) {
    const type = normalizeDocType(d.type);
    const labels = { pdf: 'PDF', word: 'Word', odt: 'ODT' };
    const words = d.content.trim().split(/\s+/).filter(Boolean).length;
    const otherFormats = Object.keys(labels).filter(format => format !== type);
    return `<section class="doc-card render-output" aria-label="${esc(d.title)}">
    <div class="render-output-head">
      <span class="doc-badge ${type} render-output-icon" aria-hidden="true">${ICON_DOC_FILE}</span>
      <div class="doc-meta render-output-heading">
        <strong class="doc-title">${esc(d.title)}</strong>
        <span class="doc-sub">${labels[type]} document · ${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}</span>
      </div>
    </div>
    <details class="doc-preview">
      <summary><span>Preview document</span>${ICON_CHEVRON}</summary>
      <div class="doc-preview-stage"><div class="doc-preview-body" tabindex="0" role="region" aria-label="Document content">${renderMarkdown(d.content)}</div></div>
    </details>
    <div class="doc-actions render-output-actions" role="group" aria-label="Download document">
      <button type="button" class="doc-btn ${type} primary render-primary" data-k="${type}">${ICON_DOWNLOAD}Download ${labels[type]}</button>
      <details class="action-disclosure doc-formats">
        <summary class="doc-format-toggle">Formats ${ICON_CHEVRON}</summary>
        <div class="action-disclosure-items">${otherFormats.map(format => `<button type="button" class="doc-btn ${format}" data-k="${format}">Download ${labels[format]}</button>`).join('')}</div>
      </details>
    </div>
  </section>`;
}
function wireDocCard(host, d) {
    host.querySelectorAll('.doc-btn').forEach(b => {
        b.onclick = () => {
            if (b.dataset.k === 'pdf')
                downloadPdfDoc(d.title, d.content);
            else if (b.dataset.k === 'odt')
                downloadOdtDoc(d.title, d.content);
            else
                downloadWordDoc(d.title, d.content);
        };
    });
    const preview = host.querySelector('.doc-preview-body');
    if (preview)
        applyCode(preview);
}
function dlsanitize(name, ext) {
    const clean = (name || '').replace(/[\\/:*?"<>|#%{}\[\]`"'&!]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80);
    return (clean || 'document') + ext;
}
/* Real DOCX / PDF / ODT generation lives in 17-doc-export.ts (ZIP/OOXML, ODF
   and a self-contained PDF writer). The buttons in this fragment call it. */
/* ════════════════════════════════════════
   PWA INSTALL
   The service worker (sw.js) makes the app installable; this surfaces a
   menu entry when the browser offers an install prompt (Chromium), with an
   iOS/menu hint as a fallback.
   ════════════════════════════════════════ */
let _installEvt = null;
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    _installEvt = e;
    const b = $('sbInstallBtn');
    if (b)
        b.style.display = 'flex';
    const m = $('moreInstallBtn');
    if (m)
        m.style.display = 'flex';
    syncMorePageCards();
});
window.addEventListener('appinstalled', () => {
    _installEvt = null;
    const b = $('sbInstallBtn');
    if (b)
        b.style.display = 'none';
    const m = $('moreInstallBtn');
    if (m)
        m.style.display = 'none';
    syncMorePageCards();
    toast('Musa AI installed!', 'ok');
});
$('sbInstallBtn').onclick = async () => {
    closeSb();
    if (_installEvt) {
        _installEvt.prompt();
        try {
            await _installEvt.userChoice;
        }
        catch { /* dismissed */ }
        _installEvt = null;
        const sb = $('sbInstallBtn');
        if (sb)
            sb.style.display = 'none';
        const mi = $('moreInstallBtn');
        if (mi)
            mi.style.display = 'none';
        syncMorePageCards();
    }
    else {
        toast('Open your browser menu, then "Add to Home screen"', 'ok');
    }
};
/* ════════════════════════════════════════
   CODE BLOCKS
   ════════════════════════════════════════ */
function typesetMath(container) {
    if (!container)
        return;
    /* Avoid loading KaTeX for messages with no maths at all. */
    if (!/\$|\\\(|\\\[/.test(container.textContent || ''))
        return;
    const run = () => {
        if (typeof window.renderMathInElement !== 'function')
            return;
        try {
            renderMathInElement(container, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '\\[', right: '\\]', display: true },
                    { left: '$', right: '$', display: false },
                    { left: '\\(', right: '\\)', display: false },
                ],
                ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
                throwOnError: false,
            });
        }
        catch { /* leave raw text if KaTeX fails */ }
    };
    if (typeof window.renderMathInElement === 'function') {
        run();
        return;
    }
    ensureKaTeX().then(run).catch(() => { });
}
function tableCsv(table) {
    return Array.from(table.rows, row => Array.from(row.cells, cell => {
        let value = cell.textContent.trim();
        // Treat spreadsheet formulas from model output as text.
        if (/^[=+@-]/.test(value) && !/^-\d+(?:\.\d+)?$/.test(value))
            value = "'" + value;
        return '"' + value.replace(/"/g, '""') + '"';
    }).join(',')).join('\r\n');
}
function applyCode(container) {
    container.querySelectorAll('table:not([data-exportable])').forEach((table) => {
        table.dataset.exportable = 'true';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'utility-pill table-download';
        save.textContent = 'Download CSV';
        save.onclick = () => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob(['\uFEFF', tableCsv(table)], { type: 'text/csv;charset=utf-8' }));
            link.download = 'musa-table.csv';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        };
        table.after(save);
    });
    container.querySelectorAll('pre').forEach(pre => {
        if (pre.querySelector('.code-hdr'))
            return;
        const code = pre.querySelector('code');
        if (!code)
            return;
        /* Mermaid blocks are turned into live diagrams by renderMermaid() */
        if (/\blanguage-mermaid\b|\blang-mermaid\b/.test(code.className))
            return;
        const raw = code.textContent;
        const lm = code.className.match(/language-(\w+)/);
        const lang = lm ? lm[1] : 'text';
        // Auto-detecting against every language on large plain-text blocks stalls history.
        if (window.hljs && lm && raw.length <= 50000 && hljs.getLanguage?.(lang))
            hljs.highlightElement(code);
        const hdr = window.musaUiElement?.('header', 'code-hdr') || document.createElement('div');
        hdr.className = 'code-hdr';
        const runnable = ['javascript', 'js', 'html'].includes(lang.toLowerCase());
        const previewable = ['javascript', 'js', 'html', 'css'].includes(lang.toLowerCase());
        hdr.innerHTML = `
      <span class="code-hdr-lang">${esc(lang)}</span>
      <div class="code-acts">
        ${previewable ? `<button class="code-act cb-preview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg> Preview</button>` : ''}
        ${runnable ? `<button class="code-act cb-run"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="7 5 19 12 7 19"/></svg> Run</button>` : ''}
        <button class="code-act cb-copy">Copy</button>
        <button type="button" class="code-act cb-wrap">Wrap lines</button>
        <button class="code-act cb-dl"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Save</button>
      </div>`;
        if (window.musaUiElement) {
            const original = hdr.querySelector('.code-hdr-lang');
            const badge = window.musaUiElement('badge', 'code-hdr-lang', { variant: 'outline' });
            original.replaceWith(badge);
            const actions = hdr.querySelector('.code-acts');
            const group = window.musaUiElement('buttonGroup', 'code-acts');
            for (const old of Array.from(actions.querySelectorAll('button'))) {
                const b = window.musaUiElement('button', old.className, { type: 'button', variant: 'ghost' });
                b.classList.add(...Array.from(old.classList));
                b.append(...Array.from(old.childNodes));
                group.append(b);
            }
            actions.replaceWith(group);
        }
        const count = raw.replace(/\r?\n$/, '').split(/\r?\n/).length;
        hdr.querySelector('.code-hdr-lang').textContent = lang + ' · ' + count + (count === 1 ? ' line' : ' lines');
        const collapse = window.musaUiElement?.('button', 'code-act cb-collapse', { type: 'button' }) || document.createElement('button');
        collapse.classList.add('code-act', 'cb-collapse');
        collapse.textContent = 'Collapse';
        collapse.setAttribute('aria-expanded', 'true');
        collapse.onclick = () => { code.hidden = !code.hidden; pre.classList.toggle('code-collapsed', code.hidden); collapse.textContent = code.hidden ? 'Expand' : 'Collapse'; collapse.setAttribute('aria-expanded', String(!code.hidden)); };
        collapse.setAttribute('type', 'button');
        const actions = hdr.querySelector('.code-acts');
        actions.querySelectorAll('button').forEach(button => { button.type = 'button'; });
        const more = document.createElement('details');
        more.className = 'action-disclosure code-options';
        more.innerHTML = '<summary class="code-act" aria-label="More code actions">More</summary><div class="action-disclosure-items"></div>';
        more.querySelector('.action-disclosure-items').append(...actions.querySelectorAll('.cb-run, .cb-wrap, .cb-dl'), collapse);
        actions.append(more);
        pre.insertBefore(hdr, pre.firstChild);
        const wrap = hdr.querySelector('.cb-wrap');
        wrap.setAttribute('aria-pressed', 'false');
        wrap.onclick = () => {
            const enabled = pre.classList.toggle('code-wrapped');
            wrap.setAttribute('aria-pressed', String(enabled));
            if (enabled)
                code.scrollLeft = 0;
        };
        const prevBtn = hdr.querySelector('.cb-preview');
        if (prevBtn)
            prevBtn.onclick = () => openArtifact(raw, lang);
        hdr.querySelector('.cb-copy').onclick = async () => { try {
            await navigator.clipboard.writeText(raw);
            toast('Copied!', 'ok');
        }
        catch {
            toast('Could not copy code', 'err');
        } };
        hdr.querySelector('.cb-dl').onclick = () => {
            const extMap = { javascript: 'js', js: 'js', html: 'html', python: 'py', css: 'css', typescript: 'ts', ts: 'ts', rust: 'rs', go: 'go', c: 'c', cpp: 'cpp', bash: 'sh', shell: 'sh' };
            const ext = extMap[lang.toLowerCase()] || 'txt';
            const a = document.createElement('a');
            const url = URL.createObjectURL(new Blob([raw], { type: 'text/plain' }));
            a.href = url;
            a.download = `code.${ext}`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast('Saved!', 'ok');
        };
        const runBtn = hdr.querySelector('.cb-run');
        if (runBtn)
            runBtn.onclick = () => {
                /* NEVER open generated code as a top-level blob URL: blob: inherits this
                   app's origin (localStorage holds chats + the custom API key). The
                   artifact panel is a sandboxed iframe with an opaque origin. */
                try {
                    openArtifact(raw, lang);
                }
                catch {
                    toast('Failed to run code', 'err');
                }
            };
    });
    renderMermaid(container);
    typesetMath(container);
}
/* ════════════════════════════════════════
   ARTIFACT PREVIEW PANEL
   Renders a code block (HTML/CSS/JS) live in a sandboxed side panel.
   ════════════════════════════════════════ */
let _artifactDoc = '';
function artifactDocument(code, lang) {
    const l = String(lang || '').toLowerCase();
    if (l === 'html')
        return code;
    if (l === 'css') {
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${code}</style></head><body><h1>Heading</h1><p>Paragraph text with a <a href="#">link</a> and <strong>bold</strong>.</p><button>Button</button><ul><li>Item one</li><li>Item two</li></ul></body></html>`;
    }
    const safe = String(code).replace(/<\/script>/gi, '<\\/script>');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,-apple-system,sans-serif;padding:16px;color:#111}</style></head><body><div id="app"></div><script>${safe}<\/script></body></html>`;
}
let _artifactCode = '', _artifactLang = 'html', _artifactTab = 'preview', _artifactViewport = 'responsive';
let _artifactRevision = 0, _artifactLoadTimer;
function setArtifactTab(tab) {
    _artifactTab = tab === 'source' ? 'source' : 'preview';
    $('artifactStage').hidden = _artifactTab !== 'preview';
    $('artifactSource').hidden = _artifactTab !== 'source';
    $('artifactTabs').querySelectorAll('[data-art-tab]').forEach(b => { const on = b.dataset.artTab === _artifactTab; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    $('artifactDevices').hidden = _artifactTab === 'source';
}
function setArtifactViewport(viewport) {
    _artifactViewport = ['mobile', 'tablet'].includes(viewport) ? viewport : 'responsive';
    $('artifactStage').dataset.viewport = _artifactViewport;
    $('artifactDevices').querySelectorAll('[data-viewport]').forEach(b => { const on = b.dataset.viewport === _artifactViewport; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
}
function reloadArtifact() {
    if (!_artifactDoc || !$('artifactPanel').classList.contains('on'))
        return;
    const rev = ++_artifactRevision;
    clearTimeout(_artifactLoadTimer);
    $('artifactLoading').hidden = false;
    $('artifactStatus').textContent = 'Loading preview…';
    const frame = $('artifactFrame');
    frame.onload = () => { if (rev !== _artifactRevision)
        return; clearTimeout(_artifactLoadTimer); $('artifactLoading').hidden = true; $('artifactStatus').textContent = 'Sandboxed preview'; };
    frame.srcdoc = _artifactDoc;
    _artifactLoadTimer = setTimeout(() => { if (rev === _artifactRevision) {
        $('artifactLoading').hidden = true;
        $('artifactStatus').textContent = 'Preview may still be loading';
    } }, 10000);
}
function openArtifact(code, lang) {
    _artifactCode = String(code);
    _artifactLang = String(lang || 'html').toLowerCase();
    _artifactDoc = artifactDocument(code, lang);
    const panel = $('artifactPanel');
    panel.classList.add('on');
    panel.inert = false;
    panel.setAttribute('aria-hidden', 'false');
    $('artifactLanguage').textContent = _artifactLang.toUpperCase();
    $('artifactSource').querySelector('code').textContent = _artifactCode;
    setArtifactTab('preview');
    setArtifactViewport('responsive');
    reloadArtifact();
    $('artifactClose').focus();
}
function closeArtifact() {
    ++_artifactRevision;
    clearTimeout(_artifactLoadTimer);
    const panel = $('artifactPanel');
    panel.classList.remove('on', 'wide');
    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    $('artifactFrame').onload = null;
    $('artifactFrame').srcdoc = '';
    $('artifactLoading').hidden = true;
    $('artifactOpen').setAttribute('aria-pressed', 'false');
}
function initArtifactControls() {
    const panel = $('artifactPanel');
    if (window.musaUiElement) {
        panel.querySelectorAll('button').forEach(old => {
            const attrs = { type: 'button', variant: 'ghost' };
            for (const attr of Array.from(old.attributes))
                if (attr.name !== 'class' && attr.name !== 'style')
                    attrs[attr.name] = attr.value;
            const next = window.musaUiElement('button', old.className, attrs);
            next.append(...Array.from(old.childNodes));
            old.replaceWith(next);
        });
    }
    $('artifactClose').onclick = closeArtifact;
    $('artifactRefresh').onclick = reloadArtifact;
    $('artifactOpen').onclick = () => { const on = panel.classList.toggle('wide'); $('artifactOpen').setAttribute('aria-pressed', String(on)); $('artifactOpen').title = on ? 'Restore preview' : 'Expand preview'; $('artifactOpen').setAttribute('aria-label', $('artifactOpen').title); };
    $('artifactTabs').querySelectorAll('[data-art-tab]').forEach(b => b.onclick = () => setArtifactTab(b.dataset.artTab));
    $('artifactDevices').querySelectorAll('[data-viewport]').forEach(b => b.onclick = () => setArtifactViewport(b.dataset.viewport));
    $('artifactCopy').onclick = async () => { try {
        await navigator.clipboard.writeText(_artifactCode);
        toast('Copied code', 'ok');
    }
    catch {
        toast('Could not copy code', 'err');
    } };
    $('artifactDownload').onclick = () => { const ext = ({ html: 'html', css: 'css', javascript: 'js', js: 'js' })[_artifactLang] || 'txt'; const url = URL.createObjectURL(new Blob([_artifactCode], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = 'musa-artifact.' + ext; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
}
initArtifactControls();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('artifactPanel').classList.contains('on'))
    closeArtifact(); });
/* ════════════════════════════════════════
   MERMAID DIAGRAMS
   ```mermaid fenced blocks are swapped for rendered SVG. Diagrams are
   re-rendered when the theme changes so they always match the UI.
   ════════════════════════════════════════ */
let _mermaidLoading = null;
function ensureMermaid() {
    if (window.mermaid)
        return Promise.resolve(true);
    if (_mermaidLoading)
        return _mermaidLoading;
    _mermaidLoading = loadScriptOnce('./vendor/mermaid/mermaid.min.js')
        .then(() => !!window.mermaid)
        .catch(e => {
        devLog('Mermaid load failed: ' + (e && e.message || e), 'warn');
        _mermaidLoading = null; // allow a retry on the next diagram
        return false;
    });
    return _mermaidLoading;
}
function initMermaid() {
    if (!window.mermaid)
        return false;
    const dark = document.body.getAttribute('data-theme') !== 'light';
    const theme = getComputedStyle(document.body);
    const color = (name, fallback) => {
        const value = theme.getPropertyValue(name).trim();
        return /^#[\da-f]{6}$/i.test(value) ? value : fallback;
    };
    const stage = color('--bg-0', dark ? '#000000' : '#faf7f0');
    const surface = color('--bg-1', dark ? '#211e18' : '#fffdf7');
    const ink = color('--text-0', dark ? '#faf1e1' : '#2b241b');
    const accent = color('--accent', dark ? '#efdfbd' : '#754f28');
    try {
        mermaid.initialize({
            startOnLoad: false, securityLevel: 'strict', htmlLabels: false,
            theme: 'base', fontFamily: 'Inter, system-ui, sans-serif',
            themeVariables: {
                darkMode: dark, background: stage,
                primaryColor: surface,
                primaryTextColor: ink,
                primaryBorderColor: accent, lineColor: color('--text-2', dark ? '#b8aa94' : '#675b49'),
                secondaryColor: color('--bg-2', surface),
                tertiaryColor: color('--bg-3', surface),
                textColor: ink,
                edgeLabelBackground: stage,
                fontSize: '15px',
            },
            flowchart: { htmlLabels: false, curve: 'basis', nodeSpacing: 42, rankSpacing: 56, padding: 15, useMaxWidth: false },
            sequence: { useMaxWidth: false, wrap: true },
            secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'htmlLabels', 'flowchart', 'theme', 'themeVariables'],
            maxTextSize: 24000, maxEdges: 150,
        });
        return true;
    }
    catch (e) {
        devLog('Mermaid init failed: ' + e.message, 'warn');
        return false;
    }
}
function diagramSource(src) {
    // Model-authored configuration must not override renderer safety or labels.
    return src.replace(/^\s*---\s*\n[\s\S]*?\n---\s*\n/, '').replace(/%%\{[\s\S]*?\}%%/g, '').trim();
}
function diagramElement(name, tag, className) {
    const el = window.musaUiElement?.(name, className) || document.createElement(tag);
    el.className = className;
    return el;
}
function diagramSvg(svg) {
    // Some diagram families still emit HTML labels. Convert only their plain
    // text to native SVG before applying the existing SVG-only sanitizer.
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (doc.querySelector('parsererror'))
        throw new Error('Invalid diagram SVG');
    const ns = 'http://www.w3.org/2000/svg';
    for (const foreign of Array.from(doc.querySelectorAll('foreignObject'))) {
        const label = foreign.textContent?.trim();
        if (!label) {
            foreign.remove();
            continue;
        }
        const text = doc.createElementNS(ns, 'text');
        const number = (key) => Number.parseFloat(foreign.getAttribute(key) || '0') || 0;
        text.setAttribute('x', String(number('x') + number('width') / 2));
        text.setAttribute('y', String(number('y') + number('height') / 2));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        text.setAttribute('class', 'musa-diagram-native-label');
        text.setAttribute('fill', document.body.dataset.theme === 'light' ? '#182b29' : '#edf7f5');
        text.setAttribute('font-size', '14');
        text.textContent = label;
        foreign.replaceWith(text);
    }
    return sanitizeSvg(new XMLSerializer().serializeToString(doc.documentElement));
}
function diagramDimensions(graphic) {
    const view = graphic.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    const width = view?.[2] || 500, height = view?.[3] || 300;
    const labels = graphic.querySelectorAll('text').length;
    return { width, height, labels, complex: width > 850 || height > 700 || labels > 14 };
}
function expandDiagramBounds(graphic) {
    // Mermaid measures before the SVG enters chat. Account for labels whose
    // rendered font metrics make them extend past the original viewBox.
    const bounds = graphic.getBBox?.();
    const view = graphic.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    if (!bounds?.width || !bounds.height || view?.length !== 4)
        return;
    const [x, y, width, height] = view;
    const left = Math.min(x, bounds.x - 10);
    const top = Math.min(y, bounds.y - 10);
    const right = Math.max(x + width, bounds.x + bounds.width + 10);
    const bottom = Math.max(y + height, bounds.y + bounds.height + 10);
    graphic.setAttribute('viewBox', [left, top, right - left, bottom - top].join(' '));
}
function previewCanvasSize(graphic) {
    const { width, height } = diagramDimensions(graphic);
    graphic.style.width = Math.min(width, 580, 250 * width / height) + 'px';
    graphic.style.height = 'auto';
    graphic.style.maxWidth = '100%';
    graphic.style.aspectRatio = width + ' / ' + height;
}
function makeDiagramCard(src, svg) {
    const wrap = diagramElement('card', 'div', 'mermaid-diagram render-output');
    wrap.dataset.src = src;
    const header = document.createElement('div');
    header.className = 'render-output-head';
    const title = document.createElement('strong');
    const kind = diagramSource(src).split(/\s+/)[0];
    title.textContent = ({ flowchart: 'Flowchart', graph: 'Flowchart', sequenceDiagram: 'Sequence diagram', mindmap: 'Mind map', timeline: 'Timeline', classDiagram: 'Class diagram', erDiagram: 'Database diagram', stateDiagram: 'State diagram', gantt: 'Gantt chart' })[kind] || 'Diagram';
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'diagram-preview';
    preview.setAttribute('aria-label', 'Open diagram viewer');
    // The preview and viewer use the same sanitized, scalable vector content.
    // Move the live SVG rather than cloning it (duplicate SVG IDs break markers).
    const canvas = diagramElement('content', 'div', 'diagram-canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Diagram canvas, scroll to explore');
    canvas.innerHTML = diagramSvg(svg);
    const graphic = canvas.querySelector('svg');
    if (!graphic)
        throw new Error('Missing diagram SVG');
    const dimensions = diagramDimensions(graphic);
    previewCanvasSize(graphic);
    wrap.dataset.complex = String(dimensions.complex);
    graphic.setAttribute('aria-hidden', 'true');
    const expandHint = document.createElement('span');
    expandHint.className = 'diagram-expand-hint';
    expandHint.textContent = 'Open diagram';
    const meta = document.createElement('span');
    meta.className = 'diagram-preview-meta';
    meta.textContent = dimensions.complex ? 'Open to read at full size' : 'Mermaid · SVG';
    const previewCanvas = document.createElement('span');
    previewCanvas.className = 'diagram-preview-canvas';
    previewCanvas.append(graphic);
    preview.append(previewCanvas, expandHint);
    const source = document.createElement('pre');
    source.className = 'diagram-source';
    source.hidden = true;
    source.textContent = src;
    const viewer = document.createElement('div');
    viewer.className = 'diagram-viewer-body';
    const tools = diagramElement('buttonGroup', 'div', 'diagram-tools');
    tools.setAttribute('aria-label', 'Diagram controls');
    const zoomLabel = document.createElement('span');
    zoomLabel.className = 'diagram-zoom';
    zoomLabel.setAttribute('aria-live', 'polite');
    let zoom = 100, fit = false;
    let resizeObserver;
    function updateZoom() {
        const current = canvas.querySelector('svg');
        if (!current)
            return;
        const { width, height } = diagramDimensions(current);
        const scale = fit && canvas.clientWidth > 32 && canvas.clientHeight > 32
            ? Math.min(1, (canvas.clientWidth - 32) / width, (canvas.clientHeight - 32) / height)
            : zoom / 100;
        if (fit)
            zoom = Math.round(scale * 100);
        current.style.width = Math.round(width * scale) + 'px';
        current.style.maxWidth = 'none';
        current.style.height = 'auto';
        current.setAttribute('role', 'img');
        current.removeAttribute('aria-hidden');
        current.setAttribute('aria-label', 'Generated diagram');
        zoomLabel.textContent = zoom + '%';
    }
    function button(label, action) {
        const b = diagramElement('button', 'button', 'diagram-action');
        b.type = 'button';
        b.textContent = label;
        b.title = label;
        b.onclick = action;
        tools.append(b);
        return b;
    }
    button('−', () => { fit = false; zoom = Math.max(25, zoom - 25); updateZoom(); }).setAttribute('aria-label', 'Zoom out');
    tools.append(zoomLabel);
    button('+', () => { fit = false; zoom = Math.min(400, zoom + 25); updateZoom(); }).setAttribute('aria-label', 'Zoom in');
    button('Fit', () => { fit = true; updateZoom(); });
    button('100%', () => { fit = false; zoom = 100; updateZoom(); });
    const sourceButton = button('Source', () => { source.hidden = !source.hidden; sourceButton.setAttribute('aria-expanded', String(!source.hidden)); });
    sourceButton.setAttribute('aria-expanded', 'false');
    const saveSvg = () => {
        const current = canvas.querySelector('svg') || previewCanvas.querySelector('svg');
        if (!current)
            return;
        const copy = current.cloneNode(true);
        copy.style.removeProperty('width');
        copy.style.removeProperty('max-width');
        copy.style.removeProperty('height');
        const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'musa-diagram.svg';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    button('Save SVG', saveSvg);
    viewer.append(tools, canvas, source);
    let opened = false;
    function closeViewer(restoreFocus = true) {
        if (!opened)
            return;
        opened = false;
        resizeObserver?.disconnect();
        const current = canvas.querySelector('svg');
        if (current) {
            previewCanvasSize(current);
            current.setAttribute('aria-hidden', 'true');
            previewCanvas.append(current);
        }
        if (restoreFocus)
            queueMicrotask(() => preview.focus());
    }
    preview.onclick = () => {
        if (opened)
            return;
        const current = previewCanvas.querySelector('svg');
        if (!current)
            return;
        opened = true;
        canvas.append(current);
        zoom = 100;
        fit = true;
        updateZoom();
        if (window.musaUiOpenDiagram) {
            try {
                window.musaUiOpenDiagram(viewer, title.textContent, closeViewer);
            }
            catch {
                closeViewer();
                return;
            }
        }
        else {
            // Static/offline build: retain an accessible native modal.
            const dialog = document.createElement('dialog');
            dialog.className = 'diagram-native-viewer';
            dialog.setAttribute('aria-label', title.textContent);
            const heading = document.createElement('div');
            heading.className = 'diagram-dialog-heading';
            const label = document.createElement('strong');
            label.textContent = title.textContent;
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'diagram-action';
            close.textContent = 'Close';
            close.onclick = () => dialog.close();
            heading.append(label, close);
            dialog.append(heading, viewer);
            document.body.append(dialog);
            dialog.addEventListener('close', () => {
                preview.focus();
                const dismissals = dialog.getAnimations?.() || [];
                if (!dismissals.length) {
                    closeViewer(false);
                    dialog.remove();
                    return;
                }
                void Promise.allSettled(dismissals.map(animation => animation.finished)).then(() => {
                    closeViewer(false);
                    dialog.remove();
                });
            }, { once: true });
            if (typeof dialog.showModal === 'function')
                dialog.showModal();
            else {
                dialog.setAttribute('open', '');
                close.onclick = () => { closeViewer(); dialog.remove(); };
            }
        }
        updateZoom();
        if (typeof ResizeObserver === 'function') {
            resizeObserver = new ResizeObserver(() => { if (fit)
                updateZoom(); });
            resizeObserver.observe(canvas);
        }
    };
    // Mouse drag pans at native resolution; touchscreen users can scroll normally.
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button !== 0)
            return;
        drag = { x: e.clientX, y: e.clientY, left: canvas.scrollLeft, top: canvas.scrollTop };
        canvas.setPointerCapture?.(e.pointerId);
        canvas.classList.add('panning');
    });
    canvas.addEventListener('pointermove', e => { if (drag) {
        canvas.scrollLeft = drag.left - e.clientX + drag.x;
        canvas.scrollTop = drag.top - e.clientY + drag.y;
    } });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        canvas.addEventListener(event, () => { drag = null; canvas.classList.remove('panning'); });
    const icon = document.createElement('span');
    icon.className = 'render-output-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M10 6h4a3.5 3.5 0 0 1 3.5 3.5V15M6.5 9v5a4 4 0 0 0 4 4H14"/></svg>';
    const info = document.createElement('div');
    info.className = 'render-output-heading';
    info.append(title, meta);
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'diagram-action';
    download.textContent = 'SVG';
    download.setAttribute('aria-label', 'Download SVG');
    download.onclick = saveSvg;
    header.append(icon, info, download);
    wrap.append(header, preview);
    // Keep the original source and active canvas available during theme refresh.
    wrap.diagramCanvas = canvas;
    wrap.diagramPreview = previewCanvas;
    return wrap;
}
async function renderMermaid(container) {
    const codes = container.querySelectorAll('pre > code.language-mermaid, pre > code.lang-mermaid');
    if (!codes.length || !(await ensureMermaid()) || !initMermaid())
        return;
    for (const code of codes) {
        const pre = code.closest('pre');
        if (!pre || !pre.isConnected || pre.dataset.mermaidBusy)
            continue;
        pre.dataset.mermaidBusy = '1';
        const src = code.textContent.trim();
        if (!src) {
            delete pre.dataset.mermaidBusy;
            continue;
        }
        try {
            const { svg } = await mermaid.render('mmd_' + Math.random().toString(36).slice(2, 9), diagramSource(src));
            if (pre.isConnected) {
                const card = makeDiagramCard(src, svg);
                pre.replaceWith(card);
                const preview = card.querySelector('.diagram-preview-canvas svg');
                if (preview) {
                    expandDiagramBounds(preview);
                    previewCanvasSize(preview);
                }
            }
        }
        catch (e) {
            delete pre.dataset.mermaidBusy;
            if (!pre.querySelector('.diagram-error')) {
                const error = diagramElement('alert', 'div', 'diagram-error');
                error.textContent = 'Diagram could not render. The original source is available below.';
                pre.prepend(error);
            }
            devLog('Mermaid render failed: ' + (e && e.message || e), 'warn');
        }
    }
}
async function refreshMermaid() {
    const wraps = document.querySelectorAll('.mermaid-diagram[data-src]');
    if (!wraps.length || !(await ensureMermaid()) || !initMermaid())
        return;
    for (const wrap of wraps) {
        try {
            const { svg } = await mermaid.render('mmd_' + Math.random().toString(36).slice(2, 9), diagramSource(wrap.dataset.src));
            const canvas = (wrap.diagramCanvas?.querySelector('svg') ? wrap.diagramCanvas : wrap.diagramPreview);
            if (canvas) {
                const previous = canvas.querySelector('svg');
                canvas.innerHTML = diagramSvg(svg);
                const graphic = canvas.querySelector('svg');
                if (graphic && previous) {
                    expandDiagramBounds(graphic);
                    graphic.style.width = previous.style.width;
                    graphic.style.maxWidth = previous.style.maxWidth;
                    graphic.setAttribute('role', 'img');
                    graphic.setAttribute('aria-label', 'Generated diagram');
                    if (canvas.classList.contains('diagram-preview-canvas')) {
                        previewCanvasSize(graphic);
                        graphic.setAttribute('aria-hidden', 'true');
                    }
                }
            }
        }
        catch { /* leave the previous render in place */ }
    }
}
