/* Pure regression tests for the optional OpenAI-compatible dispatcher and the
   approval-gated agent tools. Both fragments run in a tiny VM with stubbed
   globals — no DOM and no network required. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function loadDispatch(extra = {}) {
  const store = new Map();
  let cloudCalls = 0;
  const ctx = {
    console,
    URL, TextDecoder,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    userKey: base => 'musa_' + base + '_testuser',
    UTILITY_MODEL: 'gpt-5.4-nano',
    /* These must never be called by the connection config. */
    setSetting: () => { cloudCalls++; },
    cloudPush: () => { cloudCalls++; },
    puter: { ai: { chat: async () => ({ via: 'puter' }) } },
    fetch: async () => { throw new Error('fetch not configured'); },
    ...extra,
  };
  ctx.__store = store;
  ctx.__cloudCalls = () => cloudCalls;
  vm.createContext(ctx);
  vm.runInContext(read('src/js/01a-ai-dispatch.js'), ctx, { filename: 'src/js/01a-ai-dispatch.js' });
  return ctx;
}

function loadCloud(extra = {}) {
  const store = new Map();
  const toasts = [];
  const logs = [];
  let gets = 0, sets = 0, dels = 0, intervals = 0;
  const kv = {
    get: async () => { gets++; if (extra.getError) throw extra.getError; return extra.getValue === undefined ? null : extra.getValue; },
    set: async () => { sets++; },
    del: async () => { dels++; },
  };
  const ctx = {
    console, Date, JSON, Map, Set, Promise, String, Number, Array, Object, RegExp,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    user: 'u',
    devLog: (m, t) => logs.push([m, t]),
    toast: (...args) => toasts.push(args),
    setInterval: () => ++intervals,
    clearInterval: () => {},
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    $: () => null,
  };
  ctx.window = ctx;
  ctx.puter = { kv };
  ctx.__store = store;
  ctx.__toasts = toasts;
  ctx.__logs = logs;
  ctx.__kv = kv;
  ctx.__counts = () => ({ gets, sets, dels, intervals });
  vm.createContext(ctx);
  vm.runInContext(read('src/js/04-storage-sync-settings.js'), ctx, { filename: 'src/js/04-storage-sync-settings.js' });
  return ctx;
}

function loadAgent(extra = {}) {
  const ctx = {
    console,
    devLog: () => {},
    getSetting: (_k, d) => d,
    getMemory: () => '',
    getAutoMem: () => ({ items: [] }),
    tempChat: false,
    chatUsesPersonalization: () => true,
    saveToMemory: () => {},
    modelLabel: id => id,
    currentMode: 'norm',
    currentTone: 'default',
    selectedModel: 'test-model',
    chatMsgs: [],
    chatId: null,
    store: () => ({ chats: [] }),
    buildSysPrompt: () => 'system prompt',
    cleanDocText: s => String(s || '').trim(),
    cleanDocTitle: s => String(s || '').trim(),
    /* Web-fragment plumbing. Tests replace fetch/puter per case; the defaults
       make sure no test can accidentally reach a real network. */
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    toast: () => {},
    fetch: async () => { throw new Error('network disabled in tests'); },
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(read('src/js/18-agent-tools.js'), ctx, { filename: 'src/js/18-agent-tools.js' });
  vm.runInContext(read('src/js/18a-web-tools.js'), ctx, { filename: 'src/js/18a-web-tools.js' });
  return ctx;
}

test('temporary personalization controls prompt context and memory tools', async () => {
  const ctx = loadAgent({
    document: { body: { dataset: {} } },
    getSysPrompt: () => 'custom-instructions-marker',
    getMemory: () => 'saved-note-marker',
    getAutoMem: () => ({ items: [{ text: 'learned-memory-marker' }] }),
    getSetting: (key, fallback) => ({ agentmode: true, nickname: 'nickname-marker' })[key] ?? fallback,
  });
  const temporarySource = read('src/js/03-temp-chat-onboarding.js').split('function chatUsesPersonalization()')[1]
    .split('const temporaryPersonalizationPicker')[0];
  vm.runInContext('let temporaryPersonalized = false; function chatUsesPersonalization()' + temporarySource, ctx);
  const promptSource = read('src/js/13-prompts-followups-send.js').split('const _followupMenus')[0];
  vm.runInContext(promptSource, ctx);
  const hasTool = name => ctx.activeToolList().some(tool => tool.name === name);
  const markers = /custom-instructions-marker|saved-note-marker|learned-memory-marker|nickname-marker/;

  assert.match(ctx.buildSysPrompt(), markers);
  assert.equal(hasTool('remember'), true);
  ctx.tempChat = true;
  assert.doesNotMatch(ctx.buildSysPrompt(), markers);
  assert.equal(hasTool('search_memory'), false);
  assert.equal((await ctx.executeAgentTool({ name: 'search_memory', args: { query: 'marker' } }, {})).ok, false);
  assert.equal(hasTool('list_chats'), false);

  vm.runInContext('temporaryPersonalized = true', ctx);
  for (const marker of ['custom-instructions-marker', 'saved-note-marker', 'learned-memory-marker', 'nickname-marker']) {
    assert.ok(ctx.buildSysPrompt().includes(marker));
  }
  assert.equal(hasTool('search_memory'), true);
  assert.equal(hasTool('remember'), false);
  assert.equal((await ctx.executeAgentTool({ name: 'remember', args: { fact: 'private chat fact' } }, {})).ok, false);
});

/* ── Provider dispatch ─────────────────────────────────────────── */

test('AI connection config stays local and is never cloud-pushed', () => {
  const ctx = loadDispatch();
  const cfg = {
    enabled: true,
    provider: 'custom',
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'sk-secret',
    model: 'big-model',
    utilityModel: 'fast-model',
    corsProxy: 'direct',
  };
  ctx.setAIConfig(cfg);
  assert.equal(ctx.__store.get('musa_aiConnection_testuser'), JSON.stringify(cfg));
  assert.equal(ctx.__cloudCalls(), 0, 'config must not call setSetting/cloudPush');
  assert.deepEqual({ ...ctx.getAIConfig() }, cfg);
  assert.equal(ctx.aiConfigured(), true);

  /* Malformed storage falls back to safe defaults, never a partial key leak. */
  ctx.__store.set('musa_aiConnection_testuser', '{not json');
  assert.deepEqual({ ...ctx.getAIConfig() }, {
    enabled: false, provider: 'custom', baseUrl: '', apiKey: '', model: '', utilityModel: '', corsProxy: 'direct',
  });
  assert.equal(ctx.aiConfigured(), false);
});

test('NVIDIA NIM preset and legacy URL inference stay local-only', () => {
  const ctx = loadDispatch();
  /* Top-level `const` lives in the VM's global lexical scope, not on ctx. */
  const nim = vm.runInContext('AI_PROVIDERS.nvidia', ctx);
  assert.equal(nim.baseUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(nim.model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(nim.keyPlaceholder, 'nvapi-…');
  assert.equal(nim.corsProxy, 'corsfix', 'NIM needs a relay because NVIDIA sends no CORS headers');
  assert.deepEqual([...ctx.aiProviderModels('nvidia')].map(m => String(m.id)), [
    'nvidia/nemotron-3.5-lightning-30b-a3b',
    'nvidia/nemotron-3-ultra-550b-a55b',
    'mistralai/mistral-large-4-1t-a52b',
    'z-ai/glm-5.3-flash',
    'moonshotai/kimi-k3.1-pro',
  ]);

  const cfg = ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: nim.baseUrl,
    apiKey: 'nvapi-secret',
    model: nim.model,
    utilityModel: nim.model,
  });
  assert.equal(cfg.provider, 'nvidia');
  assert.equal(cfg.corsProxy, 'corsfix');
  assert.equal(ctx.__cloudCalls(), 0, 'a NIM key must never be cloud-pushed');

  /* A connection saved before the provider field existed is still recognised. */
  ctx.__store.set('musa_aiConnection_testuser', JSON.stringify({
    enabled: true,
    baseUrl: nim.baseUrl,
    apiKey: 'nvapi-old',
    model: nim.model,
  }));
  assert.equal(ctx.getAIConfig().provider, 'nvidia');
  assert.equal(ctx.getAIConfig().corsProxy, 'corsfix', 'legacy NIM connections get the relay automatically');

  /* "Custom" must stay custom even while the old gateway URL is still visible. */
  assert.equal(ctx.setAIConfig({ provider: 'custom', baseUrl: nim.baseUrl }).provider, 'custom');
  assert.equal(ctx.getAIConfig().corsProxy, 'direct');
});

test('a selected NIM model actually goes to the API', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
    model: 'nvidia/nemotron-3.5-bolt-e4b',
    utilityModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  });
  const cfg = ctx.getAIConfig();
  assert.equal(ctx.customApiModel('nvidia/nemotron-3-ultra-550b-a55b', cfg), 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(ctx.customApiModel('gpt-5.4-nano', cfg), 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(ctx.customApiModel('', cfg), 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(ctx.customApiModel('unlisted-id', cfg), 'nvidia/nemotron-3.5-lightning-30b-a3b');

  let captured = null;
  ctx.fetch = async (url, opts) => {
    captured = { url, opts };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'nim reply' } }] }) };
  };
  const res = await ctx.aiChat([{ role: 'user', content: 'hi' }], {
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  });
  assert.equal(captured.url,
    'https://proxy.corsfix.com/?sdk=1&url=' +
    encodeURIComponent('https://integrate.api.nvidia.com/v1/chat/completions'),
    'NIM calls must go through the Corsfix SDK endpoint');
  assert.equal(captured.opts.headers.Authorization, 'Bearer nvapi-1');
  assert.equal(JSON.parse(captured.opts.body).model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(res.text, 'nim reply');
});

test('tier routing prefers available chat models from each connection', () => {
  const ctx = loadDispatch();
  assert.equal(ctx.rankTierModels('instant', 'puter', ['openai/gpt-5.4-nano', 'gpt-5.5'])[0], 'openai/gpt-5.4-nano');
  assert.equal(ctx.rankTierModels('thinking', 'openai', ['gpt-4.1', 'o4-mini'])[0], 'o4-mini');
  assert.equal(ctx.rankTierModels('smart', 'openai', ['gpt-4.1', 'gpt-5.4'])[0], 'gpt-5.4');
  assert.equal(ctx.rankTierModels('smart', 'nvidia', ['z-ai/glm-5.3-flash', 'nvidia/nemotron-3-ultra-550b-a55b'])[0],
    'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(ctx.rankTierModels('smart', 'custom', ['some-random-id', 'text-embedding-model'], 'configured-model')[0],
    'configured-model');
});

test('BYOK uses discovered tier models and keeps the configured fallback', async () => {
  const ctx = loadDispatch({ AbortController, setTimeout, clearTimeout });
  const requests = [];
  ctx.fetch = async (url, options) => {
    requests.push({ url, options });
    return url.endsWith('/models')
      ? { ok: true, json: async () => ({ data: [{ id: 'gpt-5.4-nano' }, { id: 'qwen-thinking' }, { id: 'writer-pro' }] }) }
      : { ok: true, json: async () => ({ choices: [{ message: { content: 'Reply' } }] }) };
  };
  const cfg = ctx.setAIConfig({
    enabled: true, provider: 'custom', baseUrl: 'https://example.test/v1',
    apiKey: 'test-key', model: 'configured-model', utilityModel: 'utility-model',
  });
  await ctx.refreshConnectionCatalog(cfg);
  const models = ctx.connectionCatalogModels(cfg);
  for (const [tier, expected] of [['instant', 'gpt-5.4-nano'], ['thinking', 'qwen-thinking'], ['smart', 'writer-pro']]) {
    const model = ctx.rankTierModels(tier, 'custom', models, cfg.model)[0];
    await ctx.aiChat([], { model, chatModel: true }, cfg);
    assert.equal(JSON.parse(requests.at(-1).options.body).model, expected);
  }
  assert.equal(ctx.customApiModel('gpt-5.4-nano', cfg), 'utility-model');
  const other = { ...cfg, apiKey: 'other-key' };
  ctx.fetch = async () => ({ ok: false, status: 404 });
  await ctx.refreshConnectionCatalog(other);
  assert.equal(ctx.rankTierModels('smart', 'custom', ctx.connectionCatalogModels(other), other.model)[0], 'configured-model');
});

test('legacy NIM Bolt settings migrate to Lightning', () => {
  const ctx = loadDispatch();
  ctx.__store.set('musa_aiConnection_testuser', JSON.stringify({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-old',
    model: 'nvidia/nemotron-3.5-bolt-e4b',
    utilityModel: 'nvidia/nemotron-3.5-bolt-e4b',
  }));
  assert.equal(ctx.getAIConfig().model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(ctx.getAIConfig().utilityModel, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(ctx.setAIConfig({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-bolt-e4b' }).model,
    'nvidia/nemotron-3.5-lightning-30b-a3b');
});

test('Puter model quota is checked before invoking the SDK', async () => {
  let checkedModel = '';
  let sdkCalls = 0;
  const ctx = loadDispatch({
    selectedModel: 'gpt-5.4-nano',
    assertPuterModelAvailable: async model => { checkedModel = model; },
    puter: { ai: { chat: async () => { sdkCalls++; return { via: 'puter' }; } } },
  });
  await ctx.aiChat([{ role: 'user', content: 'hello' }]);
  assert.equal(checkedModel, 'gpt-5.4-nano');
  assert.equal(sdkCalls, 1);

  ctx.assertPuterModelAvailable = async () => { throw new Error('Puter usage limit reached.'); };
  await assert.rejects(() => ctx.aiChat([{ role: 'user', content: 'hello' }]), /Puter usage limit reached/);
  assert.equal(sdkCalls, 1, 'an exhausted model must not trigger the SDK limit dialog');
});

test('NVIDIA FLUX image generation uses NIM and returns a usable data URL', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
    model: 'nvidia/nemotron-3.5-bolt-e4b',
    corsProxy: 'corsfix',
  });
  let captured;
  ctx.fetch = async (url, opts) => {
    captured = { url, opts };
    return {
      ok: true,
      headers: { get: () => 'success' },
      json: async () => ({ artifacts: [{ base64: 'aGVsbG8=', finishReason: 'SUCCESS' }] }),
    };
  };

  const image = await ctx.generateNvidiaImage('A lighthouse at dusk');

  assert.equal(captured.url,
    'https://proxy.corsfix.com/?sdk=1&url=' +
    encodeURIComponent('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell'));
  assert.match(captured.opts.headers.Authorization, /^Bearer /);
  assert.deepEqual(JSON.parse(captured.opts.body), {
    prompt: 'A lighthouse at dusk', steps: 4, seed: 0, width: 1024, height: 1024,
  });
  assert.equal(image, 'data:image/jpeg;base64,aGVsbG8=');
});

test('NVIDIA FLUX errors are reported without exposing provider response bodies', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
  });
  ctx.fetch = async () => ({
    ok: false,
    status: 429,
    headers: { get: () => 'success' },
  });

  await assert.rejects(() => ctx.generateNvidiaImage('A lighthouse'), /NVIDIA image API HTTP 429/);
});

test('NIM receives conversation history and shared user context', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
    model: 'nvidia/nemotron-3.5-bolt-e4b',
  });
  const messages = [
    { role: 'system', content: '[USER] The user is Musa. [USER MEMORY] Prefers concise explanations.' },
    { role: 'user', content: 'I am building a game.' },
    { role: 'assistant', content: 'What kind of game?' },
    { role: 'user', content: 'Continue from where we left off.' },
  ];
  let captured;
  ctx.fetch = async (_url, opts) => {
    captured = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'continuing' } }] }) };
  };

  await ctx.aiChat(messages, { model: 'nvidia/nemotron-3.5-bolt-e4b' });

  assert.deepEqual(captured.messages, messages,
    'NIM requests must keep the system context and all loaded conversation turns');
});

test('direct NVIDIA calls explain the CORS relay instead of Failed to fetch', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    corsProxy: 'direct',
  });
  ctx.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(() => ctx.aiChat([{ role: 'user', content: 'hi' }], {}),
    /NVIDIA blocks browser requests \(CORS\).*Corsfix/);
});

test('Corsfix reports its own allowance separately from NVIDIA credits', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true,
    provider: 'nvidia',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-1',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  });
  ctx.fetch = async () => ({
    ok: false,
    status: 429,
    statusText: 'Too Many Requests',
    headers: { get: n => (n === 'x-corsfix-status' ? 'rate_limited' : null) },
    clone: () => ({ json: async () => ({ message: 'Rate limit reached' }) }),
  });
  await assert.rejects(() => ctx.aiChat([{ role: 'user', content: 'hi' }], {}),
    /Corsfix has reached its relay allowance/);
});

test('NVIDIA credit errors are distinguished from a missing upstream response', async () => {
  const ctx = loadDispatch();
  ctx.setAIConfig({
    enabled: true, provider: 'nvidia', baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: 'nvapi-private-key',
  });
  const response = (status, relay, body) => ({
    ok: false, status,
    headers: { get: name => name === 'x-corsfix-status' ? relay : null },
    json: async () => body,
  });
  ctx.fetch = async () => response(402, 'success', { message: 'nvapi-private-key' });
  await assert.rejects(() => ctx.aiChat([]), /^Error: NVIDIA NIM credits or account quota have run out\./);
  ctx.fetch = async () => response(502, 'no_response', {});
  await assert.rejects(() => ctx.aiChat([]), /^Error: Corsfix did not receive a response from NVIDIA NIM\./);
  ctx.fetch = async () => response(429, 'success', { error: { type: 'insufficient_quota', message: 'nvapi-private-key' } });
  await assert.rejects(() => ctx.aiChat([]), error => /credits or account quota/.test(error.message) && !error.message.includes('nvapi-private-key'));
  ctx.fetch = async () => response(429, 'success', {});
  await assert.rejects(() => ctx.aiChat([]), /receiving too many requests/);
});

test('OpenAI replies normalise into every shape the app parses', () => {
  const ctx = loadDispatch();
  const r = ctx.normalizeOpenAiReply({
    choices: [{ message: { content: 'Hello there' } }],
    usage: { total_tokens: 7 },
  });
  assert.equal(r.text, 'Hello there');
  assert.equal(r.content, 'Hello there');
  assert.equal(r.message.content, 'Hello there');
  assert.equal(r.choices[0].message.content, 'Hello there');
  assert.equal(r.choices[0].text, 'Hello there');
  assert.equal(r.output, 'Hello there');
  assert.equal(r.usage.total_tokens, 7);

  const parts = ctx.normalizeOpenAiReply({
    choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }],
  });
  assert.equal(parts.text, 'ab');
  assert.equal(ctx.normalizeOpenAiReply({ choices: [{ text: 'legacy' }] }).text, 'legacy');
  assert.equal(ctx.normalizeOpenAiReply({ content: 'plain' }).text, 'plain');
});

test('fast model mapping honours a configured utility model', () => {
  const ctx = loadDispatch();
  const cfg = { model: 'big-model', utilityModel: 'fast-model' };
  assert.equal(ctx.customApiModel('gpt-5.4-nano', cfg), 'fast-model');
  assert.equal(ctx.customApiModel('other-request', cfg), 'big-model');
  assert.equal(ctx.customApiModel('gpt-5.4-nano', { model: 'big-model', utilityModel: '' }), 'big-model');
});

test('SSE frames stream as text deltas and stop on [DONE]', async () => {
  const ctx = loadDispatch();
  const encoder = new TextEncoder();
  const sse = [
    'data: {"choices":[{"delta":{"content":"Hel"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"lo"}}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  const body = {
    getReader() {
      let done = false;
      return {
        async read() {
          if (done) return { done: true };
          done = true;
          return { done: false, value: encoder.encode(sse) };
        },
        releaseLock() {},
      };
    },
  };
  const out = [];
  for await (const chunk of ctx.openAiStream(body, { aborted: false })) out.push(chunk.text);
  assert.deepEqual(out, ['Hel', 'lo']);
});

test('aiChat uses Puter by default and fetch only when custom is enabled', async () => {
  const ctx = loadDispatch();
  const puterReply = await ctx.aiChat([{ role: 'user', content: 'hi' }], { model: 'm' });
  assert.deepEqual(puterReply, { via: 'puter' });

  ctx.setAIConfig({
    enabled: true,
    baseUrl: 'https://x.example/v1/',
    apiKey: 'sk-1',
    model: 'my-model',
  });
  let captured = null;
  ctx.fetch = async (url, opts) => {
    captured = { url, opts };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'custom reply' } }] }) };
  };
  const res = await ctx.aiChat([{ role: 'user', content: 'hi' }], { model: 'gpt-5.4-nano' });
  assert.equal(captured.url, 'https://x.example/v1/chat/completions');
  const body = JSON.parse(captured.opts.body);
  assert.equal(body.model, 'my-model');
  assert.equal(body.stream, false);
  assert.equal(captured.opts.headers.Authorization, 'Bearer sk-1');
  assert.equal(res.text, 'custom reply');

  /* Error status is preserved so the existing rate-limit detection still works. */
  ctx.fetch = async () => ({ ok: false, status: 429, text: async () => 'quota exceeded' });
  await assert.rejects(() => ctx.aiChat([], {}), /429/);
});

/* ── Low-balance cloud circuit breaker ─────────────────────────── */

test('a Puter low-balance response parks all cloud traffic', async () => {
  const low = new Error('Low Balance — Your account does not have enough funding to complete this request. puter-kvstore::get');
  const ctx = loadCloud({ getError: low });
  assert.equal(await ctx.cloudRev(), null);
  assert.equal(ctx.cloudSuspended(), true);
  assert.equal(ctx.__counts().gets, 1, 'only the first probe should reach Puter');
  assert.ok(ctx.__store.has('musa_cloud_lowbalance_u'), 'the pause must survive a reload');
  assert.equal(ctx.__toasts.length, 1, 'one explanatory notice, not a popup per tick');
  assert.match(ctx.__toasts[0][0], /cloud paused.*low balance/i);
  assert.equal(ctx.__toasts[0][4].label, 'Retry');

  await ctx.cloudPull('x');
  await ctx.cloudRev();
  await ctx.cloudPush('x', 1);
  await ctx.cloudDel('x');
  assert.deepEqual(ctx.__counts(), { gets: 1, sets: 0, dels: 0, intervals: 0 });

  ctx.startLiveSync();
  assert.equal(ctx.__counts().intervals, 0, 'the 10s poll must stay off while paused');
});

test('ordinary cloud errors do not disable sync', async () => {
  const ctx = loadCloud({ getError: new Error('network timeout') });
  assert.equal(await ctx.cloudPull('x'), null);
  assert.equal(ctx.cloudSuspended(), false);
  assert.equal(ctx.__toasts.length, 0);
  assert.equal(ctx.__counts().gets, 1);
});

test('a saved low-balance pause survives reload and can be retried', async () => {
  const ctx = loadCloud({ getValue: 0 });
  ctx.__store.set('musa_cloud_lowbalance_u', String(Date.now()));
  assert.equal(ctx.cloudSuspended(), true);
  assert.equal(await ctx.cloudPull('x'), null);
  assert.equal(ctx.__counts().gets, 0, 'no KV call at all after a reload');

  ctx.resumeCloudAfterLowBalance();
  assert.equal(ctx.cloudSuspended(), false);
  assert.equal(ctx.__store.has('musa_cloud_lowbalance_u'), false);
  assert.ok(ctx.__counts().gets >= 1, 'retry probes the cloud immediately');
  assert.ok(ctx.__counts().intervals >= 1, 'retry restarts the live poll');
});

/* ── Agent tools ───────────────────────────────────────────────── */

test('calculator evaluates safely and rejects injection', () => {
  const ctx = loadAgent();
  assert.equal(ctx.agentCalc('(12 + 8) * 3'), 60);
  assert.equal(ctx.agentCalc('2 ^ 8'), 256);
  assert.equal(ctx.agentCalc('10 % 3'), 1);
  assert.equal(ctx.agentCalc('-4 + 9'), 5);
  assert.equal(ctx.agentCalc('1 / 4'), 0.25);
  assert.throws(() => ctx.agentCalc('alert(1)'), /Only numbers/);
  assert.throws(() => ctx.agentCalc('1/0'), /Division by zero/);
  assert.throws(() => ctx.agentCalc('2+'), /Invalid expression/);
});

test('tool calls parse from fenced JSON and unknown blocks are ignored', () => {
  const ctx = loadAgent();
  const text = [
    'before',
    '```musa-tool',
    '{"name":"Calculator","args":{"expr":"1+2"}}',
    '```',
    '```tool',
    '[{"name":"search_memory","args":{"query":"x"}}]',
    '```',
    '```musa-tool',
    'not json',
    '```',
    '```musa-tool',
    '{"name":"no_args"}',
    '```',
    'after',
  ].join('\n');
  const calls = ctx.parseToolCalls(text);
  assert.deepEqual([...calls].map(c => c.name), ['calculator', 'search_memory', 'no_args']);
  assert.deepEqual({ ...calls[0].args }, { expr: '1+2' });
  const stripped = ctx.stripToolBlocks(text);
  assert.ok(stripped.includes('before') && stripped.includes('after'));
  assert.ok(!stripped.includes('musa-tool'));
});

test('tool calls parse from plain json fences, bare JSON lines and tool_calls', () => {
  const ctx = loadAgent();
  const text = [
    'Checking now.',
    '```json',
    '{"name":"web_search","args":{"query":"today\'s score"}}',
    '```',
    '{"tool":"visit_website","arguments":{"url":"https://example.com/a"}}',
    '```tool_calls',
    '{"tool_calls":[{"function":{"name":"calculator","arguments":"{\\"expr\\":\\"2+3\\"}"}}]}',
    '```',
    '```json',
    '{"notATool":"keep this example"}',
    '```',
  ].join('\n');
  /* VM objects have a different prototype, so copy into host-realm objects. */
  assert.deepEqual([...ctx.parseToolCalls(text)].map(c => ({ name: c.name, args: { ...c.args } })), [
    { name: 'web_search', args: { query: "today's score" } },
    { name: 'visit_website', args: { url: 'https://example.com/a' } },
    { name: 'calculator', args: { expr: '2+3' } },
  ]);
  const stripped = ctx.stripToolBlocks(text);
  assert.match(stripped, /Checking now\./);
  assert.match(stripped, /keep this example/, 'ordinary JSON code fences must not be eaten');
  assert.doesNotMatch(stripped, /musa-tool|tool_calls|"name":"web_search"/);
});

test('unknown tools are refused without touching settings', async () => {
  const ctx = loadAgent();
  const r = await ctx.executeAgentTool({ name: 'delete_everything', args: {} }, {});
  assert.equal(r.ok, false);
  assert.match(r.error, /Unknown tool/);
});

test('agent loop runs tools, injects results and stops after the final answer', async () => {
  const ctx = loadAgent({ getSetting: (key, fallback) => key === 'agentmode' ? true : fallback });
  const executed = [];
  const executeTool = ctx.executeAgentTool;
  ctx.executeAgentTool = async (call, run) => {
    executed.push(call.name);
    return executeTool(call, run);
  };
  const messages = [
    { role: 'system', content: 'system prompt' },
    { role: 'user', content: 'what is 6*7?' },
  ];
  let turn = 0;
  const callModel = async () => {
    turn++;
    if (turn === 1) return '```musa-tool\n{"name":"calculator","args":{"expr":"6*7"}}\n```';
    return 'The answer is 42.';
  };
  const steps = [];
  const result = await ctx.runAgentLoop({
    messages,
    report: (step, state) => steps.push({ step, state }),
    firstText: await callModel(),
    callModel,
    signal: undefined,
  });
  assert.equal(result.text, 'The answer is 42.');
  assert.deepEqual(executed, ['calculator']);
  assert.match(steps[0].step, /Queued.*Calculator/);
  assert.match(steps[1].step, /6\*7…$/);
  assert.match(steps[2].step, /done$/);
  assert.deepEqual(steps.map(entry => entry.state), ['queued', 'running', 'done']);
  assert.equal(result.trail.length, 1);
  assert.ok(messages.some(m => String(m.content).startsWith('TOOL RESULTS:')),
    'tool results must be injected into the local message array');
  assert.ok(!result.text.includes('musa-tool'));
});

test('agent loop is bounded by AGENT_MAX_STEPS', async () => {
  const ctx = loadAgent();
  ctx.executeAgentTool = async () => ({ ok: true, result: 'again' });
  const messages = [{ role: 'system', content: 's' }, { role: 'user', content: 'go' }];
  let calls = 0;
  const callModel = async () => {
    calls++;
    return '```musa-tool\n{"name":"calculator","args":{"expr":"1+1"}}\n```';
  };
  const result = await ctx.runAgentLoop({
    messages,
    firstText: await callModel(),
    callModel,
    signal: undefined,
  });
  assert.equal(calls, 5, 'one first turn plus four bounded loop turns');
  assert.equal(result.trail.length, 4);
  // Hitting the bound must report the work done, not render an empty reply.
  assert.match(result.text, /tool limit/);
  assert.match(result.text, /Calculator — 1\+1/);
  assert.ok(!result.text.includes('musa-tool'));
});

test('agent trail reports why a tool step failed', async () => {
  const ctx = loadAgent();
  ctx.executeAgentTool = async () => ({ ok: false, error: 'Web search could not reach any source right now (offline).' });
  const messages = [{ role: 'system', content: 's' }, { role: 'user', content: 'go' }];
  let turn = 0;
  const callModel = async () => (++turn === 1
    ? '```musa-tool\n{"name":"web_search","args":{"query":"news"}}\n```'
    : 'No results available.');
  const result = await ctx.runAgentLoop({
    messages,
    firstText: await callModel(),
    callModel,
    signal: undefined,
  });
  assert.equal(result.text, 'No results available.');
  assert.equal(result.trail.length, 1);
  assert.match(result.trail[0], /^Web search — news — Web search could not reach any source right now \(offline\)\.$/);
  assert.doesNotMatch(result.trail[0], /declined\/failed/);
});

/* ── Web tools ────────────────────────────────────────────────── */

test('active tool list follows the web access and agent mode switches', () => {
  const web = loadAgent();
  assert.deepEqual([...web.activeToolList()].map(t => t.name), ['web_search', 'visit_website']);

  const agent = loadAgent({ getSetting: (k, d) => k === 'agentmode' ? true : d });
  assert.equal(agent.activeToolList().length, 8, 'six local tools plus two web tools');
  assert.ok(agent.activeToolList().some(t => t.name === 'write_document'));

  const off = loadAgent({ getSetting: (k, d) => k === 'webaccess' ? false : d });
  assert.deepEqual([...off.activeToolList()].map(t => t.name), []);
});

test('web URLs are strictly public http(s)', () => {
  const ctx = loadAgent();
  assert.equal(ctx.safeWebUrl('example.com/a'), 'https://example.com/a');
  assert.equal(ctx.safeWebUrl('http://example.com'), 'http://example.com/');
  assert.equal(ctx.safeWebUrl('https://example.com/#frag'), 'https://example.com/');
  for (const bad of [
    'file:///etc/passwd', 'javascript:alert(1)', 'ftp://example.com',
    'http://localhost/x', 'http://127.0.0.1/', 'http://192.168.1.4',
    'http://10.0.0.2', 'http://169.254.1.1', 'http://[::1]/',
    'http://foo.local/', 'http://2130706433/',
  ]) assert.equal(ctx.safeWebUrl(bad), null, bad);
});

test('fetched HTML becomes bounded readable text', () => {
  const ctx = loadAgent();
  const html = '<html><head><title>Story</title><style>.x{color:red}</style></head>'
    + '<body><script>alert(1)</script><h1>Hi &amp; welcome</h1><p>Body&nbsp;text</p></body></html>';
  const text = ctx.htmlToWebText(html);
  assert.match(text, /Hi & welcome/);
  assert.match(text, /Body text/);
  assert.doesNotMatch(text, /alert\(1\)|color:red|<h1>/);
  assert.ok(ctx.htmlToWebText('x'.repeat(20000)).length <= 9000, 'page text must be clamped');
});

test('search tries DuckDuckGo Instant Answer after DuckDuckGo HTML', async () => {
  const seen = [];
  const ctx = loadAgent({
    fetch: async (url) => {
      seen.push(url);
      return { ok: true, status: 200, text: async () => JSON.stringify({
        AbstractURL: 'https://example.com/answer',
        AbstractText: 'A direct answer',
        RelatedTopics: [{ FirstURL: 'https://example.com/more', Text: 'More detail' }],
      }) };
    },
  });
  const r = await ctx.webSearch('test topic');
  assert.equal(r.ok, true);
  assert.equal(r.source, 'DuckDuckGo');
  assert.deepEqual([...r.results].map(x => x.url), ['https://example.com/answer', 'https://example.com/more']);
  assert.ok(seen.some(u => u.includes('api.duckduckgo.com')), 'Instant Answer fallback must still be tried');
});

/* A trimmed fixture in the exact shape r.jina.ai produces for DDG HTML. */
const JINA_DDG_FIXTURE = [
  'Title: Chelsea vs Leeds Premier League Nov 21 2026 final score at DuckDuckGo',
  '',
  'Markdown Content:',
  '## [Chelsea 1-4 Leeds (Nov 21, 2026) Final Score - ESPN](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.espn.com%2Fsoccer%2Fmatch%2F_%2FgameId%2F401879236%2Fleeds%2Dunited%2Dchelsea&rut=abc)',
  '',
  '[![Image 1](https://external-content.duckduckgo.com/ip3/www.espn.com.ico)](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.espn.com%2Fsoccer%2Fmatch%2F_%2FgameId%2F401879236%2Fleeds%2Dunited%2Dchelsea&rut=abc)[www.espn.com/soccer/match/_/gameId/401879236/leeds-united-chelsea](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.espn.com%2Fsoccer%2Fmatch%2F_%2FgameId%2F401879236%2Fleeds%2Dunited%2Dchelsea&rut=abc)',
  '',
  '[Game summary of the **Chelsea****vs**. **Leeds** United English **Premier****League** game, **final****score** 1-4, from November **21**, **2026** on ESPN.](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.espn.com%2Fsoccer%2Fmatch%2F_%2FgameId%2F401879236%2Fleeds%2Dunited%2Dchelsea&rut=abc)',
  '',
  '## [Fox Sports boxscore](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.foxsports.com%2Fsoccer%2Fboxscore&rut=def)',
  '',
  '[See how **Chelsea****vs**. **Leeds** United ended, **final****score** 1-4.](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.foxsports.com%2Fsoccer%2Fboxscore&rut=def)',
].join('\n');

test('Jina-rendered DuckDuckGo results decode to real, safe source URLs', () => {
  const ctx = loadAgent();
  assert.equal(ctx.decodeDdgUrl('https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.espn.com%2Fscore&rut=x'), 'https://www.espn.com/score');
  assert.equal(ctx.decodeDdgUrl('//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa'), 'https://example.com/a');
  assert.equal(ctx.decodeDdgUrl('https://example.com/direct'), 'https://example.com/direct');
  assert.equal(
    ctx.decodeDdgUrl('https://duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1%2Fadmin'),
    'https://duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1%2Fadmin',
    'a private uddg target must not be followed',
  );

  const parsed = ctx.parseJinaDdg(JINA_DDG_FIXTURE);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'Chelsea 1-4 Leeds (Nov 21, 2026) Final Score - ESPN');
  assert.equal(parsed[0].url, 'https://www.espn.com/soccer/match/_/gameId/401879236/leeds-united-chelsea');
  assert.match(parsed[0].snippet, /Chelsea vs\. Leeds United English Premier League game, final score 1-4/);
  assert.doesNotMatch(parsed[0].snippet, /Image 1|external-content|www\.espn\.com\/soccer/);
  assert.equal(parsed[1].url, 'https://www.foxsports.com/soccer/boxscore');
});

test('DuckDuckGo HTML search runs first without calling Puter', async () => {
  const seen = [];
  const puterCalls = [];
  const ctx = loadAgent({
    puter: {
      ai: { chat: async () => { puterCalls.push('chat'); } },
      net: { fetch: async () => { puterCalls.push('fetch'); } },
    },
    fetch: async (url) => {
      seen.push(url);
      return { ok: true, status: 200, text: async () => url.includes('r.jina.ai/https://html.duckduckgo.com/html/')
        ? JINA_DDG_FIXTURE
        : JSON.stringify({ RelatedTopics: [] }) };
    },
  });
  const r = await ctx.webSearch('Chelsea vs Leeds Premier League Nov 21 2026 final score');
  assert.equal(r.ok, true);
  assert.equal(r.source, 'DuckDuckGo web results');
  assert.match(r.results[0].title, /1-4/);
  assert.deepEqual(puterCalls, []);
  assert.equal(seen.length, 1);
  assert.match(seen[0], /r\.jina\.ai\/https:\/\/html\.duckduckgo\.com\/html\/\?q=/);
});

test('search failures name the sources that failed', async () => {
  const ctx = loadAgent({ fetch: async () => { throw new Error('offline'); } });
  const r = await ctx.webSearch('anything');
  assert.equal(r.ok, false);
  assert.match(r.error, /DuckDuckGo HTML: offline/);
  assert.match(r.error, /Wikipedia: offline/);
});

test('ordinary web-shaped questions silently trigger the same search path', () => {
  const ctx = loadAgent({ getSetting: (k, d) => k === 'webaccess' ? true : d });
  assert.equal(ctx.shouldAutoWebSearch('search for the User-Pays Model'), true);
  assert.equal(ctx.shouldAutoWebSearch('Chelsea vs Leeds final score'), true);
  assert.equal(ctx.shouldAutoWebSearch('do you know about the User-Pays Model?'), true);
  assert.equal(ctx.shouldAutoWebSearch('what is the latest Bun release?'), true);
  assert.equal(ctx.shouldAutoWebSearch('/search bunny'), false, 'explicit commands already searched');
  assert.equal(ctx.shouldAutoWebSearch('write a poem about rain'), false);
  assert.equal(ctx.shouldAutoWebSearch('what is your name?'), false);
  assert.equal(ctx.shouldAutoWebSearch('what is 2 + 2?'), false);
  assert.equal(ctx.shouldAutoWebSearch('base [WEB RESULTS — test] already'), false);
  assert.equal(ctx.autoSearchQuery('hey Musa, please search the web for the User-Pays Model'), 'the User-Pays Model');

  const off = loadAgent({ getSetting: (k, d) => k === 'webaccess' ? false : d });
  assert.equal(off.shouldAutoWebSearch('latest score'), false);
});

test('auto web search attaches results quietly and retries a shorter query', async () => {
  const queries = [];
  const toasts = [];
  const ctx = loadAgent({ toast: m => toasts.push(m) });
  ctx.webSearch = async q => {
    queries.push(q);
    if (queries.length === 1) return { ok: false, error: 'source timeout' };
    return { ok: true, source: 'DuckDuckGo web results',
      results: [{ title: 'R', url: 'https://r.example/x', snippet: 's' }] };
  };
  const out = await ctx.autoWebPrompt('base', 'what is the latest score for Chelsea vs Leeds?');
  assert.deepEqual(queries, [
    'the latest score for Chelsea vs Leeds',
    'latest score for Chelsea vs Leeds',
  ]);
  assert.match(out, /^base\n\n\[WEB RESULTS — DuckDuckGo web results\]/);
  assert.match(out, /r\.example\/x/);
  assert.deepEqual(toasts, [], 'automatic search must stay silent');
});

test('agent loop does not repeat a web search already attached to the prompt', async () => {
  let searches = 0;
  const ctx = loadAgent();
  ctx.webSearch = async () => { searches++; return { ok: true, results: [] }; };
  const messages = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'base\n\n[WEB RESULTS — test]\nAlready here.' },
  ];
  const r = await ctx.runAgentLoop({
    messages,
    firstText: '{"name":"web_search","args":{"query":"again"}}',
    callModel: async () => 'Done.',
  });
  assert.equal(searches, 0, 'a second lookup would look like the assistant gave up');
  assert.equal(r.text, 'Done.');
});

test('Wikipedia opensearch is the last-resort free source', async () => {
  const ctx = loadAgent({
    fetch: async (url) => ({
      ok: true,
      text: async () => url.includes('duckduckgo')
        ? JSON.stringify({ RelatedTopics: [] })
        : JSON.stringify(['q', ['Alpha', 'Beta'], ['desc a', 'desc b'],
          ['https://en.wikipedia.org/wiki/Alpha', 'https://en.wikipedia.org/wiki/Beta']]),
    }),
  });
  const r = await ctx.webSearch('alpha');
  assert.equal(r.ok, true);
  assert.equal(r.source, 'Wikipedia');
  assert.equal(r.results.length, 2);
});

test('page reading prefers puter.net.fetch and clamps hostile pages', async () => {
  let direct = 0;
  const ctx = loadAgent({
    puter: { net: { fetch: async (url, opts) => {
      assert.equal(url, 'https://example.com/story');
      assert.ok(opts.signal, 'the abort signal must reach the fetch');
      return { ok: true, status: 200, text: async () => '<html><head><title>Story</title></head>'
        + '<body><script>bad()</script><p>' + 'word '.repeat(4000) + '</p></body></html>' };
    } } },
    fetch: async () => { direct++; throw new Error('no direct fetch'); },
  });
  const r = await ctx.visitWebpage('example.com/story');
  assert.equal(r.ok, true);
  assert.equal(r.source, 'Puter');
  assert.equal(r.page.title, 'Story');
  assert.ok(r.page.text.length <= 9000);
  assert.doesNotMatch(r.page.text, /bad\(\)/);
  assert.equal(direct, 0);
});

test('unsafe page URLs are refused before any network call', async () => {
  let called = false;
  const ctx = loadAgent({ fetch: async () => { called = true; throw new Error('no network'); } });
  const r = await ctx.visitWebpage('http://127.0.0.1/admin');
  assert.equal(r.ok, false);
  assert.match(r.error, /safe public web address/);
  assert.equal(called, false);
});

test('web tools dispatch through the allow-list without an approval prompt', async () => {
  const approvals = [];
  const ctx = loadAgent({ getSetting: (k, d) => k === 'agentmode' ? true : d });
  /* Override AFTER loading: fragment function declarations own the global
     names until we replace them here. */
  ctx.confirmAgentTool = async (name) => { approvals.push(name); return true; };
  ctx.webSearch = async () => ({ ok: true, source: 'test',
    results: [{ title: 'R', url: 'https://r.example/x', snippet: 's' }] });
  ctx.visitWebpage = async (u) => ({ ok: true, source: 'test',
    page: { url: u, title: 'T', text: 'body' } });
  const s = await ctx.executeAgentTool({ name: 'web_search', args: { query: 'hello' } }, {});
  assert.equal(s.ok, true);
  assert.match(s.note, /r\.example\/x/);
  const v = await ctx.executeAgentTool({ name: 'visit_website', args: { url: 'https://example.com' } }, {});
  assert.equal(v.ok, true);
  assert.match(v.note, /Source: https:\/\/example\.com/);
  assert.deepEqual(approvals, [], 'read-only web tools must never be blocked by an approval modal');

  const w = await ctx.executeAgentTool({ name: 'remember', args: { fact: 'Likes tea' } }, {});
  assert.equal(w.ok, true);
  assert.deepEqual(approvals, ['remember'], 'state-changing tools stay approval-gated');
});

test('web tools are unavailable when web access is switched off', async () => {
  const ctx = loadAgent({ getSetting: (k, d) => k === 'webaccess' ? false : d });
  const r = await ctx.executeAgentTool({ name: 'web_search', args: { query: 'x' } }, {});
  assert.equal(r.ok, false);
  assert.match(r.error, /Unknown tool/);
});

test('Connection routing identifies exact official origins and validates requests before sending keys', async () => {
  let count = 0;
  const ctx = loadDispatch({ fetch: async () => { count++; return {ok:true}; } });
  assert.equal(ctx.inferAIProvider('https://example.org/api.openai.com'), 'custom');
  assert.equal(ctx.inferAIProvider('https://api.openai.com/v1'), 'openai');
  for (const url of ['http://example.org/v1', 'https://user@example.org/v1', 'https://example.org/v1?key=test']) {
    await assert.rejects(ctx.relayFetch(url, {}, 'direct'));
  }
  await assert.rejects(ctx.relayFetch('http://localhost:8080/v1', {}, 'corsfix'));
  assert.equal(count, 0);
  await ctx.relayFetch('http://localhost:8080/v1', {}, 'direct');
  assert.equal(count, 1);
});

test('Missing identity cannot open a shared fallback account', () => {
  const auth = read('src/js/05-auth-sidebar-mindmap.js');
  const ctx = vm.createContext({});
  vm.runInContext(auth.slice(auth.indexOf('function accountIdFor'), auth.indexOf('async function sessionCheck')), ctx);
  for (const value of [null, {}, {username:'   '}, {username:'anon'}]) {
    assert.throws(() => ctx.accountIdFor(value), /verify/);
  }
  assert.equal(ctx.accountIdFor({username:'alex', email:'alex@example.org'}), 'alex');
  assert.equal(ctx.accountIdFor({email:'alex@example.org'}), 'alex@example.org');
});

test('Provider previews leave the saved connection and key untouched', () => {
  const ctx = loadDispatch();
  const stored = ctx.setAIConfig({provider:'openai', apiKey:'fake-key', enabled:true, baseUrl:'https://api.openai.com/v1'});
  ctx.readConnectionFromUI = () => stored;
  ctx.syncConnectionUI = () => {};
  ctx.connectionStatus = () => {};
  const settings = read('src/js/03-temp-chat-onboarding.js');
  vm.runInContext(settings.slice(settings.indexOf('function applyAIProviderPreset'), settings.indexOf('function readConnectionFromUI')), ctx);
  for (const provider of ['custom', 'nvidia']) {
    const preview = ctx.applyAIProviderPreset(provider);
    assert.equal(preview.apiKey, '');
    assert.equal(ctx.getAIConfig().apiKey, 'fake-key');
    assert.equal(ctx.getAIConfig().provider, 'openai');
  }
});
