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
    TextDecoder,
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

function loadAgent(extra = {}) {
  const ctx = {
    console,
    devLog: () => {},
    getSetting: (_k, d) => d,
    getMemory: () => '',
    getAutoMem: () => ({ items: [] }),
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
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(read('src/js/18-agent-tools.js'), ctx, { filename: 'src/js/18-agent-tools.js' });
  return ctx;
}

/* ── Provider dispatch ─────────────────────────────────────────── */

test('AI connection config stays local and is never cloud-pushed', () => {
  const ctx = loadDispatch();
  const cfg = {
    enabled: true,
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'sk-secret',
    model: 'big-model',
    utilityModel: 'fast-model',
  };
  ctx.setAIConfig(cfg);
  assert.equal(ctx.__store.get('musa_aiConnection_testuser'), JSON.stringify(cfg));
  assert.equal(ctx.__cloudCalls(), 0, 'config must not call setSetting/cloudPush');
  assert.deepEqual({ ...ctx.getAIConfig() }, cfg);
  assert.equal(ctx.aiConfigured(), true);

  /* Malformed storage falls back to safe defaults, never a partial key leak. */
  ctx.__store.set('musa_aiConnection_testuser', '{not json');
  assert.deepEqual({ ...ctx.getAIConfig() }, {
    enabled: false, baseUrl: '', apiKey: '', model: '', utilityModel: '',
  });
  assert.equal(ctx.aiConfigured(), false);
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

test('unknown tools are refused without touching settings', async () => {
  const ctx = loadAgent();
  const r = await ctx.executeAgentTool({ name: 'delete_everything', args: {} }, {});
  assert.equal(r.ok, false);
  assert.match(r.error, /Unknown tool/);
});

test('agent loop runs tools, injects results and stops after the final answer', async () => {
  const ctx = loadAgent();
  const executed = [];
  ctx.executeAgentTool = async (call) => {
    executed.push(call.name);
    return { ok: true, result: '42' };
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
  const result = await ctx.runAgentLoop({
    messages,
    firstText: await callModel(),
    callModel,
    signal: undefined,
  });
  assert.equal(result.text, 'The answer is 42.');
  assert.deepEqual(executed, ['calculator']);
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
