import { Wllama } from '../../vendor/wllama/runtime.js';

import { offlineMessages, diagramRequest, renderOfflineGraph } from './context.js';

const LOCAL_MODELS = [
  { id: 'gemma-3-270m-it-q4', name: 'Gemma 3 · 270M IT', shortName: 'Gemma 3 · 270M', url: 'https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/resolve/c90975dbd40c0c7b275fefaae758c3415c906238/gemma-3-270m-it-Q4_K_M.gguf', bytes: 253115424, exactSize: true },
  { id: 'gemma-3-1b-it-q4', name: 'Gemma 3 · 1B IT', shortName: 'Gemma 3 · 1B', url: 'https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf', bytes: 806000000 },
  { id: 'llama-3.2-1b-it-q4', name: 'Llama 3.2 · 1B IT', shortName: 'Llama 3.2 · 1B', url: 'https://huggingface.co/unsloth/Llama-3.2-1B-Instruct-GGUF/resolve/b69aef112e9f895e6f98d7ae0949f72ff09aa401/Llama-3.2-1B-Instruct-Q4_K_M.gguf', bytes: 808000000 },
];
const OFFLINE_INSTRUCTIONS = 'You are Musa AI running on this device. Answer the latest request directly. Text and diagrams work offline. Image generation and live web access require internet.';

function localChatPrompt(messages) {
  const [first, ...history] = messages;
  return [{ ...first, content: OFFLINE_INSTRUCTIONS + '\n\n' + first.content }, ...history];
}

const dialog = document.querySelector('#localChat');
const status = document.querySelector('#localStatus');
const input = document.querySelector('#localInput');
const send = document.querySelector('#localSend');
const thread = document.querySelector('#localThread');
const form = document.querySelector('#localForm');
const subtitle = document.querySelector('#localSubtitle');
const modelPicker = document.querySelector('#localModels');
const modelList = document.querySelector('#localModelList');
let engine = null;
let activeModel = null;
let preparing = null;
let generating = false;
let selectedLocalModel = LOCAL_MODELS[0];
const modelStates = {};
const localHistory = [];

function isOffline() { return !navigator.onLine; }
function modelFor(id) { return LOCAL_MODELS.find(entry => entry.id === id) || LOCAL_MODELS[0]; }
function bytesLabel(bytes) { return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.round(bytes / 1e6) + ' MB'; }
function setModelState(id, patch) {
  modelStates[id] = { ...(modelStates[id] || {}), ...patch };
  window.musaLocalModelStatus = { ...modelStates };
  renderModelDownloadList();
  window.dispatchEvent(new CustomEvent('musa-local-cache-change', { detail: window.musaLocalModelStatus }));
}
function updateComposer() {
  input.disabled = !modelStates[selectedLocalModel.id]?.cached || !!preparing || generating;
  send.disabled = input.disabled || !input.value.trim();
}
function renderModelDownloadList() {
  const focusedModel = modelList.contains(document.activeElement) ? document.activeElement.dataset.localDownload : null;
  modelList.innerHTML = LOCAL_MODELS.map(entry => {
    const state = modelStates[entry.id] || {};
    const percent = Math.max(0, Math.min(100, Number(state.percent || (state.cached ? 100 : 0))));
    const ready = !!state.cached;
    const downloading = state.status === 'downloading';
    const selected = ready && selectedLocalModel.id === entry.id;
    const label = ready ? 'Downloaded' : downloading ? percent + '% downloaded' : state.status === 'error' ? 'Download failed' : 'Not downloaded';
    const action = ready ? (selected ? 'Selected' : 'Use model') : downloading ? 'Downloading' : state.status === 'error' ? 'Retry' : 'Download';
    return `<div class="local-model-row">
      <div class="local-model-copy"><strong>${entry.name}</strong><span>${label} · ${bytesLabel(state.size || entry.bytes)}</span>
        ${downloading ? `<progress class="local-model-progress" max="100" value="${percent}" aria-label="${entry.name} download"></progress>` : ''}
      </div>
      <button type="button" class="local-model-action" data-local-download="${entry.id}" aria-label="${action} · ${entry.name}" ${preparing || generating || selected || (!ready && isOffline()) ? 'disabled' : ''}>${action}</button>
    </div>`;
  }).join('');
  if (focusedModel) {
    const button = modelList.querySelector(`[data-local-download="${focusedModel}"]`);
    if (button?.disabled) modelPicker.querySelector('summary').focus();
    else button?.focus();
  }
  updateComposer();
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
  expandStatus(false);
  openLocalChat();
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
  dock.hidden = !isOffline() && summary !== 'Preparing' && !summary.endsWith('%');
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
  subtitle.textContent = selectedLocalModel.name;
  renderModelDownloadList();
}

function refreshModelStatus() {
  const ready = Object.values(modelStates).filter(item => item.cached).length;
  if (modelStates[selectedLocalModel.id]?.cached) {
    report(selectedLocalModel.shortName + ' is ready for on-device chat.', ready + ' ready');
  } else {
    report(isOffline() ? 'Connect to download a model, or select one already downloaded.' : 'Choose a model to download or use.', ready ? ready + ' ready' : 'Setup needed');
  }
}

async function getModel(entry, allowDownload) {
  if (activeModel?.id === entry.id && engine) return activeModel;
  if (!window.isSecureContext || !window.caches || !navigator.storage) {
    throw Error('On-device chat requires HTTPS and browser storage.');
  }
  const base = './vendor/wllama/';
  const probe = runtime(base + 'v4.wasm', base + 'v4-compat.wasm');
  const models = await probe.modelManager.getModels();
  let handle = models.find(model => model.url === entry.url);
  if (!handle && (!allowDownload || isOffline())) throw Error('Download this model while connected first.');

  const wasmUrl = probe.getWorkerResources().wasmPath;
  const cache = await caches.open('musa-local-runtime-v4');
  let wasm = await cache.match(wasmUrl);
  if (!wasm) {
    report('Preparing the on-device runtime…', 'Preparing');
    await cache.add(wasmUrl);
    wasm = await cache.match(wasmUrl);
  }
  if (!handle) {
    handle = await probe.modelManager.getModelOrDownload({ url: entry.url }, {
      progressCallback({ loaded }) {
        const percent = Math.min(100, Math.floor(loaded * 100 / entry.bytes));
        if (modelStates[entry.id]?.percent === percent) return;
        report('Downloading ' + entry.name + ' · ' + percent + '% of ' + bytesLabel(entry.bytes), percent + '%');
        setModelState(entry.id, { status: 'downloading', percent });
      }
    });
  }
  if (entry.exactSize && handle.size !== entry.bytes) {
    await handle.remove();
    throw Error('The download was incomplete. Try downloading it again.');
  }

  if (engine?.isModelLoaded()) await engine.exit();
  if (activeModel?.wasmUrl) URL.revokeObjectURL(activeModel.wasmUrl);
  const objectUrl = URL.createObjectURL(await wasm.blob());
  engine = runtime(objectUrl, objectUrl);
  activeModel = { id: entry.id, handle, wasmUrl: objectUrl };
  setModelState(entry.id, { status: 'ready', percent: 100, cached: true, size: handle.size });
  return activeModel;
}

async function prepare(entry) {
  if (preparing || generating) return;
  setSelectedModel(entry.id);
  preparing = Promise.resolve().then(() => {
    const setup = () => getModel(entry, true);
    return navigator.locks ? navigator.locks.request('musa-local-setup', setup) : setup();
  });
  setModelState(entry.id, { status: 'downloading', percent: 0 });
  report('Preparing ' + entry.shortName + '…', 'Preparing');
  try {
    await preparing;
    refreshModelStatus();
    if (dialog.open) modelPicker.open = false;
  } catch (err) {
    setModelState(entry.id, { status: 'error', cached: false });
    report(err.message || 'Model setup could not finish. Check browser storage and retry.', 'Setup needed');
  } finally {
    preparing = null;
    renderModelDownloadList();
    if (dialog.open && !input.disabled) input.focus();
  }
}

async function inspectCache() {
  if (preparing || generating) return { ...modelStates };
  try {
    const probe = runtime('./vendor/wllama/v4.wasm', './vendor/wllama/v4-compat.wasm');
    const cached = await probe.modelManager.getModels();
    if (preparing || generating) return { ...modelStates };
    for (const entry of LOCAL_MODELS) {
      const model = cached.find(candidate => candidate.url === entry.url && (!entry.exactSize || candidate.size === entry.bytes));
      modelStates[entry.id] = { cached: !!model, size: model?.size || 0, status: model ? 'ready' : 'not-downloaded', percent: model ? 100 : 0 };
    }
    const state = { ...modelStates };
    window.musaLocalModelStatus = state;
    renderModelDownloadList();
    window.dispatchEvent(new CustomEvent('musa-local-cache-change', { detail: state }));
    refreshModelStatus();
    return state;
  } catch {
    report('Could not read offline model storage in this browser.', 'Setup needed');
    return { ...modelStates };
  }
}

async function openLocalChat(id) {
  if (!dialog.open) dialog.showModal();
  await inspectCache();
  if (preparing || generating || !dialog.open) return;
  const cached = LOCAL_MODELS.find(entry => modelStates[entry.id]?.cached);
  setSelectedModel(id || (modelStates[selectedLocalModel.id]?.cached ? selectedLocalModel.id : cached?.id));
  refreshModelStatus();
  modelPicker.open = !modelStates[selectedLocalModel.id]?.cached;
  if (!input.disabled) input.focus();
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
    messages: localChatPrompt([{ role: 'user', content: prompt }]), temperature: 0.2, max_tokens: 560,
    response_format: { type: 'json_schema', json_schema: { name: 'diagram_links', schema } }
  });
  if (result.choices[0]?.finish_reason === 'length') throw Error('The diagram exceeded the offline model limit. Try a smaller diagram.');
  return renderOfflineGraph(JSON.parse(result.choices[0].message.content));
}

async function generate(messages, modelId, onToken) {
  if (preparing || generating) throw Error('The on-device model is busy. Try again when it finishes.');
  generating = true;
  renderModelDownloadList();
  try {
    return await generateReply(messages, modelFor(modelId), onToken);
  } finally {
    generating = false;
    renderModelDownloadList();
    refreshModelStatus();
  }
}

async function generateReply(messages, entry, onToken) {
  const ready = await getModel(entry, false);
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
  const assisted = localChatPrompt(trimmed);
  report(entry.shortName + ' is replying…', 'Ready');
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
      const choice = chunk.choices[0];
      const part = choice?.delta?.content;
      if (part) { text += part; onToken?.(part, text); }
      else if (!text && choice?.message?.content) text = choice.message.content;
    }
    if (capped && text.trim()) {
      let suffix = '';
      let needsMore = true;
      try {
        // Keep the unfinished response even when the original prompt used
        // almost all of the context window.
        const request = await engine.tokenize(trimmed.at(-1).content);
        const followup = localChatPrompt([
          { role: 'user', content: await engine.detokenize(request.slice(0, 800)) },
          { role: 'assistant', content: text },
          { role: 'user', content: 'Continue from your last words. Finish the answer briefly, without repeating the introduction.' }
        ]);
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
  if (!text.trim()) {
    const retry = await engine.createChatCompletion({ messages: trimmed, max_tokens: 384, temperature: 0.3 });
    text = retry?.choices?.[0]?.message?.content || '';
  }
  if (!text.trim()) throw Error('The offline model returned an empty reply. Try a shorter prompt.');
  report('Ready for offline chat', 'Ready');
  return text;
}

window.musaLocalIsModel = id => LOCAL_MODELS.some(entry => entry.id === id);
window.musaLocalGetCacheStatus = inspectCache;
window.musaLocalGenerate = generate;
window.musaLocalPrepareModel = openLocalChat;

modelList.addEventListener('click', event => {
  const button = event.target.closest('[data-local-download]');
  if (!button || preparing || generating) return;
  const entry = modelFor(button.dataset.localDownload);
  if (modelStates[entry.id]?.cached) {
    setSelectedModel(entry.id);
    refreshModelStatus();
    modelPicker.open = false;
    input.focus();
  } else {
    void prepare(entry);
  }
});

input.addEventListener('input', updateComposer);
form.addEventListener('submit', async event => {
  event.preventDefault();
  const prompt = input.value.trim();
  if (!prompt || input.disabled) return;
  document.querySelector('#localHint')?.remove();
  const request = { role: 'user', content: prompt };
  const question = document.createElement('p');
  question.className = 'local-user';
  question.textContent = prompt;
  const reply = document.createElement('p');
  const template = document.querySelector('#replyPendingTemplate');
  reply.append(template.content.cloneNode(true));
  thread.append(question, reply);
  thread.scrollTop = thread.scrollHeight;
  input.value = '';
  try {
    const text = await generate([...localHistory, request], selectedLocalModel.id, (_delta, full) => {
      reply.textContent = full;
      thread.scrollTop = thread.scrollHeight;
    });
    const diagram = text.match(/^\x60\x60\x60musa-render\s+([\s\S]*?)\s+\x60\x60\x60$/);
    reply.textContent = text;
    if (diagram) {
      const graph = JSON.parse(diagram[1]);
      const labels = new Map(graph.nodes.map(node => [node.id, node.label]));
      reply.textContent = [graph.title, ...graph.edges.map(edge =>
        labels.get(edge.source) + (edge.label ? ' — ' + edge.label + ' → ' : ' → ') + labels.get(edge.target)
      )].join('\n');
    }
    localHistory.push(request, { role: 'assistant', content: text });
    document.querySelector('#localExport').disabled = false;
  } catch (err) {
    reply.textContent = err.message || 'The model could not reply. Try again.';
    input.value = prompt;
  } finally {
    updateComposer();
    thread.scrollTop = thread.scrollHeight;
    if (dialog.open && !input.disabled) input.focus();
  }
});

document.querySelector('#localExport').addEventListener('click', () => {
  if (!localHistory.length) return;
  const markdown = '# Musa AI · On-device chat\n\n' + localHistory.map(message =>
    '## ' + (message.role === 'user' ? 'You' : 'Musa AI') + '\n\n' + message.content
  ).join('\n\n');
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'musa-on-device-chat.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
document.querySelector('#authLocalBtn')?.addEventListener('click', () => openLocalChat());
document.querySelector('#sbLocalBtn').addEventListener('click', () => openLocalChat());
document.querySelector('#localClose').addEventListener('click', () => dialog.close());
window.addEventListener('online', inspectCache);
window.addEventListener('offline', inspectCache);
setSelectedModel(LOCAL_MODELS[0].id);
void inspectCache();
