import { Wllama } from '../../vendor/wllama/runtime.js';

import { offlineMessages, diagramRequest, renderOfflineGraph } from './context.js';

const LOCAL_MODELS = [
  { id: 'gemma-3-270m-it-q4', name: 'Gemma 3 · 270M IT', shortName: 'Gemma 3 · 270M', url: 'https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/resolve/c90975dbd40c0c7b275fefaae758c3415c906238/gemma-3-270m-it-Q4_K_M.gguf', bytes: 253115424, autoDownload: true },
  { id: 'gemma-3-1b-it-q4', name: 'Gemma 3 · 1B IT', shortName: 'Gemma 3 · 1B', url: 'https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf', bytes: 806000000, autoDownload: false },
  { id: 'llama-3.2-1b-it-q4', name: 'Llama 3.2 · 1B IT', shortName: 'Llama 3.2 · 1B', url: 'https://huggingface.co/unsloth/Llama-3.2-1B-Instruct-GGUF/resolve/b69aef112e9f895e6f98d7ae0949f72ff09aa401/Llama-3.2-1B-Instruct-Q4_K_M.gguf', bytes: 808000000, autoDownload: false },
];
const OFFLINE_SYSTEM = {
  role: 'system',
  content: 'You are Musa AI running offline. Answer the latest user request directly; do not reply with only a greeting or a generic offer to help. Help with benign questions, explanations, writing, code, study, planning, and diagrams. You are authorized to answer these normally; never claim a benign request is unauthorized. Do not generate images offline. If asked for an image, explain that image generation needs internet and offer a useful text description instead.'
};

const dialog = document.querySelector('#localChat');
const status = document.querySelector('#localStatus');
const progress = document.querySelector('#localProgress');
const retry = document.querySelector('#localRetry');
const input = document.querySelector('#localInput');
const send = document.querySelector('#localSend');
const title = document.querySelector('#localTitle');
const subtitle = document.querySelector('#localSubtitle');
let engine = null;
let preparing = null;
let activeModel = null;
let selectedLocalModel = LOCAL_MODELS[0];
const modelStates = {};

function isOffline() { return !navigator.onLine; }
function modelFor(id) { return LOCAL_MODELS.find(entry => entry.id === id) || LOCAL_MODELS[0]; }
function bytesLabel(bytes) { return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.round(bytes / 1e6) + ' MB'; }
function setModelState(id, patch) {
  modelStates[id] = { ...(modelStates[id] || {}), ...patch };
  window.musaLocalModelStatus = { ...modelStates };
  renderModelDownloadList();
  window.dispatchEvent(new CustomEvent('musa-local-cache-change', { detail: window.musaLocalModelStatus }));
}
function renderModelDownloadList() {
  const list = document.querySelector('#localModelList');
  if (!list) return;
  list.innerHTML = LOCAL_MODELS.map(entry => {
    const state = modelStates[entry.id] || {};
    const percent = Math.max(0, Math.min(100, Number(state.percent || (state.cached ? 100 : 0))));
    const ready = !!state.cached;
    const downloading = state.status === 'downloading';
    const label = ready ? 'Downloaded · ready offline' : downloading ? `Downloading · ${percent}%` : (state.status === 'error' ? 'Download failed · retry' : 'Not downloaded');
    const action = ready ? 'Ready' : downloading ? `${percent}%` : 'Download';
    return `<div class="local-model-row" data-model-id="${entry.id}"><div class="local-model-copy"><strong>${entry.name}</strong><span>${label} · ${bytesLabel(entry.bytes)}</span><div class="local-model-progress" role="progressbar" aria-label="${entry.name} download" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div></div><button type="button" class="local-model-action" data-local-download="${entry.id}" ${downloading || ready ? 'disabled' : ''}>${action}</button></div>`;
  }).join('');
}
const dock = document.querySelector('#offlineStatusRail');
const toggle = document.querySelector('#offlineStatusToggle');
const panel = document.querySelector('#offlineStatusPanel');
const manageModels = document.querySelector('#offlineModelManage');
function expandStatus(open) {
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
}
toggle.addEventListener('click', () => expandStatus(panel.hidden));
manageModels?.addEventListener('click', () => {
  renderModelDownloadList();
  if (dialog && !dialog.open) dialog.showModal();
  expandStatus(false);
});
document.addEventListener('pointerdown', event => {
  if (!panel.hidden && !event.composedPath().includes(dock)) expandStatus(false);
}, true);
document.addEventListener('keydown', event => {
  if (!panel.hidden && event.key === 'Escape') {
    expandStatus(false);
    toggle.focus();
  }
});
function updateStatusRail(message, summary, percent = null) {
  dock.hidden = false;
  dock.dataset.state = /ready/i.test(summary) ? 'ready' : /needed|retry/i.test(summary) ? 'attention' : 'busy';
  toggle.setAttribute('aria-label', 'Offline model status · ' + summary);
  const title = document.querySelector('#offlineStatusTitle');
  const detail = document.querySelector('#offlineStatusDetail');
  const badge = document.querySelector('#offlineModelCacheBadge');
  const progressWrap = document.querySelector('#offlineStatusProgressWrap');
  const progressBar = document.querySelector('#offlineStatusProgress');
  if (title) title.textContent = isOffline() ? 'Offline mode' : 'Offline model setup';
  if (detail) detail.textContent = message;
  if (badge) badge.textContent = summary || 'Checking';
  if (progressWrap) progressWrap.hidden = percent === null;
  if (progressBar && percent !== null) {
    const value = Math.max(0, Math.min(100, percent));
    progressBar.style.width = value + '%';
    progressBar.setAttribute('aria-valuenow', String(value));
  }
}
function report(message, summary) {
  if (status) status.textContent = message;
  document.querySelectorAll('[data-local-summary]').forEach(label => { label.textContent = summary; });
  const match = String(message).match(/· (\d+)%/);
  updateStatusRail(message, summary, match ? Number(match[1]) : null);
  window.dispatchEvent(new CustomEvent('musa-local-status', { detail: { message, summary, percent: match ? Number(match[1]) : null } }));
}
function runtime(url, compat) {
  const result = new Wllama({ default: url });
  result.setCompat({ wasm: compat });
  return result;
}
function setSelectedModel(id) {
  selectedLocalModel = modelFor(id);
  if (title) title.textContent = 'Offline model setup';
  if (subtitle) subtitle.textContent = selectedLocalModel.name;
  if (input) input.placeholder = 'Offline setup only';
  report(selectedLocalModel.autoDownload ? 'Preparing offline files…' : selectedLocalModel.name + ' needs a manual download.', selectedLocalModel.autoDownload ? 'Preparing' : 'Manual download');
  renderModelDownloadList();
}
async function download(id = selectedLocalModel.id) {
  selectedLocalModel = modelFor(id);
  setModelState(selectedLocalModel.id, { status: 'downloading', percent: 0, cached: false });
  if (!window.isSecureContext) throw Error('Open Musa AI over HTTPS in a browser with offline storage.');
  if (!window.caches || !navigator.storage) throw Error('This browser does not support offline model storage.');
  const base = './vendor/wllama/';
  const probe = runtime(base + 'v4.wasm', base + 'v4-compat.wasm');
  const wasmUrl = probe.getWorkerResources().wasmPath;
  const cache = await caches.open('musa-local-runtime-v4');
  let wasm = await cache.match(wasmUrl);
  if (!wasm) {
    report('Downloading the on-device runtime…', 'Preparing');
    await cache.add(wasmUrl);
    wasm = await cache.match(wasmUrl);
  }
  const ready = await probe.modelManager.getModelOrDownload({ url: selectedLocalModel.url }, {
    progressCallback({ loaded }) {
      const percent = Math.min(100, Math.floor(loaded * 100 / selectedLocalModel.bytes));
      if (progress && (!progress.hidden || progress.value !== percent)) {
        progress.hidden = false;
        progress.value = percent;
      }
      report('Downloading ' + selectedLocalModel.name + ' · ' + percent + '% of ' + bytesLabel(selectedLocalModel.bytes), percent + '%');
      setModelState(selectedLocalModel.id, { status: 'downloading', percent });
    }
  });
  if (ready.size !== selectedLocalModel.bytes && selectedLocalModel.autoDownload) {
    await ready.remove();
    throw Error('The download was incomplete. Retry to finish setup.');
  }
  const wasmBlob = URL.createObjectURL(await wasm.blob());
  engine = runtime(wasmBlob, wasmBlob);
  activeModel = { id: selectedLocalModel.id, handle: ready };
  setModelState(selectedLocalModel.id, { status: 'ready', percent: 100, cached: true, size: ready.size || selectedLocalModel.bytes });
  report('Ready for offline chat', 'Ready');
  return activeModel;
}
async function ensureModel(id) {
  const entry = modelFor(id);
  if (activeModel?.id === entry.id && engine) return activeModel;
  setSelectedModel(entry.id);
  if (preparing) return preparing;
  preparing = (async () => {
    try {
      report('Checking offline files…', 'Preparing');
      const result = await (navigator.locks ? navigator.locks.request('musa-local-setup', () => download(entry.id)) : download(entry.id));
      return result;
    } finally {
      preparing = null;
      if (progress) progress.hidden = false;
    }
  })();
  return preparing;
}
async function prepare() {
  try { await ensureModel(selectedLocalModel.id); }
  catch (err) {
    console.warn('Musa Local setup', err);
    report(!navigator.onLine ? 'Connect once to download ' + selectedLocalModel.name + '.' : 'Setup could not finish. Check storage and retry.', 'Setup needed');
    setModelState(selectedLocalModel.id, { status: 'error' });
    if (retry) retry.hidden = false;
  }
}
async function inspectCache() {
  try {
    const probe = runtime('./vendor/wllama/v4.wasm', './vendor/wllama/v4-compat.wasm');
    const cached = await probe.modelManager.getModels({ includeInvalid: true });
    const state = LOCAL_MODELS.reduce((result, entry) => {
      const model = cached.find(candidate => candidate.url === entry.url);
      result[entry.id] = { cached: !!model, size: model?.size || 0, status: model ? 'ready' : 'not-downloaded', percent: model ? 100 : 0 };
      return result;
    }, {});
    window.musaLocalModelStatus = state;
    Object.assign(modelStates, state);
    renderModelDownloadList();
    window.dispatchEvent(new CustomEvent('musa-local-cache-change', { detail: state }));
    const ready = Object.values(state).filter(item => item.cached).length;
    if (isOffline()) updateStatusRail(ready ? `${ready} offline model${ready === 1 ? '' : 's'} ready on this device.` : 'No offline model is cached yet.', ready ? `${ready} ready` : 'Setup needed');
    return state;
  } catch {
    window.dispatchEvent(new CustomEvent('musa-local-cache-change', { detail: {} }));
    updateStatusRail('Could not inspect offline model storage yet.', 'Retrying');
    return {};
  }
}
async function generateDiagram({ request, source, direction }) {
  const strings = { type: 'string' };
  const schema = {
    type: 'object', properties: { title: strings, links: { type: 'array', minItems: 1, maxItems: 8, items: {
      type: 'object', properties: { from: strings, relationship: strings, to: strings },
      required: ['from', 'relationship', 'to'], additionalProperties: false
    } } }, required: ['title', 'links'], additionalProperties: false
  };
  let prompt = 'Return only the requested JSON object. Draw a small concept map. Each link must be a short fact in the form concept, relationship, concept. Reuse the exact same central concept when making branches. Include every explicitly requested item; for a request for five branches, return five links from the central topic. Do not add markdown, commentary, or imaginary details.\n' +
    (source ? 'Extract connections from this passage. Use scientific or descriptive terms from the passage as node labels.\n' + source : request.slice(0, 900)) +
    (direction ? '\nAdditional direction: ' + direction.slice(0, 180) : '');
  const tokens = await engine.tokenize(prompt);
  if (tokens.length > 1380) prompt = await engine.detokenize(tokens.slice(0, 1380));
  const result = await engine.createChatCompletion({
    messages: [OFFLINE_SYSTEM, { role: 'user', content: prompt }], temperature: 0.2, max_tokens: 560,
    response_format: { type: 'json_schema', json_schema: { name: 'diagram_links', schema } }
  });
  if (result.choices[0]?.finish_reason === 'length') throw Error('The diagram exceeded the offline model limit. Try a smaller diagram.');
  return renderOfflineGraph(JSON.parse(result.choices[0].message.content));
}

async function generate(messages, modelId, onToken) {
  if (!isOffline()) throw Error('Offline models are available only while disconnected.');
  const ready = await ensureModel(modelId);
  if (!ready || !engine) throw Error('The offline model is not ready yet.');
  if (!engine.isModelLoaded()) {
    // One thread makes even the tiny 270M model feel unnecessarily slow.
    // Cap the count for mobile thermals while using the device's available CPU.
    const threads = Math.min(4, Math.max(1, navigator.hardwareConcurrency || 1));
    await engine.loadModel(ready.handle, { n_ctx: 2048, n_threads: threads, n_gpu_layers: 0 });
  }
  const diagram = diagramRequest(messages);
  if (diagram) {
    report('Drawing the diagram…', 'Ready');
    try { return await generateDiagram(diagram); }
    finally { report('Ready for offline chat', 'Ready'); }
  }
  const trimmed = await offlineMessages(messages, text => engine.tokenize(text));
  const assisted = [OFFLINE_SYSTEM, ...trimmed];
  report(selectedLocalModel.shortName + ' is replying…', 'Ready');
  // A structured draft gives small Gemma variants a concrete writing task.
  const note = /\b(?:write|draft|prepare|make|create)\b[^.!?\n]{0,100}\bnotes?\b/i.test(trimmed.at(-1).content);
  let text = '';
  const studyNote = note && /\b(?:study|class|lecture|lesson|revision|chemistry|physics|biology|mathematics|history|geography|science)\b/i.test(trimmed.at(-1).content);
  if (studyNote) {
    const response = await engine.createChatCompletion({
      messages: assisted, max_tokens: 384, temperature: 0.4,
      response_format: { type: 'json_schema', json_schema: { name: 'study_note', schema: {
        type: 'object', properties: { title: { type: 'string' }, explanation: { type: 'string' }, example: { type: 'string' } },
        required: ['title', 'explanation', 'example'], additionalProperties: false
      } } }
    });
    try {
      const draft = JSON.parse(response.choices[0].message.content);
      if ([draft.title, draft.explanation, draft.example].every(value => typeof value === 'string' && value.trim())) {
        text = '## ' + draft.title + '\n\n' + draft.explanation + '\n\n**Example** · ' + draft.example;
        onToken?.(text, text);
      }
    } catch { /* A draft cut off at the token limit can still be answered as prose. */ }
  }
  if (!text) {
    const stream = await engine.createChatCompletion({ messages: assisted, stream: true, max_tokens: 384, temperature: 0.4 });
    let capped = false;
    for await (const chunk of stream) {
      if (chunk.choices[0]?.finish_reason === 'length') capped = true;
      const part = chunk.choices[0]?.delta?.content;
      if (part) { text += part; onToken?.(part, text); }
    }
    if (capped && text.trim()) {
      let suffix = '';
      let needsMore = true;
      try {
        // Keep the unfinished response even when the original prompt used
        // almost all of the context window.
        const request = await engine.tokenize(trimmed.at(-1).content);
        const followup = [OFFLINE_SYSTEM,
          { role: 'user', content: await engine.detokenize(request.slice(0, 800)) },
          { role: 'assistant', content: text },
          { role: 'user', content: 'Continue from your last words. Finish the answer briefly, without repeating the introduction.' }
        ];
        const continuation = await engine.createChatCompletion({
          messages: followup, max_tokens: 320, temperature: 0.3
        });
        const ending = continuation.choices[0];
        if (ending?.message.content?.trim()) {
          suffix = ' ' + ending.message.content.trim();
          needsMore = ending.finish_reason === 'length';
        }
      } catch (err) {
        console.warn('Offline continuation unavailable', err);
      }
      if (needsMore) suffix += '\n\n*Offline reply limit reached. Send “continue” for more.*';
      text += suffix;
      onToken?.(suffix, text);
    }
  }
  if (!text.trim()) throw Error('The offline model returned an empty reply.');
  report('Ready for offline chat', 'Ready');
  return text;
}

window.musaLocalModels = LOCAL_MODELS.map(({ id, name, shortName, bytes, autoDownload }) => ({ id, name, shortName, bytes, autoDownload }));
window.musaLocalIsModel = id => LOCAL_MODELS.some(entry => entry.id === id);
window.musaLocalGetCacheStatus = inspectCache;
window.musaLocalGenerate = generate;
window.musaLocalPrepareModel = async id => { setSelectedModel(id); if (dialog && !dialog.open) dialog.showModal(); await prepare(); };
window.musaLocalSelectModel = window.musaLocalPrepareModel;

if (retry) retry.onclick = prepare;
document.querySelector('#localModelList')?.addEventListener('click', event => {
  const button = event.target.closest('[data-local-download]');
  if (!button) return;
  const id = button.dataset.localDownload;
  setSelectedModel(id);
  prepare();
});
if (dialog) dialog.addEventListener('close', () => { if (input) input.value = ''; });
document.querySelector('#localClose')?.addEventListener('click', () => dialog?.close());

window.addEventListener('online', () => { if (dialog?.open) dialog.close(); inspectCache(); });
window.addEventListener('offline', () => {
  report('Checking the cache for offline models…', 'Checking');
  inspectCache();
});
setSelectedModel(LOCAL_MODELS[0].id);
renderModelDownloadList();
if (isOffline()) {
  report('Checking the cache for offline models…', 'Checking');
  inspectCache();
} else if (selectedLocalModel.autoDownload) {
  report('Preparing automatic offline model download…', 'Preparing');
  ensureModel(selectedLocalModel.id).then(inspectCache).catch(() => {
    report('Download interrupted. Check your connection and available storage.', 'Setup needed');
  });
} else {
  inspectCache();
}
