import { Wllama } from '../../vendor/wllama/runtime.js';

const modelUrl = 'https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/resolve/c90975dbd40c0c7b275fefaae758c3415c906238/gemma-3-270m-it-Q4_K_M.gguf';
const modelBytes = 253115424;
const dialog = document.querySelector('#localChat');
const status = document.querySelector('#localStatus');
const progress = document.querySelector('#localProgress');
const retry = document.querySelector('#localRetry');
const input = document.querySelector('#localInput');
const send = document.querySelector('#localSend');
const thread = document.querySelector('#localThread');
const turns = [];
let engine, model, preparing, generating;

function report(message, summary) {
  status.textContent = message;
  for (const label of document.querySelectorAll('[data-local-summary]')) label.textContent = summary;
}

function runtime(url, compat) {
  const result = new Wllama({ default: url });
  result.setCompat({ wasm: compat });
  return result;
}

async function download() {
  if (!window.isSecureContext || !window.caches || !navigator.storage) {
    throw Error('Open Musa AI over HTTPS in a browser with offline storage.');
  }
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
  const ready = await probe.modelManager.getModelOrDownload({ url: modelUrl }, {
    progressCallback({ loaded }) {
      const percent = Math.min(100, Math.floor(loaded * 100 / modelBytes));
      if (!progress.hidden && progress.value === percent) return;
      progress.hidden = false;
      progress.value = percent;
      report('Downloading Gemma 3 · ' + percent + '% of 253 MB', percent + '%');
    }
  });
  if (ready.size !== modelBytes) {
    await ready.remove();
    throw Error('The download was incomplete. Retry to finish setup.');
  }
  const wasmBlob = URL.createObjectURL(await wasm.blob());
  engine = runtime(wasmBlob, wasmBlob);
  model = ready;
}

async function prepare() {
  if (preparing || model) return;
  preparing = true;
  retry.hidden = true;
  try {
    report('Checking offline files…', 'Preparing');
    if (navigator.locks) await navigator.locks.request('musa-local-setup', download);
    else await download();
    report('Ready for offline chat', 'Ready');
    send.disabled = !input.value.trim();
  } catch (err) {
    console.warn('Musa Local setup', err);
    report(!navigator.onLine ? 'Connect once to finish downloading Gemma 3.' :
      err.name === 'QuotaExceededError' ? 'Free some browser storage, then retry setup.' :
      'Setup could not finish. Check your connection and available browser storage.', 'Setup needed');
    retry.hidden = false;
  } finally {
    progress.hidden = true;
    preparing = false;
  }
}

for (const entry of document.querySelectorAll('[data-open-local]')) {
  entry.addEventListener('click', () => {
    dialog.showModal();
    input.focus();
    prepare();
  });
}
document.querySelector('#localClose').onclick = () => dialog.close();
retry.onclick = prepare;
input.oninput = () => { send.disabled = !model || generating || !input.value.trim(); };
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!send.disabled) document.querySelector('#localForm').requestSubmit();
  }
};

function bubble(text, role) {
  const node = document.createElement('p');
  node.className = 'local-' + role;
  node.setAttribute('aria-label', role === 'user' ? 'You' : 'Gemma');
  node.textContent = text;
  thread.append(node);
  thread.scrollTop = thread.scrollHeight;
  return node;
}

document.querySelector('#localForm').onsubmit = async event => {
  event.preventDefault();
  const content = input.value.trim();
  if (!content || generating || !model) return;
  generating = true;
  send.disabled = true;
  input.value = '';
  document.querySelector('#localHint')?.remove();
  const question = bubble(content, 'user');
  const reply = bubble('', 'assistant');
  try {
    report('Loading Gemma into memory…', 'Ready');
    if (!engine.isModelLoaded()) await engine.loadModel(model, { n_ctx: 2048, n_threads: 1, n_gpu_layers: 0 });
    const tokens = (await engine.tokenize(content)).length + 16;
    if (tokens > 1700) throw Error('Please shorten this message so it fits Gemma’s context.');
    let budget = 1700 - tokens;
    const messages = [{ role: 'user', content }];
    for (let i = turns.length - 1; i >= 0; i--) {
      budget -= turns[i].tokens;
      if (budget < 0) break;
      messages.unshift(...turns[i].messages);
    }
    report('Gemma is replying…', 'Ready');
    const stream = await engine.createChatCompletion({ messages, stream: true, max_tokens: 256, temperature: 0.65 });
    for await (const chunk of stream) {
      const part = chunk.choices[0]?.delta?.content;
      if (part) {
        reply.textContent += part;
        thread.scrollTop = thread.scrollHeight;
      }
    }
    if (!reply.textContent.trim()) throw Error('Gemma returned an empty reply. Try rephrasing your message.');
    turns.push({ messages: [{ role: 'user', content }, { role: 'assistant', content: reply.textContent }],
      tokens: tokens + (await engine.tokenize(reply.textContent)).length + 16 });
    report('Ready for offline chat', 'Ready');
  } catch (err) {
    console.warn('Musa Local chat', err);
    if (!input.value) input.value = content;
    if (!reply.textContent) { question.remove(); reply.remove(); }
    report(/shorten|empty reply/.test(err.message) ? err.message : 'Gemma could not reply on this device. Close other tabs and try again.', 'Ready');
  } finally {
    generating = false;
    input.oninput();
  }
};

if (!navigator.onLine) dialog.showModal();
window.addEventListener('online', prepare);
if (!navigator.connection?.saveData || !navigator.onLine) prepare();
else report('Open Musa Local to download Gemma 3 (253 MB).', '253 MB');
