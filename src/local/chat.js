import { Wllama } from '../../vendor/wllama/runtime.js';

const LOCAL_MODELS = [
  { id: 'gemma-3-270m-it-q4', name: 'Gemma 3 · 270M IT', shortName: 'Gemma 3 · 270M', url: 'https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/resolve/c90975dbd40c0c7b275fefaae758c3415c906238/gemma-3-270m-it-Q4_K_M.gguf', bytes: 253115424, autoDownload: true },
  { id: 'gemma-3-1b-it-q4', name: 'Gemma 3 · 1B IT', shortName: 'Gemma 3 · 1B', url: 'https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf', bytes: 806000000, autoDownload: false },
  { id: 'gemma-3-4b-it-q4', name: 'Gemma 3 · 4B IT', shortName: 'Gemma 3 · 4B', url: 'https://huggingface.co/unsloth/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_K_M.gguf', bytes: 3000000000, autoDownload: false },
];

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

function isOffline() { return !navigator.onLine; }
function modelFor(id) { return LOCAL_MODELS.find(entry => entry.id === id) || LOCAL_MODELS[0]; }
function bytesLabel(bytes) { return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.round(bytes / 1e6) + ' MB'; }
function report(message, summary) {
  if (status) status.textContent = message;
  document.querySelectorAll('[data-local-summary]').forEach(label => { label.textContent = summary; });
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
}
async function download(id = selectedLocalModel.id) {
  selectedLocalModel = modelFor(id);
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
    }
  });
  if (ready.size !== selectedLocalModel.bytes && selectedLocalModel.autoDownload) {
    await ready.remove();
    throw Error('The download was incomplete. Retry to finish setup.');
  }
  const wasmBlob = URL.createObjectURL(await wasm.blob());
  engine = runtime(wasmBlob, wasmBlob);
  activeModel = { id: selectedLocalModel.id, handle: ready };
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
      if (progress) progress.hidden = true;
    }
  })();
  return preparing;
}
async function prepare() {
  try { await ensureModel(selectedLocalModel.id); }
  catch (err) {
    console.warn('Musa Local setup', err);
    report(!navigator.onLine ? 'Connect once to download ' + selectedLocalModel.name + '.' : 'Setup could not finish. Check storage and retry.', 'Setup needed');
    if (retry) retry.hidden = false;
  }
}
async function generate(messages, modelId, onToken) {
  if (!isOffline()) throw Error('Offline models are available only while disconnected.');
  const ready = await ensureModel(modelId);
  if (!ready || !engine) throw Error('The offline model is not ready yet.');
  if (!engine.isModelLoaded()) await engine.loadModel(ready.handle, { n_ctx: 2048, n_threads: 1, n_gpu_layers: 0 });
  const trimmed = Array.isArray(messages) ? messages.slice(-12).map(message => ({ role: message.role === 'assistant' ? 'assistant' : 'user', content: String(message.content || '') })) : [];
  const tokens = (await engine.tokenize(trimmed.map(m => m.content).join('\n'))).length;
  if (tokens > 1700) throw Error('Please shorten this message so it fits the offline model context.');
  report(selectedLocalModel.shortName + ' is replying…', 'Ready');
  const stream = await engine.createChatCompletion({ messages: trimmed, stream: true, max_tokens: 256, temperature: 0.65 });
  let text = '';
  for await (const chunk of stream) {
    const part = chunk.choices[0]?.delta?.content;
    if (part) { text += part; onToken?.(part, text); }
  }
  if (!text.trim()) throw Error('The offline model returned an empty reply.');
  report('Ready for offline chat', 'Ready');
  return text;
}

window.musaLocalModels = LOCAL_MODELS.map(({ id, name, shortName, bytes, autoDownload }) => ({ id, name, shortName, bytes, autoDownload }));
window.musaLocalIsModel = id => LOCAL_MODELS.some(entry => entry.id === id);
window.musaLocalGenerate = generate;
window.musaLocalPrepareModel = async id => { setSelectedModel(id); if (dialog && !dialog.open) dialog.showModal(); await prepare(); };
window.musaLocalSelectModel = window.musaLocalPrepareModel;

if (retry) retry.onclick = prepare;
if (dialog) dialog.addEventListener('close', () => { if (input) input.value = ''; });
document.querySelector('#localClose')?.addEventListener('click', () => dialog?.close());

window.addEventListener('online', () => { if (dialog?.open) dialog.close(); });
window.addEventListener('offline', () => report('Offline models are available in the model selector.', 'Offline models'));
setSelectedModel(LOCAL_MODELS[0].id);
if (isOffline()) report('Offline models are available in the model selector.', 'Offline models');
else if (selectedLocalModel.autoDownload) ensureModel(selectedLocalModel.id).catch(() => {});
