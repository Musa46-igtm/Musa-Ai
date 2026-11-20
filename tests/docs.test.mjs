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

function loadFragment(rel, extra = {}) {
  const ctx = { Blob, TextEncoder, console, ...extra };
  vm.createContext(ctx);
  vm.runInContext(read(rel), ctx, { filename: rel });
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
