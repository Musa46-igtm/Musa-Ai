/* Pure regression tests for the real document exporters and the follow-up
   parser. These run the compiled classic fragment in a tiny VM with no DOM —
   the writers are deliberately dependency-free. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('flowchart wording consistently maps to the interactive diagram card', () => {
  const prompt = read('src/ts/13-prompts-followups-send.ts');
  assert.match(prompt, /"flow chart", "flow-chart", and "flowchart" requests as the same request/);
  assert.match(prompt, /create a Musa Render type "diagram" card/);
});

test('profile stays on Home and Home/New chat navigation does not duplicate', () => {
  const styles = read('src/css/19-product.css');
  assert.match(styles, /body:not\(\.on-welcome\) #main > header #threadProfile \{ display: none !important; \}/);
  assert.match(styles, /body\.on-welcome #main\[data-page="welcome"\] > header #threadProfile/);
  assert.match(styles, /body:not\(\.on-welcome\) :is\(#sidebar #navHome, #workspaceRail \[data-target="navHome"\]\) \{ display: none; \}/);
  assert.match(styles, /body\.on-welcome :is\(#sidebar #newChatBtn, #workspaceRail \[data-target="newChatBtn"\]\) \{ display: none; \}/);
});

function loadFragment(rel, extra = {}) {
  const ctx = { Blob, TextEncoder, console, ...extra };
  vm.createContext(ctx);
  vm.runInContext(read(rel), ctx, { filename: rel });
  return ctx;
}

/* Pull pure helpers out of a DOM-heavy fragment without booting the app. */
function loadHelpers(rel, names, extra = {}) {
  const src = read(rel);
  let code = '';
  for (const name of names) {
    let start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' is missing from ' + rel);
    if (src.slice(Math.max(0, start - 6), start) === 'async ') start -= 6;
    let i = src.indexOf('{', start), depth = 0;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) { i++; break; }
    }
    code += src.slice(start, i) + '\n';
  }
  const ctx = { console, ...extra };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx;
}

const SAMPLE = [
  '# Quarterly Report',
  '',
  'A paragraph with **bold**, *italic*, `code` and a [link](https://example.com).',
  '',
  '## Highlights',
  '- First item',
  '- Second item',
  '',
  '> A memorable quote.',
  '',
  '---',
  '',
  '```js',
  'const answer = 42;',
  '```',
  '',
  '| Name | Value |',
  '| --- | --- |',
  '| A | 1 |',
  '| B | 2 |',
].join('\n');

test('markdown is parsed into structured document blocks', () => {
  const ctx = loadFragment('src/js/17-doc-export.js');
  const blocks = ctx.parseDocBlocks(SAMPLE);
  const kinds = blocks.map(b => b.kind);
  assert.deepEqual([...kinds.slice(0, 6)], ['heading', 'para', 'heading', 'list', 'quote', 'rule']);
  assert.ok(kinds.includes('code') && kinds.includes('table'));
  const inline = blocks[1].runs;
  assert.ok(inline.some(r => r.bold && r.text === 'bold'));
  assert.ok(inline.some(r => r.italic && r.text === 'italic'));
  assert.ok(inline.some(r => r.code && r.text === 'code'));
  assert.ok(inline.some(r => r.href === 'https://example.com'));
});

test('DOCX is a real OOXML package with styles, numbering and a footer', async () => {
  const ctx = loadFragment('src/js/17-doc-export.js');
  const blob = await ctx.buildDocxBlob('Quarterly Report', SAMPLE);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const buf = Buffer.from(await blob.arrayBuffer());

  /* ZIP local header, then the central directory listing every part. */
  assert.equal(buf.subarray(0, 4).toString('hex'), '504b0304');
  const names = [];
  for (let i = 0; i < buf.length - 4; i++) {
    if (buf.readUInt32LE(i) !== 0x02014b50) continue;
    const len = buf.readUInt16LE(i + 28);
    names.push(buf.subarray(i + 46, i + 46 + len).toString());
  }
  for (const part of [
    '[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml',
    'word/numbering.xml', 'word/_rels/document.xml.rels', 'word/footer1.xml',
    'docProps/core.xml', 'docProps/app.xml',
  ]) assert.ok(names.includes(part), 'missing DOCX part: ' + part);

  const xml = buf.toString('utf8');
  assert.match(xml, /<w:pStyle w:val="Heading2"\/>/);
  assert.match(xml, /<w:numId w:val="[12]"\/>/);
  assert.match(xml, /<w:hyperlink r:id=/);
  assert.match(xml, /w:instr="PAGE"/);
  assert.doesNotMatch(xml, /\[DOCUMENT\]|\[CONTENT\]/);
});

test('PDF is a real paginated file with a valid cross-reference table', async () => {
  const ctx = loadFragment('src/js/17-doc-export.js');
  const blob = await ctx.buildPdfBlob('Quarterly Report', SAMPLE);
  assert.equal(blob.type, 'application/pdf');
  const text = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  assert.match(text, /^%PDF-1\.4/);
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.equal((text.match(/\/Type \/Page\b/g) || []).length, 1);
  assert.equal((text.match(/\/Type \/Font/g) || []).length, 5);
  assert.match(text, /\/BaseFont \/Helvetica-Bold/);
  assert.match(text, /\/BaseFont \/Courier/);

  const at = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(at, at + 4), 'xref');
  const lines = text.slice(at).split('\n');
  const count = Number(lines[1].split(' ')[1]) - 1;
  for (let i = 1; i <= count; i++) {
    const off = Number(lines[2 + i].slice(0, 10));
    assert.ok(text.slice(off).startsWith(i + ' 0 obj'), 'bad xref offset for object ' + i);
  }
});

test('follow-up JSON accepts fences, prose and nested brackets', () => {
  const src = read('src/js/13-prompts-followups-send.js');
  const m = /function parseFollowupJson\(raw\) \{[\s\S]*?\n\}/.exec(src);
  assert.ok(m, 'parseFollowupJson missing');
  const ctx = { JSON, String, Array };
  vm.createContext(ctx);
  vm.runInContext(m[0], ctx);
  const cases = [
    '["a", "b", "c"]',
    '```json\n["a", "b"]\n```',
    'Here you go:\n["What is [X]?", "why?"]\nHope that helps.',
    '{"not": "an array"}',
    'no array here',
  ];
  assert.deepEqual(ctx.parseFollowupJson(cases[0]), ['a', 'b', 'c']);
  assert.deepEqual(ctx.parseFollowupJson(cases[1]), ['a', 'b']);
  assert.deepEqual(ctx.parseFollowupJson(cases[2]), ['What is [X]?', 'why?']);
  assert.equal(ctx.parseFollowupJson(cases[3]), null);
  assert.equal(ctx.parseFollowupJson(cases[4]), null);
});

test('profile sidebar shows the full name and falls back to username', () => {
  const ctx = loadHelpers('src/js/03-temp-chat-onboarding.js', ['profileSidebarName']);
  assert.equal(ctx.profileSidebarName({ fullName: '  Musa   Musa46  ', username: 'musa46' }, 'account@example.com'), 'Musa Musa46');
  assert.equal(ctx.profileSidebarName({ fullName: '', username: 'musa46' }, 'account@example.com'), 'musa46');
  assert.equal(ctx.profileSidebarName({ fullName: '', username: '' }, 'account@example.com'), 'account');
});

test('project sync merges edits while project deletions stay deleted', () => {
  const ctx = loadHelpers('src/js/18-projects.js', ['normalizeProjectIndex', 'mergeProjectIndex']);
  ctx.PROJECT_FILE_LIMIT = 5;
  const merged = ctx.mergeProjectIndex(
    { projects: [{ id: 'keep', name: 'Local edit', updatedAt: 20 }, { id: 'remove', name: 'Old', updatedAt: 30 }], deleted: ['deleted-locally'] },
    { projects: [{ id: 'keep', name: 'Cloud copy', updatedAt: 10 }, { id: 'deleted-locally', name: 'Old copy', updatedAt: 40 }], deleted: ['remove'] },
  );
  assert.equal(merged.projects.find(project => project.id === 'keep').name, 'Local edit');
  assert.equal(merged.projects.some(project => project.id === 'remove'), false);
  assert.equal(merged.projects.some(project => project.id === 'deleted-locally'), false);
  assert.ok(merged.deleted.includes('remove') && merged.deleted.includes('deleted-locally'));
});

test('project sync publishes an index only after a successful read and body write', async () => {
  const indexKey = 'musa_projects_test-user';
  const bodyKey = 'musa_project_test-user_demo';
  const local = new Map([
    ['musa_projects_local_test-user', JSON.stringify({ projects: [{ id: 'demo', name: 'Demo', updatedAt: 40, createdAt: 30 }] })],
    ['musa_project_local_test-user_demo', JSON.stringify({ id: 'demo', name: 'Demo', updatedAt: 40, createdAt: 30 })],
  ]);
  const writes = [];
  let readAvailable = false;
  let bodyAvailable = false;
  const puter = { kv: { async get() {
    if (!readAvailable) throw new Error('Temporary connection failure');
    return null;
  } } };
  const context = vm.createContext({
    user: 'test-user',
    window: { puter },
    puter,
    navigator: { onLine: true },
    localStorage: {
      getItem: key => local.get(key),
      setItem: (key, value) => local.set(key, value),
    },
    $: () => null,
    cloudSuspended: () => false,
    markCloudLowBalance() {},
    devLog() {},
    bumpCloudVersion() {},
    async cloudPush(key) {
      writes.push(key);
      return key !== bodyKey || bodyAvailable;
    },
  });
  const storage = read('src/js/04-storage-sync-settings.js');
  vm.runInContext(storage.slice(storage.indexOf('async function cloudPull('), storage.indexOf('async function cloudDel(')), context);
  const projects = read('src/js/18-projects.js');
  vm.runInContext(projects.slice(0, projects.lastIndexOf('wireProjects();')), context);

  await context.syncProjectsFromCloud();
  assert.deepEqual(writes, []);

  readAvailable = true;
  await context.syncProjectsFromCloud();
  assert.deepEqual(writes.splice(0), [bodyKey]);

  bodyAvailable = true;
  await context.syncProjectsFromCloud();
  assert.deepEqual(writes, [bodyKey, indexKey]);
});

test('project prompt context keeps instructions scoped and reference text bounded', () => {
  const ctx = loadHelpers('src/js/18-projects.js', ['projectContextText', 'projectIdForPrompt']);
  ctx.PROJECT_CONTEXT_CHARS = 36000;
  ctx.PROJECT_INSTRUCTION_CHARS = 3000;
  const context = ctx.projectContextText({
    name: 'Biology',
    instructions: 'Use plain language.',
    files: [{ name: 'notes.txt', text: 'abcdefghij' }],
  }, 5);
  assert.match(context, /PROJECT WORKSPACE: Biology/);
  assert.match(context, /Use plain language\./);
  assert.match(context, /PROJECT REFERENCE MATERIAL/);
  assert.match(context, /abcde/);
  assert.doesNotMatch(context, /fghij/);
  assert.equal(ctx.projectContextText(null), '');
  assert.equal(ctx.projectIdForPrompt({ projectId: 'p1' }, 'p2'), 'p1');
  assert.equal(ctx.projectIdForPrompt({ projectId: null }, 'p2'), null);
  assert.equal(ctx.projectIdForPrompt(null, 'p1'), 'p1');
  assert.equal(ctx.projectIdForPrompt(null, null), null);
});

test('Puter quota preflight blocks exhausted models before SDK dispatch', async () => {
  const ctx = loadHelpers('src/js/01-usage-model-catalog.js', [
    'puterLimitForModel', 'refreshPuterLimitCache', 'assertPuterModelAvailable', 'isPuterUsageLimitError',
  ]);
  ctx.window = ctx;
  ctx.user = 'test-user';
  ctx.puter = { ai: { getLimits: async () => ctx._limitCache } };
  ctx.aiConfigured = () => false;
  ctx.LIMIT_NET_MIN_MS = 30000;
  ctx._limitsApiMissing = false;
  ctx._limitRefreshPromise = null;
  ctx._limitInFlight = false;
  ctx._limitCacheTs = Date.now();
  ctx._limitCache = { 'gpt-test': { remaining: 0, limit: 10 } };
  await assert.rejects(() => ctx.assertPuterModelAvailable('gpt-test'), /Puter usage limit reached/);
  assert.equal(ctx.isPuterUsageLimitError(new Error('Puter usage limit reached for the selected model.')), true);
  assert.equal(ctx.isPuterUsageLimitError(new Error('Daily quota exceeded.')), true);
  ctx._limitCache['gpt-test'].remaining = 1;
  await assert.doesNotReject(() => ctx.assertPuterModelAvailable('gpt-test'));
});

test('provider quota responses stay classified as rate limits', () => {
  const ctx = loadHelpers('src/js/06-theme-model-selector.js', ['isRateLimitError']);
  assert.equal(ctx.isRateLimitError('limit exceeded'), true);
  assert.equal(ctx.isRateLimitError('insufficient_quota'), true);
  assert.equal(ctx.isRateLimitError('quota exceeded'), true);
});

test('card repair accepts valid JSON surrounded by model prose', () => {
  const ctx = loadHelpers('src/js/10-render-message.js', ['parseRepairJson']);
  const repaired = ctx.parseRepairJson('Fixed card:\n```json\n{"card":{"version":1,"type":"diagram"}}\n```');
  assert.equal(repaired.card.type, 'diagram');
  assert.throws(() => ctx.parseRepairJson('No structured card returned'));
});

test('mobile settings keep General first and expose every section in document order', () => {
  const css = read('src/css/14-mobile-overrides.css');
  const html = read('index.html');
  assert.doesNotMatch(css, /#pg-account\s*\{\s*order\s*:\s*-1/,
    'Account must not be forced ahead of General on mobile');
  const order = ['general', 'personal', 'data', 'account', 'connection']
    .map(page => html.indexOf(`id="pg-${page}"`));
  assert.ok(order.every((position, index) => position >= 0 && (!index || position > order[index - 1])),
    'settings pages must stay in the same order as their section navigation');
});

test('assistant prompt discourages repeated greetings and name usage', () => {
  const prompt = read('src/ts/13-prompts-followups-send.ts');
  assert.match(prompt, /Do not add a greeting unless this is the first assistant turn/);
  assert.match(prompt, /Use the preferred name at most once in a conversation/);
  assert.match(prompt, /Do not begin routine replies with "Hey"/);
});

test('profile date validation rejects impossible and future dates', () => {
  const ctx = loadHelpers('src/js/03-temp-chat-onboarding.js', ['isValidProfileDate']);
  assert.equal(ctx.isValidProfileDate('', '2026-12-13'), true);
  assert.equal(ctx.isValidProfileDate('2000-02-29', '2026-12-13'), true);
  assert.equal(ctx.isValidProfileDate('2001-02-29', '2026-12-13'), false);
  assert.equal(ctx.isValidProfileDate('2026-12-14', '2026-12-13'), false);
  assert.equal(ctx.isValidProfileDate('2026-2-03', '2026-12-13'), false);
});

test('profile avatar elements have unique ids in the profile UI', () => {
  const html = read('index.html');
  for (const id of ['profAvatar', 'profAvatarImage', 'profAvatarInitial', 'profPhotoPreview', 'profPhotoImage', 'profPhotoInitial']) {
    assert.equal((html.match(new RegExp(`\\bid="${id}"`, 'g')) || []).length, 1, `${id} must be unique`);
  }
  assert.match(html, /id="profEmail"[^>]*readonly/);
  assert.match(html, /id="profSaveBtn"[^>]*disabled/);
});

test('settings UI upgrade preserves submit button types', () => {
  const ctx = loadHelpers('src/js/03-temp-chat-onboarding.js', ['settingsButtonType']);
  assert.equal(ctx.settingsButtonType('submit'), 'submit');
  assert.equal(ctx.settingsButtonType('reset'), 'reset');
  assert.equal(ctx.settingsButtonType('button'), 'button');
  assert.equal(ctx.settingsButtonType(null), 'button');
});

test('ODT is a real OpenDocument package with mimetype first', async () => {
  const ctx = loadFragment('src/js/17-doc-export.js');
  const blob = await ctx.buildOdtBlob('Quarterly Report', SAMPLE);
  assert.equal(blob.type, 'application/vnd.oasis.opendocument.text');
  const buf = Buffer.from(await blob.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString('hex'), '504b0304');
  /* ODF requires the uncompressed mimetype entry to be the very first file. */
  assert.equal(buf.subarray(30, 38).toString(), 'mimetype');
  const mime = 'application/vnd.oasis.opendocument.text';
  assert.equal(buf.subarray(38, 38 + Buffer.byteLength(mime)).toString(), mime);
  for (const part of ['META-INF/manifest.xml', 'content.xml', 'styles.xml', 'meta.xml']) {
    assert.ok(buf.includes(Buffer.from(part)), 'missing ODT part: ' + part);
  }
  const xml = buf.toString('utf8');
  assert.match(xml, /office:document-content/);
  assert.match(xml, /text:style-name="Heading2"/);
  assert.match(xml, /table:table-row/);
  assert.match(xml, /text:list text:style-name="BulletList"/);
  assert.match(xml, /manifest:media-type="application\/vnd\.oasis\.opendocument\.text"/);
});

test('a marker-less document reply is still turned into a real file descriptor', () => {
  const ctx = loadHelpers('src/js/12-images-docs-artifacts.js', [
    'normalizeDocType', 'cleanDocText', 'parseDocBlock', 'documentIntent',
    'cleanDocTitle', 'inferDocTitle', 'makeDocFromReply',
  ]);

  assert.equal(ctx.documentIntent('Write a report about the water cycle as a PDF').type, 'pdf');
  assert.equal(ctx.documentIntent('Create a word document summarising the meeting').type, 'word');
  assert.equal(ctx.documentIntent('export this to an ODT file').type, 'odt');
  assert.equal(ctx.documentIntent('what is a PDF?'), null);
  assert.equal(ctx.documentIntent('summarise this PDF for me'), null);
  assert.equal(ctx.documentIntent('write a short reply to John'), null);

  const body = "Sure! Here's your report:\n\n# Water Cycle Report\n\n## Overview\n\nWater moves between the sea, sky and land in a continuous loop driven by sunlight.\n";
  const doc = ctx.makeDocFromReply('Write a report about the water cycle as a PDF', body);
  assert.equal(doc.type, 'pdf');
  assert.equal(doc.title, 'Water Cycle Report');
  assert.ok(doc.content.startsWith('# Water Cycle Report'), 'conversational lead-in was not removed');
  assert.ok(!doc.content.includes('Sure!'));

  /* A model that emitted only the opening half of the marker still yields a file. */
  const partial = ctx.parseDocBlock('[DOCUMENT]\ntype: odt\ntitle: Notes\n[CONTENT]\n# Notes\n\nSome useful notes here.');
  assert.deepEqual({ ...partial }, { type: 'odt', title: 'Notes', content: '# Notes\n\nSome useful notes here.' });
  assert.equal(ctx.parseDocBlock('[DOCUMENT]\ntype: pdf\ntitle: Empty\n'), null);
  assert.equal(ctx.parseDocBlock('just a normal chat reply'), null);
});
