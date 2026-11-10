/* Node test runner — no dependencies. Loads the side-effect-free helper file
   into a VM so the exact browser source is what gets tested. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

const ctx = vm.createContext({ TextEncoder });
vm.runInContext(read('../src/js/00-pure.js'), ctx, { filename: '00-pure.js' });
vm.runInContext(read('./specs.js'), ctx, { filename: 'specs.js' });

ctx.musaSpecs(ctx, test, assert);

const jsFiles = readdirSync(new URL('../src/js/', import.meta.url))
  .filter(f => f.endsWith('.js'))
  .sort();
const jsSource = jsFiles.map(f => read('../src/js/' + f)).join('\n');

test('every JS fragment parses on its own', () => {
  for (const f of jsFiles) new vm.Script(read('../src/js/' + f), { filename: f });
});

test('pure helpers are defined exactly once across src/js', () => {
  for (const name of ['esc', 'mergeStore', 'fitChatForCloud', 'metaOf', 'buildIndex']) {
    const count = (jsSource.match(new RegExp('function ' + name + '\\b', 'g')) || []).length;
    assert.equal(count, 1, `${name} is defined ${count} times`);
  }
});

test('index.html loads every JS/CSS fragment in lexical order', () => {
  const html = read('../index.html');
  const hrefs = [...html.matchAll(/(?:src|href)="\.\/(src\/(?:js|css)\/[^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1]);
  const expected = [
    ...readdirSync(new URL('../src/css/', import.meta.url)).filter(f => f.endsWith('.css')).sort().map(f => 'src/css/' + f),
    ...jsFiles.map(f => 'src/js/' + f),
  ];
  assert.deepEqual(hrefs, expected, 'asset tags missing, duplicated, or out of order');
});

test('service worker precaches the exact versioned URLs from index.html', () => {
  const html = read('../index.html');
  const sw = read('../sw.js');
  const htmlUrls = [...html.matchAll(/(?:src|href)="\.\/(src\/(?:js|css)\/[^"]+)"/g)].map(m => m[1]);
  const shellUrls = [...sw.matchAll(/'(\.\/src\/(?:js|css)\/[^']+)'/g)].map(m => m[1].slice(2));
  assert.ok(htmlUrls.length > 0, 'no versioned asset URLs found in index.html');
  assert.deepEqual(shellUrls, htmlUrls, 'SW shell and index.html disagree; run tools/build.sh');
});
