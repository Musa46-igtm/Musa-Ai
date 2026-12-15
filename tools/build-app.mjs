#!/usr/bin/env node
/**
 * Assemble the ported classic fragments into:
 *
 *   src/js/app.bundle.js   — one classic script for the committed static page
 *   src/app-generated.ts   — the same code as an ES module for Vite/main.ts
 *
 * All fragments originally shared one global lexical scope. Concatenating them
 * in the exact load order preserves that scope, so behaviour is unchanged. The
 * module copy simply adds `export {}` so Vite treats it as a module.
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const jsDir = new URL('src/js/', root);

const files = readdirSync(jsDir)
  .filter(f => f.endsWith('.js') && f !== 'app.bundle.js')
  .sort();

const parts = files.map(f => readFileSync(new URL(f, jsDir), 'utf8')
  /* TypeScript adds this to every classic fragment; the committed static
     bundle intentionally owns its single global script mode instead. */
  .replace(/^"use strict";\s*\n/, '')
  .trimEnd());
const body = parts.join('\n\n');

const header =
  `/* Musa AI classic bundle — generated from ${files.length} TypeScript ports.\n` +
  `   Do not edit. Run npm run build:classic. */\n`;
const classic = header + body + '\n';

const moduleSource =
  `// @ts-nocheck — generated from the classic TypeScript ports.\n` +
  header + body +
  '\n\nexport {};\n';

writeFileSync(new URL('src/js/app.bundle.js', root), classic);
writeFileSync(new URL('src/app-generated.ts', root), moduleSource);

console.log(`bundle   src/js/app.bundle.js  (${files.length} fragments)`);
console.log('module   src/app-generated.ts');
