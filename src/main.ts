/**
 * Musa AI - Vite/TypeScript entry point
 *
 * The full app lives in `src/ts/*.ts`. `tools/build-app.mjs` assembles those
 * ports into:
 *
 *   src/js/app.bundle.js  — one classic script for the committed static page
 *   src/app-generated.ts  — the same code as an ES module, imported here
 *
 * Static index.html loads only the classic bundle. Vite removes that tag from
 * dist/index.html and loads this module instead, so the app never executes
 * twice and every handler is bound exactly once.
 */

import './lib/shadcn-bridge';
import './lib/composer-motion';
import './app-generated';
