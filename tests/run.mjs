/* Node test runner — no dependencies. Loads the side-effect-free helper file
   into a VM so the exact browser source is what gets tested. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

const ctx = vm.createContext({ TextEncoder });
vm.runInContext(read('../src/js/00-pure.js'), ctx, { filename: '00-pure.js' });
vm.runInContext(read('./specs.js'), ctx, { filename: 'specs.js' });

ctx.musaSpecs(ctx, test, assert);

test('built main.js parses as one script', () => {
  new vm.Script(read('../main.js'), { filename: 'main.js' });
});

test('pure helpers appear exactly once in the bundle', () => {
  const src = read('../main.js');
  for (const name of ['esc', 'mergeStore', 'fitChatForCloud', 'metaOf', 'buildIndex']) {
    const count = (src.match(new RegExp('function ' + name + '\\b', 'g')) || []).length;
    assert.equal(count, 1, `${name} is defined ${count} times`);
  }
});
