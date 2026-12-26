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
let speechPaused = false;
function showSpeechPause(visible, paused = false) {
    speechPaused = paused;
    const button = $('pauseSpeechBtn');
    button.style.display = visible ? 'flex' : 'none';
    button.title = paused ? 'Resume reading' : 'Pause reading';
    button.setAttribute('aria-label', button.title);
    button.querySelector('path').setAttribute('d', paused ? 'M7 4v16l13-8Z' : 'M6 5h4v14H6zm8 0h4v14h-4z');
}
$('pauseSpeechBtn').onclick = async () => {
    if (!isSpeaking)
        return;
    const run = _speechRun;
    const paused = !speechPaused;
    try {
        if (_puterAudio) {
            if (paused)
                _puterAudio.pause();
            else
                await _puterAudio.play();
        }
        else if (currentUtterance) {
            if (paused)
                window.speechSynthesis.pause();
            else
                window.speechSynthesis.resume();
        }
        else
            return;
        if (run === _speechRun && isSpeaking)
            showSpeechPause(true, paused);
    }
    catch {
        if (run === _speechRun)
            toast('Could not change playback on this device.', 'err');
    }
};
function stopSpeech() {
    _speechRun++;
    currentUtterance = null;
    if (_puterAudio) {
        try {
            _puterAudio.pause();
        }
        catch { }
        // A previously paused element will not emit another pause event.
        _puterAudio.onpause?.();
    }
    _puterAudio = null;
    try {
        window.speechSynthesis && window.speechSynthesis.cancel();
    }
    catch { }
    isSpeaking = false;
    showSpeechPause(false);
    const btn = $('stopVoiceBtn');
    if (btn)
        btn.style.display = 'none';
}
function hideStopBtn() {
    showSpeechPause(false);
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
    const run = _speechRun;
    utterance.onstart = () => {
        if (run !== _speechRun)
            return;
        isSpeaking = true;
        showSpeechPause(true);
    };
    utterance.onend = utterance.onerror = () => {
        if (run !== _speechRun)
            return;
        currentUtterance = null;
        hideStopBtn();
    };
    currentUtterance = utterance;
    try {
        if (window.speechSynthesis.paused)
            window.speechSynthesis.resume();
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
                    audio.onended = () => {
                        if (run === _speechRun) {
                            showSpeechPause(false);
                            _puterAudio = null;
                        }
                        resolve();
                    };
                    /* The stop button pauses the element; resolve so the audio loop
                       doesn't leave a dangling promise behind. */
                    audio.onpause = () => { if (run !== _speechRun)
                        resolve(); };
                    audio.onerror = () => reject(new Error('audio playback failed'));
                    showSpeechPause(true);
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
            _puterAudio = null;
            showSpeechPause(false);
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
        behavior: smooth && (!busy || force) && !prefersReducedMotion() ? 'smooth' : 'instant',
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
}, { passive: true });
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
