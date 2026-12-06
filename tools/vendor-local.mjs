// The classic deployment serves vendor files straight from the checkout.
import { copyFileSync, mkdirSync } from 'node:fs';

const directory = new URL('../vendor/wllama/', import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [source, destination] of [
  ['wllama/LICENCE', 'LICENCE'],
  ['wllama/esm/index.min.js', 'runtime.js'],
  ['wllama/esm/wasm/wllama.wasm', 'v4.wasm'],
  ['wllama-compat/wasm/wllama.wasm', 'v4-compat.wasm'],
]) {
  copyFileSync(new URL('../node_modules/@wllama/' + source, import.meta.url), new URL(destination, directory));
}
