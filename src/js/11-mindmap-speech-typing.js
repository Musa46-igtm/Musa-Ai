/* ════════════════════════════════════════
   MIND MAP RENDERER
   FIX: use addEventListener instead of window.onmousemove to avoid
   overwriting handlers when multiple mind maps are open
   ════════════════════════════════════════ */
function renderMindMap(canvas, concepts) {
    if (!concepts || !concepts.length) {
        concepts = ['No concepts', 'Try again'];
    }
    if (canvas.__mm && canvas.__mm.destroy) {
        try {
            canvas.__mm.destroy();
        }
        catch { }
    }
    const ctx2d = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const wrap = canvas.closest('.mind-map-wrap');
    const PALETTE = ['#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#3b82f6', '#14b8a6'];
    let width = 0, height = 0;
    const offset = { x: 0, y: 0 };
    let zoom = 1, hover = -1, dragging = false, pinchDist = 0, stopped = false, rafId = 0, geo = null, lastDraw = 0;
    const lastPos = { x: 0, y: 0 };
    const startTime = performance.now();
    const ENTER_MS = 850;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const easeOutCubic = p => 1 - Math.pow(1 - p, 3);
    const easeOutBack = p => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
    const isDark = () => document.body.getAttribute('data-theme') !== 'light';
    const hexA = (hex, a) => {
        let h = hex.replace('#', '');
        if (h.length === 3)
            h = h.split('').map(c => c + c).join('');
        const n = parseInt(h, 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    };
    function resize() {
        const rect = canvas.getBoundingClientRect();
        width = rect.width;
        height = rect.height;
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
    }
    /* Text metrics don't depend on time, so geometry/layout is built once. */
    function ensureGeo() {
        if (geo && geo._w === width && geo._h === height)
            return geo;
        const compact = width < 460;
        ctx2d.font = compact ? '500 11px Inter, system-ui' : '500 12px Inter, system-ui';
        const MAX_W = compact ? 94 : 130, LINE_H = compact ? 13 : 14, MAX_LINES = 3;
        const wrapText = (text) => {
            const words = String(text).trim().split(/\s+/);
            const lines = [];
            let cur = '';
            while (words.length && lines.length < MAX_LINES) {
                const w = words.shift();
                if (!w)
                    continue;
                if (ctx2d.measureText((cur ? cur + ' ' : '') + w).width > MAX_W) {
                    if (!cur) {
                        let cut = w.length;
                        while (cut > 1 && ctx2d.measureText(w.slice(0, cut) + '…').width > MAX_W)
                            cut--;
                        lines.push(w.slice(0, cut) + '…');
                        const rest = w.slice(cut);
                        if (rest)
                            words.unshift(rest);
                    }
                    else {
                        lines.push(cur);
                        cur = w;
                    }
                }
                else {
                    cur = cur ? cur + ' ' + w : w;
                }
            }
            if (cur && lines.length < MAX_LINES)
                lines.push(cur);
            if ((cur && lines.length >= MAX_LINES) || words.length) {
                lines[lines.length - 1] = (lines[lines.length - 1] || '') + '…';
            }
            return lines.filter(Boolean);
        };
        const nodes = concepts.map((c, i) => {
            const lines = wrapText(c);
            const tw = Math.max(1, ...lines.map(l => ctx2d.measureText(l).width));
            return { lines, w: Math.ceil(tw) + 24, h: lines.length * LINE_H + 14, LINE_H, color: PALETTE[i % PALETTE.length] };
        });
        const maxWid = Math.max(...nodes.map(n => n.w));
        const maxHgt = Math.max(...nodes.map(n => n.h));
        let radius = Math.min(width, height) * 0.32;
        if (nodes.length > 1) {
            const sinT = Math.sin(Math.PI / nodes.length);
            if (sinT > 1e-6) {
                let radReq = 0;
                for (let i = 0; i < nodes.length; i++) {
                    const j = (i + 1) % nodes.length;
                    radReq = Math.max(radReq, (Math.hypot(nodes[i].w, nodes[i].h) + Math.hypot(nodes[j].w, nodes[j].h)) / (4 * sinT));
                }
                radius = Math.max(radius, radReq);
            }
        }
        const limit = Math.max(40, Math.min(width / 2 - maxWid / 2, height / 2 - maxHgt / 2) - 10);
        radius = Math.min(radius, limit);
        const positions = nodes.map((_, i) => {
            const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
            return { a, x: Math.cos(a) * radius, y: Math.sin(a) * radius };
        });
        geo = { nodes, radius, positions, _w: width, _h: height };
        return geo;
    }
    const fanFor = (i, t) => easeOutBack(clamp((t - i * 0.05) / 0.7, 0, 1));
    function layoutPoint(i, t) {
        const g = ensureGeo();
        const p = g.positions[i];
        const fan = t >= 1 ? 1 : fanFor(i, t);
        return { x: width / 2 + offset.x + p.x * zoom * fan, y: height / 2 + offset.y + p.y * zoom * fan, fan, node: g.nodes[i] };
    }
    function nodeAt(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        const mx = clientX - r.left, my = clientY - r.top;
        const g = ensureGeo();
        for (let i = g.nodes.length - 1; i >= 0; i--) {
            const p = layoutPoint(i, 1);
            const hw = (g.nodes[i].w / 2 + 5) * zoom, hh = (g.nodes[i].h / 2 + 5) * zoom;
            if (Math.abs(mx - p.x) <= hw && Math.abs(my - p.y) <= hh)
                return i;
        }
        return -1;
    }
    function draw() {
        if (stopped)
            return;
        if (width < 2 || height < 2)
            resize();
        const dark = isDark();
        const textColor = dark ? '#ece7dd' : '#232120';
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.clearRect(0, 0, width, height);
        const bg = ctx2d.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, Math.max(width, height) * 0.7);
        bg.addColorStop(0, dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)');
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx2d.fillStyle = bg;
        ctx2d.fillRect(0, 0, width, height);
        const g = ensureGeo();
        const now = performance.now();
        const t = easeOutCubic(clamp((now - startTime) / ENTER_MS, 0, 1));
        const pulse = 1 + Math.sin(now * 0.0035) * 0.12;
        ctx2d.save();
        ctx2d.translate(width / 2 + offset.x, height / 2 + offset.y);
        ctx2d.scale(zoom, zoom);
        /* Curved, coloured edges */
        g.nodes.forEach((nd, i) => {
            const p = g.positions[i];
            const fan = t >= 1 ? 1 : fanFor(i, t);
            if (fan <= 0.001)
                return;
            const ex = p.x * fan, ey = p.y * fan;
            const nx = -ey, ny = ex, nl = Math.hypot(nx, ny) || 1;
            const bow = Math.min(26, nl * 0.13);
            const cx = ex / 2 + (nx / nl) * bow, cy = ey / 2 + (ny / nl) * bow;
            const grad = ctx2d.createLinearGradient(0, 0, ex, ey);
            grad.addColorStop(0, hexA(nd.color, 0.12 * t));
            grad.addColorStop(1, hexA(nd.color, (i === hover ? 0.95 : 0.6) * t));
            ctx2d.beginPath();
            ctx2d.moveTo(0, 0);
            ctx2d.quadraticCurveTo(cx, cy, ex, ey);
            ctx2d.strokeStyle = grad;
            ctx2d.lineWidth = i === hover ? 2.4 : 1.4;
            ctx2d.stroke();
        });
        /* Pulsing hub */
        ctx2d.beginPath();
        ctx2d.arc(0, 0, 15 * pulse, 0, Math.PI * 2);
        ctx2d.fillStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
        ctx2d.fill();
        const hub = ctx2d.createRadialGradient(-3, -3, 1, 0, 0, 10);
        hub.addColorStop(0, dark ? '#ffffff' : '#5a5651');
        hub.addColorStop(1, dark ? '#b9b3a6' : '#2e2c29');
        ctx2d.beginPath();
        ctx2d.arc(0, 0, 9 * pulse, 0, Math.PI * 2);
        ctx2d.fillStyle = hub;
        ctx2d.fill();
        /* Concept nodes */
        g.nodes.forEach((nd, i) => {
            const p = g.positions[i];
            const fan = t >= 1 ? 1 : fanFor(i, t);
            if (fan <= 0.001)
                return;
            const x = p.x * fan, y = p.y * fan;
            const scale = (0.6 + 0.4 * fan) * (i === hover ? 1.07 : 1);
            const w = nd.w * scale, h = nd.h * scale;
            ctx2d.save();
            ctx2d.globalAlpha = Math.min(1, fan * 1.2);
            ctx2d.translate(x, y);
            ctx2d.shadowBlur = i === hover ? 20 : 10;
            ctx2d.shadowColor = hexA(nd.color, i === hover ? 0.55 : 0.28);
            ctx2d.shadowOffsetY = 2;
            ctx2d.beginPath();
            ctx2d.roundRect(-w / 2, -h / 2, w, h, 10);
            const fill = ctx2d.createLinearGradient(0, -h / 2, 0, h / 2);
            if (dark) {
                fill.addColorStop(0, hexA(nd.color, 0.20));
                fill.addColorStop(1, hexA(nd.color, 0.06));
            }
            else {
                fill.addColorStop(0, '#ffffff');
                fill.addColorStop(1, hexA(nd.color, 0.12));
            }
            ctx2d.fillStyle = fill;
            ctx2d.fill();
            ctx2d.shadowBlur = 0;
            ctx2d.shadowOffsetY = 0;
            ctx2d.strokeStyle = hexA(nd.color, i === hover ? 1 : 0.75);
            ctx2d.lineWidth = i === hover ? 2 : 1.4;
            ctx2d.stroke();
            ctx2d.fillStyle = textColor;
            ctx2d.textAlign = 'center';
            ctx2d.textBaseline = 'middle';
            const LH = nd.LINE_H * scale;
            const startY = -(nd.lines.length - 1) * LH / 2;
            nd.lines.forEach((ln, li) => ctx2d.fillText(ln, 0, startY + li * LH));
            ctx2d.restore();
        });
        ctx2d.restore();
    }
    function frame(ts) {
        if (stopped)
            return;
        if (wrap && !wrap.classList.contains('on')) {
            destroy();
            return;
        }
        if (!ts || ts - lastDraw > 24) {
            lastDraw = ts || 0;
            draw();
        }
        rafId = requestAnimationFrame(frame);
    }
    /* ── Interaction ── */
    const onDown = e => { dragging = true; lastPos.x = e.clientX; lastPos.y = e.clientY; if (e.preventDefault)
        e.preventDefault(); };
    const onMove = e => {
        if (dragging) {
            offset.x += e.clientX - lastPos.x;
            offset.y += e.clientY - lastPos.y;
            lastPos.x = e.clientX;
            lastPos.y = e.clientY;
        }
        else {
            const h = nodeAt(e.clientX, e.clientY);
            if (h !== hover) {
                hover = h;
                canvas.style.cursor = h >= 0 ? 'pointer' : 'grab';
            }
        }
    };
    const onUp = () => { dragging = false; };
    const onWheel = e => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.5, 2.6); };
    const onTouchStart = e => {
        if (e.touches.length === 2) {
            pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        }
        else {
            const t = e.touches[0];
            onDown({ clientX: t.clientX, clientY: t.clientY });
        }
        e.preventDefault();
    };
    const onTouchMove = e => {
        if (e.touches.length === 2) {
            const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
            if (pinchDist)
                zoom = clamp(zoom * (d / pinchDist), 0.5, 2.6);
            pinchDist = d;
        }
        else {
            const t = e.touches[0];
            onMove({ clientX: t.clientX, clientY: t.clientY });
        }
        e.preventDefault();
    };
    const onTouchEnd = () => { dragging = false; pinchDist = 0; };
    canvas.addEventListener('mousedown', onDown);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    /* ── Toolbar ── */
    if (wrap) {
        let bar = wrap.querySelector('.mm-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'mm-bar';
            bar.innerHTML =
                '<button class="mm-tool" data-mm="out" title="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg></button>' +
                    '<button class="mm-tool" data-mm="in" title="Zoom in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>' +
                    '<button class="mm-tool" data-mm="reset" title="Reset view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 4 3 9 8 9"/></svg></button>' +
                    '<button class="mm-tool" data-mm="save" title="Download PNG"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></button>';
            wrap.appendChild(bar);
        }
        bar.querySelectorAll('.mm-tool').forEach(b => {
            b.onclick = e => {
                e.stopPropagation();
                const k = b.dataset.mm;
                if (k === 'in')
                    zoom = clamp(zoom * 1.2, 0.5, 2.6);
                else if (k === 'out')
                    zoom = clamp(zoom / 1.2, 0.5, 2.6);
                else if (k === 'reset') {
                    zoom = 1;
                    offset.x = 0;
                    offset.y = 0;
                }
                else if (k === 'save')
                    downloadMap();
            };
        });
    }
    function downloadMap() {
        draw();
        const exp = document.createElement('canvas');
        exp.width = canvas.width;
        exp.height = canvas.height;
        const ec = exp.getContext('2d');
        ec.fillStyle = isDark() ? '#191817' : '#ffffff';
        ec.fillRect(0, 0, exp.width, exp.height);
        ec.drawImage(canvas, 0, 0);
        exp.toBlob(b => {
            if (!b)
                return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = 'mind-map.png';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }, 'image/png');
    }
    function destroy() {
        if (stopped)
            return;
        stopped = true;
        cancelAnimationFrame(rafId);
        canvas.removeEventListener('mousedown', onDown);
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchmove', onTouchMove);
        canvas.removeEventListener('touchend', onTouchEnd);
        observer.disconnect();
    }
    const observer = new MutationObserver(() => {
        if (wrap && !wrap.classList.contains('on'))
            destroy();
    });
    if (wrap)
        observer.observe(wrap, { attributes: true, attributeFilter: ['class'] });
    canvas.__mm = { destroy };
    resize();
    rafId = requestAnimationFrame(frame);
}
/* ════════════════════════════════════════
   SPEECH SYNTHESIS
   Natural voices come from Puter; the device's Web Speech voices remain as
   an offline fallback. Long replies are split into <=2,400-character chunks
   because Puter's TTS endpoints reject larger inputs.
   ════════════════════════════════════════ */
const TTS_PRESETS = [
    { id: 'polly:Joanna', label: 'Joanna — warm (US)' },
    { id: 'polly:Matthew', label: 'Matthew — calm (US)' },
    { id: 'polly:Amy', label: 'Amy — bright (UK)' },
    { id: 'polly:Brian', label: 'Brian — deep (UK)' },
    { id: 'openai:alloy', label: 'Alloy — balanced (OpenAI)' },
    { id: 'openai:nova', label: 'Nova — friendly (OpenAI)' },
    { id: 'openai:onyx', label: 'Onyx — deep (OpenAI)' },
    { id: 'openai:shimmer', label: 'Shimmer — clear (OpenAI)' },
];
let currentUtterance = null, isSpeaking = false;
let _puterAudio = null, _speechRun = 0;
function initVoices() {
    if (window.speechSynthesis)
        window.speechSynthesis.getVoices();
}
initVoices();
if (window.speechSynthesis)
    window.speechSynthesis.onvoiceschanged = () => { initVoices(); try {
        fillVoiceSelect();
    }
    catch { } };
/* Settings → Voice picker. Rebuilt on sync so it never goes stale. */
function fillVoiceSelect() {
    const sel = $('voiceSelect');
    if (!sel)
        return;
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    if (!voices.length) {
        sel.innerHTML = '<option value="">No device voices found</option>';
        return;
    }
    if (document.activeElement === sel)
        return;
    const cur = getSetting('voiceURI', '');
    sel.innerHTML = '';
    const sorted = [...voices].sort((a, b) => {
        const ae = a.lang.startsWith('en') ? 0 : 1, be = b.lang.startsWith('en') ? 0 : 1;
        return ae - be || a.name.localeCompare(b.name);
    });
    sorted.forEach(v => {
        const o = document.createElement('option');
        o.value = v.voiceURI;
        o.textContent = `${v.name} (${v.lang})`;
        if (v.voiceURI === cur)
            o.selected = true;
        sel.appendChild(o);
    });
}
function fillTtsVoiceSelect() {
    const sel = $('ttsVoiceSelect');
    if (!sel)
        return;
    if (document.activeElement === sel)
        return;
    const cur = getSetting('ttsVoice', 'polly:Joanna');
    sel.innerHTML = TTS_PRESETS.map(v => `<option value="${esc(v.id)}"${v.id === cur ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
}
function syncVoiceEngineUI() {
    const engine = getSetting('voiceEngine', 'natural');
    const nat = $('naturalVoiceRow'), dev = $('deviceVoiceRow');
    if (nat)
        nat.style.display = engine === 'natural' ? '' : 'none';
    if (dev)
        dev.style.display = engine === 'device' ? '' : 'none';
    const box = $('profVoiceEngine');
    if (box)
        box.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('on', b.dataset.engine === engine));
}
/* Strip the parts of a reply that sound terrible read aloud (code, URLs,
   markdown punctuation) while keeping the actual prose. */
function speechText(raw) {
    let t = String(raw || '');
    t = t.replace(/```[\s\S]*?```/g, ' Code block. ');
    t = t.replace(/`([^`]+)`/g, '$1');
    t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    t = t.replace(/https?:\/\/\S+/g, ' link ');
    t = t.replace(/<\/?[^>]+>/g, ' ');
    t = t.replace(/^\s*[*\-+]\s+/gm, '');
    t = t.replace(/^#{1,6}\s*/gm, '');
    t = t.replace(/\|/g, ' ');
    t = t.replace(/[*_~`>#]/g, '');
    return t.replace(/\s+/g, ' ').trim();
}
function chunkSpeech(text, max = 2400) {
    if (text.length <= max)
        return [text];
    const parts = [], sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
    let cur = '';
    for (const s of sentences) {
        if (s.length > max) {
            if (cur.trim()) {
                parts.push(cur.trim());
                cur = '';
            }
            for (let i = 0; i < s.length; i += max)
                parts.push(s.slice(i, i + max).trim());
            continue;
        }
        if ((cur + s).length > max && cur.trim()) {
            parts.push(cur.trim());
            cur = '';
        }
        cur += s;
    }
    if (cur.trim())
        parts.push(cur.trim());
    return parts.filter(Boolean);
}
function stopSpeech() {
    _speechRun++;
    try {
        if (_puterAudio)
            _puterAudio.pause();
    }
    catch { }
    _puterAudio = null;
    try {
        window.speechSynthesis && window.speechSynthesis.cancel();
    }
    catch { }
    isSpeaking = false;
    const btn = $('stopVoiceBtn');
    if (btn)
        btn.style.display = 'none';
}
function hideStopBtn() {
    const btn = $('stopVoiceBtn');
    if (btn)
        btn.style.display = 'none';
    isSpeaking = false;
}
function deviceSpeak(clean, rate) {
    if (!window.speechSynthesis) {
        toast('Speech not supported on this device', 'err');
        hideStopBtn();
        return;
    }
    try {
        window.speechSynthesis.cancel();
    }
    catch { }
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'en-US';
    utterance.rate = rate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const wantURI = getSetting('voiceURI', '');
    const voice = voices.find(v => v.voiceURI === wantURI)
        || voices.find(v => v.lang === 'en-US')
        || voices.find(v => v.lang.startsWith('en')) || voices[0];
    if (voice)
        utterance.voice = voice;
    utterance.onstart = () => { isSpeaking = true; };
    utterance.onend = utterance.onerror = () => hideStopBtn();
    currentUtterance = utterance;
    try {
        window.speechSynthesis.speak(utterance);
    }
    catch {
        hideStopBtn();
    }
}
async function speakText(text) {
    const clean = speechText(text);
    if (!clean)
        return;
    const stopBtn = $('stopVoiceBtn');
    stopSpeech();
    const run = ++_speechRun;
    const rate = Math.min(2, Math.max(0.5, parseFloat(getSetting('voiceRate', 1)) || 1));
    if (stopBtn)
        stopBtn.style.display = 'flex';
    isSpeaking = true;
    if (getSetting('voiceEngine', 'natural') === 'natural' && window.puter && puter.ai && typeof puter.ai.txt2speech === 'function') {
        try {
            const preset = String(getSetting('ttsVoice', 'polly:Joanna') || 'polly:Joanna');
            const idx = preset.indexOf(':');
            const provider = idx > 0 ? preset.slice(0, idx) : 'aws-polly';
            const voice = idx > 0 ? preset.slice(idx + 1) : preset;
            for (const chunk of chunkSpeech(clean)) {
                if (run !== _speechRun)
                    return;
                const audio = await puter.ai.txt2speech(chunk, { provider, voice });
                if (run !== _speechRun) {
                    try {
                        audio.pause();
                    }
                    catch { }
                    return;
                }
                _puterAudio = audio;
                try {
                    audio.playbackRate = rate;
                }
                catch { }
                await new Promise((resolve, reject) => {
                    audio.onended = resolve;
                    /* The stop button pauses the element; resolve so the audio loop
                       doesn't leave a dangling promise behind. */
                    audio.onpause = () => { if (run !== _speechRun)
                        resolve(); };
                    audio.onerror = () => reject(new Error('audio playback failed'));
                    const p = audio.play();
                    if (p && typeof p.catch === 'function')
                        p.catch(reject);
                });
            }
            if (run === _speechRun)
                hideStopBtn();
            return;
        }
        catch (e) {
            if (run !== _speechRun)
                return;
            devLog('Natural voice unavailable — using device voice', 'warn');
        }
    }
    if (run === _speechRun)
        deviceSpeak(clean, rate);
}
$('stopVoiceBtn').onclick = stopSpeech;
/* ════════════════════════════════════════
   SCROLL TO BOTTOM
   ════════════════════════════════════════ */
/* Only follow new output while the reader is at the end of the conversation. */
let _userScrolled = false;
const scrollableChat = $('chat');
let previousChatScrollTop = scrollableChat.scrollTop;
function scrollBot(smooth = true, force = false) {
    if (_userScrolled && !force)
        return;
    // A smooth scroll started during streaming can keep pulling against a swipe.
    scrollableChat.scrollTo({
        top: scrollableChat.scrollHeight,
        behavior: smooth && (!busy || force) ? 'smooth' : 'instant',
    });
}
function pauseChatFollow() {
    if (!busy || _userScrolled)
        return;
    _userScrolled = true;
    // Stop any smooth movement already in flight before the browser scrolls up.
    scrollableChat.scrollTo({ top: scrollableChat.scrollTop, behavior: 'instant' });
}
scrollableChat.addEventListener('wheel', event => {
    if (event.deltaY < 0 && scrollableChat.scrollTop > 0)
        pauseChatFollow();
}, { passive: true });
let chatTouchStartY = 0;
scrollableChat.addEventListener('touchstart', event => {
    chatTouchStartY = event.touches[0]?.clientY ?? 0;
}, { passive: true });
scrollableChat.addEventListener('touchmove', event => {
    const touch = event.touches[0];
    // A finger moving down reveals earlier messages.
    if (touch && touch.clientY > chatTouchStartY + 6 && scrollableChat.scrollTop > 0)
        pauseChatFollow();
}, { passive: true });
scrollableChat.addEventListener('keydown', event => {
    if (scrollableChat.scrollTop > 0 && (event.key === 'PageUp' || event.key === 'Home'
        || event.key === 'ArrowUp' || (event.key === ' ' && event.shiftKey))) {
        pauseChatFollow();
    }
});
scrollableChat.addEventListener('scroll', () => {
    const top = scrollableChat.scrollTop;
    const remaining = scrollableChat.scrollHeight - scrollableChat.clientHeight - top;
    // Also catch scrollbar drags, which don't dispatch a wheel or touch event.
    if (top < previousChatScrollTop && remaining > 2)
        pauseChatFollow();
    // A small move away from the bottom still counts as leaving it.
    if (top > previousChatScrollTop && remaining <= 2)
        _userScrolled = false;
    previousChatScrollTop = top;
    $('main').classList.toggle('chat-scrolled', top > 4);
    $('scrollToBottomBtn')?.classList.toggle('on', remaining > (_userScrolled ? 2 : 120));

    /* Scroll progress bar + scroll-to-top button */
    const scrollHeight = scrollableChat.scrollHeight - scrollableChat.clientHeight;
    const pct = scrollHeight > 0 ? top / scrollHeight : 0;
    const prog = $('scrollProgress');
    const topBtn = $('scrollToTopBtn');
    if (prog) {
        prog.style.transform = `scaleX(${Math.max(0, Math.min(1, pct))})`;
        prog.classList.toggle('on', pct > 0.02);
    }
    if (topBtn) {
        topBtn.classList.toggle('on', top > 60);
    }
}, { passive: true });

const topBtnEl = $('scrollToTopBtn');
if (topBtnEl) {
    topBtnEl.onclick = () => {
        scrollableChat.scrollTo({ top: 0, behavior: 'smooth' });
        pauseChatFollow();
    };
}
$('scrollToBottomBtn').onclick = () => { _userScrolled = false; scrollBot(true, true); };
/* ════════════════════════════════════════
   TYPING INDICATOR
   ════════════════════════════════════════ */
let _typingRow = null;
function showTyping() {
    removeTyping();
    const r = document.createElement('div');
    r.className = 'msg ai';
    r.id = 'typingRow';
    r.innerHTML = `<div class="msg-inner"><div class="ai-av"><svg viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg></div><div class="msg-body"><div class="msg-meta"><span class="msg-name">Musa AI</span></div><div class="typing-row"></div></div></div>`;
    const template = document.querySelector('#replyPendingTemplate');
    r.querySelector('.typing-row').append(template.content.cloneNode(true));
    $('chat').appendChild(r);
    scrollBot(true);
    _typingRow = r;
    return r;
}
function removeTyping() {
    if (_typingRow && _typingRow.parentNode)
        _typingRow.remove();
    _typingRow = null;
}
/* ════════════════════════════════════════
   STREAMING BUBBLE
   A lightweight AI row whose prose is repainted as tokens arrive. It is
   swapped for the full message (actions, code blocks, reactions) once the
   stream finishes.
   ════════════════════════════════════════ */
let _streamRow = null;
function showStreaming() {
    removeTyping();
    removeStreaming();
    const row = document.createElement('div');
    row.className = 'msg ai';
    row.innerHTML = `<div class="msg-inner"><div class="ai-av"><svg viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg></div><div class="msg-body"><div class="msg-meta"><span class="msg-name">Musa AI</span></div><div class="msg-prose target"></div></div></div>`;
    $('chat').appendChild(row);
    scrollBot(true);
    _streamRow = row;
    return row.querySelector('.msg-prose');
}
function removeStreaming() {
    if (_streamRow && _streamRow.parentNode)
        _streamRow.remove();
    _streamRow = null;
}
