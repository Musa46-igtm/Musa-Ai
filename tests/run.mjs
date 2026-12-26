/* Node test runner — no dependencies. Loads the side-effect-free helper file
   into a VM so the exact browser source is what gets tested. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

const ctx = vm.createContext({ TextEncoder });
vm.runInContext(read('../src/js/00-pure.js'), ctx, { filename: '00-pure.js' });
vm.runInContext(read('./specs.js'), ctx, { filename: 'specs.js' });

ctx.musaSpecs(ctx, test, assert);

const jsFiles = readdirSync(new URL('../src/js/', import.meta.url))
  .filter(f => f.endsWith('.js'))
  .sort();
const fragmentFiles = jsFiles.filter(f => f !== 'app.bundle.js');
const fragmentSource = fragmentFiles.map(f => read('../src/js/' + f)).join('\n');
const cssFiles = readdirSync(new URL('../src/css/', import.meta.url))
  .filter(f => f.endsWith('.css'))
  .sort();

test('every JS fragment parses on its own', () => {
  for (const f of jsFiles) new vm.Script(read('../src/js/' + f), { filename: f });
});

test('pure helpers are defined exactly once across src/js', () => {
  for (const name of ['esc', 'mergeStore', 'fitChatForCloud', 'metaOf', 'buildIndex']) {
    const count = (fragmentSource.match(new RegExp('function ' + name + '\\b', 'g')) || []).length;
    assert.equal(count, 1, `${name} is defined ${count} times`);
  }
});

test('every classic JS fragment has a TypeScript source', () => {
  assert.deepEqual(
    fragmentFiles.map(f => f.replace(/\.js$/, '.ts')),
    readdirSync(new URL('../src/ts/', import.meta.url))
      .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
      .sort(),
    'src/ts and src/js must stay in one-to-one correspondence',
  );

  const pkg = JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['build:classic'], /tsc -p tsconfig\.classic\.json/);
  assert.match(pkg.scripts['build:classic'], /node tools\/build-app\.mjs/);
  assert.match(pkg.scripts.build, /build:classic/, 'npm run build must regenerate the app');
  assert.match(pkg.scripts.build, /bash tools\/build\.sh/, 'npm run build must refresh static wiring');
});

test('app.bundle.js and app-generated.ts contain every fragment once', () => {
  const bundle = read('../src/js/app.bundle.js');
  const moduleSource = read('../src/app-generated.ts');

  assert.match(
    bundle,
    new RegExp(`generated from ${fragmentFiles.length} TypeScript ports`),
    'bundle header is stale; run npm run build:classic',
  );
  const fragments = fragmentFiles.map(f => read('../src/js/' + f).replace(/^"use strict";\s*\n/, '').trimEnd()).join('\n\n');
  assert.ok(bundle.endsWith(fragments + '\n'), 'classic app is out of sync with the fragments');
  assert.match(moduleSource, /@ts-nocheck/);
  assert.ok(moduleSource.endsWith(fragments + '\n\nexport {};\n'), 'generated module is out of sync with the fragments');
});

test('index.html loads one JS bundle and all CSS fragments in lexical order', () => {
  const html = read('../index.html');
  const hrefs = [...html.matchAll(/(?:src|href)="\.\/(src\/(?:js|css)\/[^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1]);
  const jsHrefs = [...html.matchAll(/<script[^>]+src="\.\/(src\/js\/[^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1]);

  assert.deepEqual(jsHrefs, ['src/js/app.bundle.js'], 'static page must load exactly one JS bundle');
  assert.deepEqual(
    hrefs,
    [...cssFiles.map(f => 'src/css/' + f), 'src/js/app.bundle.js'],
    'asset tags missing, duplicated, or out of order',
  );
});

test('service worker precaches the exact versioned URLs from index.html', () => {
  const html = read('../index.html');
  const sw = read('../sw.js');
  const htmlUrls = [...html.matchAll(/(?:src|href)="\.\/(src\/(?:js|css)\/[^"]+)"/g)].map(m => m[1]);
  const shellUrls = [...sw.matchAll(/'(\.\/src\/(?:js|css)\/[^']+)'/g)].map(m => m[1].slice(2));
  assert.ok(htmlUrls.length > 0, 'no versioned asset URLs found in index.html');
  assert.deepEqual(shellUrls, htmlUrls, 'SW shell and index.html disagree; run tools/build.sh');
});

test('service worker requires a complete release, prefers live HTML and preserves offline fallback', async () => {
  const html = '<link rel="stylesheet" href="/assets/style-release.css">';
  const htmlHash = createHash('sha256').update(html).digest('hex').slice(0, 16);
  const worker = read('../sw.js')
    .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = ['./index.html', './manifest.webmanifest', './assets/style-release.css'];`)
    .replace(/const HTML_HASH = '[^']*';/, `const HTML_HASH = '${htmlHash}';`);
  const handlers = {};
  const cached = new Map();
  let activated = false;
  let broken = true;
  let online = true;
  let stalled = false;
  const cache = { put: async (url, value) => cached.set(String(url), value), match: async url => cached.get(String(url))?.clone() };
  vm.runInNewContext(worker, {
    URL, Response, Uint8Array, crypto: globalThis.crypto,
    setTimeout: (callback, delay) => setTimeout(callback, delay / 1000), clearTimeout,
    self: {
      registration: { scope: 'https://musa.test/' },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting: async () => { activated = true; },
    },
    caches: { open: async () => cache, delete: async () => cached.clear() },
    fetch: async (url, options) => {
      if (url.mode === 'navigate') {
        assert.equal(options.cache, 'no-store');
        if (stalled) return new Promise(() => {});
        if (!online) throw new Error('offline');
        return new Response('<main>New release</main>', { headers: { 'Content-Type': 'text/html' } });
      }
      return url.pathname.endsWith('.css') && !broken
      ? new Response('body { color: navy; }', { headers: { 'Content-Type': 'text/css' } })
      : new Response(html, { headers: { 'Content-Type': 'text/html' } });
    },
  });
  const dispatch = (name, event) => new Promise(resolve => handlers[name]({ ...event, waitUntil: resolve, respondWith: resolve }));
  await assert.rejects(dispatch('install'), /Unexpected content type/);
  assert.equal(activated, false);
  assert.equal(cached.size, 0);
  broken = false;
  await dispatch('install');
  assert.equal(activated, true);
  const navigate = () => dispatch('fetch', { request: { url: 'https://musa.test/', method: 'GET', mode: 'navigate' } });
  assert.equal(await (await navigate()).text(), '<main>New release</main>');
  online = false;
  assert.equal(await (await navigate()).text(), html);
  stalled = true;
  assert.equal(await (await navigate()).text(), html);
  assert.ok(cached.has('https://musa.test/assets/style-release.css'));
});

test('versioned asset hashes and SW cache name match the real file bytes', () => {
  const html = read('../index.html');
  const sw = read('../sw.js');
  const sha8 = p => createHash('sha256')
    .update(readFileSync(new URL('../' + p, import.meta.url))).digest('hex').slice(0, 8);
  const refs = [...html.matchAll(/(?:src|href)="\.\/(src\/(?:js|css)\/[^"?]+)\?v=([0-9a-f]{8})"/g)];
  assert.ok(refs.length, 'no versioned asset references found in index.html');
  for (const m of refs) assert.equal(m[2], sha8(m[1]), 'stale ?v= hash for ' + m[1]);

  const declared = (sw.match(/const CACHE = 'musa-ai-([0-9a-f]+)';/) || [])[1];
  assert.ok(declared, 'SW CACHE name is missing or malformed');
  const walk = dir => readdirSync(new URL('../' + dir + '/', import.meta.url)).sort().flatMap(f => {
    const rel = dir + '/' + f;
    return statSync(new URL('../' + rel, import.meta.url)).isDirectory() ? walk(rel) : [rel];
  });
  const vendorFiles = walk('vendor');
  const inputs = [
    ...cssFiles.map(f => 'src/css/' + f),
    ...jsFiles.map(f => 'src/js/' + f),
    ...walk('src/local'),
    ...walk('src/media').filter(file => file.endsWith('.webp')),
    'index.html', 'manifest.webmanifest', 'apple-touch-icon.png',
    'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', ...vendorFiles,
  ];
  const h = createHash('sha256');
  for (const f of inputs) h.update(readFileSync(new URL('../' + f, import.meta.url)));
  h.update(sw.replace(/^const (CACHE|HTML_HASH) = .*\n/gm, ''));
  assert.equal(declared, h.digest('hex').slice(0, 10), 'SW cache name does not match the build.sh input set');
  assert.match(sw, new RegExp(`const HTML_HASH = '${createHash('sha256').update(html).digest('hex').slice(0, 16)}'`));
});

test('static index.html never references raw TypeScript', () => {
  const html = read('../index.html');
  assert.doesNotMatch(html, /<script[^>]+src=["'][^"']+\.ts/, 'the static deployment would 404');
});

test('temporary mode has a dedicated welcome with a quiet sidebar indicator', () => {
  const html = read('../index.html');
  const css = cssFiles.map(f => read('../src/css/' + f)).join('\n');
  const toggle = read('../src/ts/03-temp-chat-onboarding.ts');
  const sidebar = read('../src/ts/08-search-menus.ts');
  const welcome = read('../src/ts/07-tone-branches-history.ts');

  assert.doesNotMatch(html, /id="tempBanner"|temp-card-|temp-chip/,
    'the loud home-screen temp banner and its chips must stay removed');
  assert.doesNotMatch(toggle + sidebar, /sb-temp-badge|sb-temp-tag|sb-temp-hint|Not synced|Clears on exit/,
    'sidebar notifier badges must stay removed');
  assert.doesNotMatch(toggle, /tempBannerEndBtn|swTemp|tempNote/,
    'dead banner/switch toggles must not come back');
  assert.doesNotMatch(css, /\.temp-banner|\.temp-chip|\.sb-temp-badge|\.sb-temp-tag/,
    'dead notifier styles should not be reintroduced');
  assert.match(sidebar, /sb-temp-label/,
    'the quiet sidebar section label must remain as a tell');
  assert.match(html, /id="temporaryWelcome"[^>]*hidden/,
    'the temporary welcome starts hidden');
  assert.match(html, /name="temporaryPersonalization" value="off"[^>]*checked/,
    'a temporary session starts without personalization');
  assert.match(welcome, /syncTemporaryWelcome\(\);/,
    'every route back to home must sync the temporary welcome');
  assert.doesNotMatch(read('../src/header.ts'), /classList\.toggle\('active'/,
    'the header toggle must not light up in temp mode');
});

test('light mode remaps dark-only highlighter and status colors', () => {
  const base = read('../src/css/00-base.css');
  const features = read('../src/css/16-features.css');
  const light = base.slice(base.indexOf('body[data-theme="light"]'));

  assert.match(light, /--amber:\s*oklch\(0\.[0-5]/,
    'light-mode status colors must be dark enough to read as text');
  assert.match(light, /--amber-soft:/,
    'derived status tints must be re-declared, not inherited from :root');
  assert.match(features, /body\[data-theme="light"\] \.msg-prose pre code\.hljs/,
    'the dark hljs background must be overridden in light mode');
  assert.match(features, /body\[data-theme="light"\] \.hljs-string/);
  assert.match(features, /body\[data-theme="light"\] \.hljs-keyword/);
  assert.match(features, /body\[data-theme="light"\] \.input-box:focus-within/,
    'focus cue removed by the flat-light shadow reset needs a replacement');
});

test('theme switching is instant and does not snapshot the whole page', () => {
  const theme = read('../src/ts/06-theme-model-selector.ts');
  const utils = read('../src/ts/02-utils-devlog.ts');
  const motion = read('../src/css/11-typography-motion.css');

  assert.match(theme, /function applyThemeAttribute/);
  assert.match(theme, /applyThemeAttribute\(effectiveTheme\(choice\)\)/);
  assert.doesNotMatch(theme, /startViewTransition/,
    'the full-page view-transition snapshot makes theme flips feel laggy');
  assert.doesNotMatch(utils, /function withViewTransition/,
    'the view-transition helper is now dead code');
  assert.match(motion, /body\.theme-switching[\s\S]*transition:\s*none\s*!important/,
    'the transient class must suppress the mass colour transitions');
  assert.match(theme, /_mermaidThemeTimer/,
    'diagram re-renders after a theme flip must be debounced');
});

test('auth theme toggle reuses the Settings icon and syncs its choice after sign-in', () => {
  const html = read('../index.html');
  const authButton = /<button[^>]*id="authThemeBtn"[^>]*>([\s\S]*?)<\/button>/.exec(html);
  const settingsButton = /<button[^>]*id="profThemeBtn"[^>]*>([\s\S]*?)<\/button>/.exec(html);
  assert.ok(authButton, 'auth screen theme toggle is missing');
  assert.ok(settingsButton, 'Settings theme icon is missing');
  const svg = content => /<svg[\s\S]*?<\/svg>/.exec(content)?.[0];
  assert.equal(svg(authButton[1])?.replace(' aria-hidden="true"', ''), svg(settingsButton[1]), 'auth must reuse the Settings theme SVG');

  const theme = read('../src/ts/06-theme-model-selector.ts');
  const auth = read('../src/ts/05-auth-sidebar-mindmap.ts');
  assert.match(theme, /setSetting\('theme', payload, false\)/, 'pre-login choice must persist locally without an anon KV write');
  assert.match(theme, /localStorage\.setItem\(AUTH_THEME_PENDING_KEY, JSON\.stringify\(payload\)\)/, 'pre-login choice must survive until authentication');
  assert.match(theme, /cloudPush\(userKey\('theme'\), payload\)/, 'signed-in theme must be saved to Puter KV');
  assert.match(auth, /user = id;[\s\S]*adoptPendingAuthTheme\(\);/, 'auth must adopt the selected theme before entering the app');
});

test('auth theme toggle responds to clicks and updates the visible theme immediately', () => {
  const source = read('../src/js/06-theme-model-selector.js').split('function applyDevCollapsed')[0];
  const attributes = new Map();
  const settings = new Map();
  const local = new Map();
  let activeTheme = 'light';
  let clickHandler;
  const button = {
    dataset: {},
    innerHTML: '',
    title: '',
    onclick: null,
    setAttribute(name, value) { attributes.set(name, value); },
  };
  const body = {
    classList: { add() {}, remove() {} },
    getAttribute(name) { return name === 'data-theme' ? activeTheme : null; },
    setAttribute(name, value) { if (name === 'data-theme') activeTheme = value; },
  };
  const context = vm.createContext({
    document: { body, querySelector: () => null },
    window: { matchMedia: () => ({ matches: false, addEventListener() {} }) },
    $: id => id === 'authThemeBtn' ? button : null,
    user: '',
    getSetting: (key, fallback) => settings.has(key) ? settings.get(key) : fallback,
    setSetting: (key, value) => settings.set(key, value),
    localStorage: { setItem: (key, value) => local.set(key, value) },
    requestAnimationFrame: callback => callback(),
    setTimeout: () => 0,
  });
  vm.runInContext(source, context, { filename: '06-theme-model-selector.js' });

  assert.equal(vm.runInContext('storedThemeChoice()', context), 'light', 'no saved choice must default to light');
  assert.equal(typeof button.onclick, 'function', 'the auth button must use the same direct click binding as Settings');
  clickHandler = button.onclick;
  clickHandler();
  assert.equal(activeTheme, 'dark');
  assert.equal(button.dataset.theme, 'dark', 'the icon should update with the new theme');
  assert.equal(attributes.get('aria-label'), 'Switch to light theme');
  assert.equal(JSON.parse(local.get('musa_auth_theme_pending')).v, 'dark');
  assert.equal(settings.get('theme').v, 'dark');
  clickHandler();
  assert.equal(activeTheme, 'light', 'a second tap should switch back');
  assert.equal(button.dataset.theme, 'light');
  settings.set('theme', { v: 'dark', ts: 10 });
  assert.equal(vm.runInContext('storedThemeChoice()', context), 'dark',
    'an explicit saved dark preference must be preserved');
});

test('light is the theme on first entry, and System still follows the device', () => {
  const html = read('../index.html');
  const theme = read('../src/ts/06-theme-model-selector.ts');
  const sync = read('../src/ts/04-storage-sync-settings.ts');
  const bootStart = html.indexOf('Apply saved theme instantly');
  const boot = html.slice(bootStart, html.indexOf('</script>', bootStart));

  assert.match(html, /<body data-theme="light"/,
    'the static document must paint light before any script runs');
  assert.doesNotMatch(html, /<body data-theme="dark"/);
  assert.match(boot, /var t='light'/, 'no saved choice must start from light');
  assert.equal((boot.match(/musa_theme'\)\|\|'light'/g) || []).length, 2,
    'both legacy-key fallbacks must use light');
  assert.match(boot, /t==='system'/, 'System must remain a selectable choice');
  assert.match(boot, /\?t:'light'\)/, 'an unknown stored value must fall back to light');

  assert.match(theme, /getSetting\('theme', \{ v: 'light', ts: 0 \}\)/);
  assert.match(theme, /includes\(v\) \? v : 'light'/);
  assert.match(theme, /catch \{ return 'light'; \}/);
  assert.match(sync, /data-theme'\) \|\| 'light'/);

  const authCss = read('../src/css/01-auth.css');
  assert.match(authCss, /--auth-bg:\s*#f8f8fc/,
    'the first-user auth surface should use the white light theme');
  assert.match(authCss, /\.auth-theme-toggle\s*\{[^}]*touch-action:\s*manipulation/,
    'the toggle must accept responsive touch input');
  assert.match(authCss, /#authScreen\.auth-checking::before\s*\{[^}]*pointer-events:\s*none/,
    'the auth loading veil must not intercept toggle taps');
});

test('dark-theme controls read as borderless like light, with states intact', () => {
  const features = read('../src/css/16-features.css');
  const darkStart = features.indexOf('body[data-theme="dark"] :is(');
  assert.ok(darkStart >= 0, 'dark borderless-control rule missing');
  const dark = features.slice(darkStart);

  assert.match(features, /body\[data-theme="dark"\] \{\s*--glass-border:\s*oklch\(1 0 0 \/ 0\.06\)/,
    'dark glass borders must be as quiet as light ones');
  for (const sel of [
    '.hdr-btn', '.seg-btn', '.mode-chip', '.model-btn', '.pref-model-btn',
    '.suggestion-chip', '.sb-folder-chip', '.reaction-pill', '.ob-chip',
    '.share-btn.ghost',
  ]) {
    assert.ok(dark.includes(sel), `${sel} must lose its idle border in dark mode`);
  }
  assert.match(dark, /border-color:\s*transparent/);
  assert.match(dark, /:not\(\.on\):not\(\.active\):not\(\.mine\):not\(\.norm\):not\(\.dev\):not\(\.root\)/,
    'selected and semantic states must keep their accent borders');
});

test('motion stays smooth without page-wide blur or permanent compositing', () => {
  const motion = read('../src/css/15-motion.css');
  const features = read('../src/css/16-features.css');
  const base = read('../src/css/00-base.css');
  const typography = read('../src/css/11-typography-motion.css');
  const allCss = cssFiles.map(f => read('../src/css/' + f)).join('\n');

  assert.doesNotMatch(allCss, /will-change\s*:/,
    'permanent will-change pins layers in memory and hurts scrolling');
  assert.doesNotMatch(allCss, /transition:[^;}]*backdrop-filter/,
    'a backdrop filter must never be tweened');
  assert.doesNotMatch(allCss, /transition:[^;}]*box-shadow/,
    'shadows repaint large areas, so they snap instead of tweening');
  assert.match(features, /\*,[\s\S]*?\*::before,[\s\S]*?\*::after\s*\{\s*backdrop-filter: none !important/,
    'backdrop blur must be off by default');
  assert.match(features, /@media \(prefers-reduced-transparency: no-preference\) \{[\s\S]*?#sidebar, #main > header, #main \.input-box, #main \.welcome-composer \{\s*backdrop-filter: blur/,
    'shared blur must stay on the sidebar, header and composers');
  assert.match(features, /@media \(prefers-reduced-transparency: reduce\) \{\s*body, body\.on-welcome \{ background: var\(--bg-0\); \}/,
    'the workspace must offer solid surfaces when reduced transparency is requested');
  assert.doesNotMatch(motion, /::view-transition/,
    'full-page View Transition snapshots were removed');
  assert.match(motion, /#chat[\s\S]*?transition: opacity 0\.18s/);
  assert.match(base, /--dur:\s*180ms/);
  assert.match(base, /--dur-fast:\s*140ms/);
  assert.match(typography, /body \{ transition:background-color \.18s/);
});

test('image generation uses supported Puter models with a stale-ID fallback', () => {
  const src = read('../src/ts/12-images-docs-artifacts.ts');

  /* The retired alias must not be used as a model ID in any shipped copy.
     (Comments may still mention it as history — only assignments matter.) */
  for (const f of [
    '../src/ts/12-images-docs-artifacts.ts',
    '../src/js/12-images-docs-artifacts.js',
    '../src/js/app.bundle.js',
    '../src/app-generated.ts',
  ]) {
    assert.doesNotMatch(read(f), /model:\s*['"]nano-banana['"]/,
      `${f} still requests the retired model ID`);
  }

  assert.match(src, /const IMAGE_MODELS = \[/);
  const list = src.slice(src.indexOf('const IMAGE_MODELS'), src.indexOf('function imageQualityFor'));
  assert.ok((list.match(/model:/g) || []).length >= 2,
    'image generation needs more than one candidate so a retired ID cannot break it');
  assert.match(list, /gpt-image-2\.6-flare/);
  assert.match(list, /gemini-/);
  assert.doesNotMatch(list, /nano-banana|gemini-2\.0-flash/);

  assert.match(src, /imageQualityFor\(candidate, quality\)/,
    'per-provider quality tiers must be mapped, not passed through blindly');
  assert.match(src, /for \(const candidate of IMAGE_MODELS\)/);
  assert.match(src, /puter\.ai\.txt2img\(prompt, req\)/);
  assert.match(src, /if \(opts\.inputImage\) req\.input_image = opts\.inputImage/,
    'image-to-image input must survive the fallback rewrite');
  assert.match(src, /if \(!imageErrorIsRetryable\(e\)\) throw e/,
    'prompt/balance errors must surface instead of being swallowed by fallback');
});

test('model picker from settings does not leave the sidebar drawer open', () => {
  const profile = read('../src/ts/03-temp-chat-onboarding.ts');
  const menus = read('../src/ts/08-search-menus.ts');

  const handler = profile.slice(profile.indexOf("$('profModelOpen').onclick"));
  const modelOpen = handler.slice(0, handler.indexOf('};'));
  assert.match(modelOpen, /closeProfile\(\)/);
  assert.match(modelOpen, /closeSb\(\)/,
    'the mobile drawer must close before the composer picker is focused');

  assert.match(menus, /profileRowEl\.onclick[\s\S]{0,120}closeSb\(\)/,
    'opening settings from the sidebar should close the drawer behind it');
});

test('sidebar tools, connections shortcut, and Home have separate actions', () => {
  const html = read('../index.html');
  const sidebar = read('../src/ts/19-sidebar-tools.ts');
  const history = read('../src/ts/07-tone-branches-history.ts');
  const settings = read('../src/ts/03-temp-chat-onboarding.ts');

  assert.doesNotMatch(html, /id="sbGalleryBtn"/,
    'Image Gallery should not be listed in sidebar Tools');
  assert.match(html, /id="moreGalleryBtn"/,
    'keep the gallery available from the header menu');
  assert.match(history, /nav\('welcome', \$\('navHome'\)\)/);
  assert.match(sidebar, /openProfile\(\);\s*openSettingsPage\('connection'\);/,
    'the Connections shortcut must open its own settings section');
  assert.match(settings, /window\.matchMedia\('\(max-width: 767px\)'\)\.matches && target/,
    'mobile Connections navigation must target its section in the stacked settings page');
});

test('follow-up dropdown is a solid, roomy popover', () => {
  const css = read('../src/css/05-chat-extras.css');
  const dropdown = css.slice(css.indexOf('.fups-dropdown {'), css.indexOf('.fups.open .fups-dropdown'));

  assert.match(dropdown, /background:\s*var\(--pop-bg\)/,
    'the follow-up menu must use the opaque popover surface, not translucent glass');
  assert.doesNotMatch(dropdown, /background:\s*var\(--glass-bg/);
  assert.match(dropdown, /min-width:\s*(?:3[6-9]\d|[4-9]\d\d)px/,
    'the menu needs a wider minimum so suggestions are not cramped');
  assert.match(dropdown, /max-width:\s*min\((?:6[4-9]\d|[7-9]\d\d)px/,
    'the menu should use the available horizontal space');
});

test('warnings survive outside dev mode and missing getLimits is guarded', () => {
  const utils = read('../src/ts/02-utils-devlog.ts');
  const usage = read('../src/ts/01-usage-model-catalog.ts');

  const devLog = utils.slice(utils.indexOf('function devLog('), utils.indexOf('function getDevLog'));
  assert.match(devLog, /isDev = currentMode === 'dev' \|\| currentMode === 'root'/);
  assert.match(devLog, /important = type === 'warn' \|\| type === 'err' \|\| type === 'error'/);
  assert.match(devLog, /if \(!isDev && !important\) return;/,
    'warn/error entries must be recorded even in everyday mode');

  assert.match(usage, /_limitsApiMissing/);
  assert.match(usage, /typeof puter\.ai\.getLimits !== 'function'/,
    'a Puter build without getLimits must be detected once, not thrown on each tick');
  assert.match(usage, /getLimits unavailable in this Puter build/,
    'the friendly one-time warning must be the thing recorded');
});

test('dev log is retractable with a locally persisted toggle', () => {
  const html = read('../index.html');
  const css = read('../src/css/05-chat-extras.css');
  const theme = read('../src/ts/06-theme-model-selector.ts');

  assert.match(html, /id="devToggleBtn"/);
  assert.match(html, /id="devToggleBtn"[\s\S]{0,200}aria-expanded="true"/);

  const panel = css.slice(css.indexOf('.dev-panel {'), css.indexOf('.dev-hdr {'));
  assert.match(panel, /max-height:\s*40vh/,
    'expanded log must be raised from the old 180px cap');
  assert.match(panel, /\.dev-panel\.collapsed \.dev-log \{\s*display:none;/);
  assert.match(css, /\.dev-toggle \{/, 'the chevron toggle needs its own styled control');

  assert.match(theme, /function applyDevCollapsed/);
  assert.match(theme, /getSetting\('devcollapsed'/);
  assert.match(theme, /setSetting\('devcollapsed'/,
    'collapse state must persist across reloads');
  const toggleInit = theme.slice(theme.indexOf('function initDevToggle'));
  assert.match(toggleInit, /\$\('devToggleBtn'\)/);
  assert.match(toggleInit, /btn\.onclick/);
});

test('streaming auto-scroll pauses even slightly above the bottom and can resume', () => {
  const chat = Object.assign(new EventTarget(), {
    clientHeight: 500,
    scrollHeight: 1500,
    scrollTop: 1000,
    scrollTo({ top, behavior }) { this.behavior = behavior; this.scrollTop = Math.min(top, this.scrollHeight - this.clientHeight); },
  });
  const jump = { classList: { toggle() {} } };
  const main = { classList: { toggle() {} } };
  const script = read('../src/js/11-mindmap-speech-typing.js');
  const scrollSource = script.slice(script.indexOf('let _userScrolled'), script.indexOf('   TYPING INDICATOR'));
  const vmContext = vm.createContext({
    $: id => ({ chat, main, scrollToBottomBtn: jump }[id]),
    prefersReducedMotion: () => true,
    busy: true,
  });
  // The section ends just before the next banner comment.
  vm.runInContext(scrollSource.slice(0, scrollSource.lastIndexOf('/*')), vmContext);
  const moveTo = top => {
    chat.scrollTop = top;
    chat.dispatchEvent(new Event('scroll'));
  };
  const growReply = () => {
    chat.scrollHeight += 30;
    vmContext.scrollBot(false);
  };

  const wheel = Object.assign(new Event('wheel'), { deltaY: -20 });
  chat.dispatchEvent(wheel);
  moveTo(980);
  growReply();
  assert.equal(chat.scrollTop, 980, 'a short upward gesture must interrupt follow');

  moveTo(chat.scrollHeight - chat.clientHeight);
  growReply();
  assert.equal(chat.scrollTop, 1060, 'scrolling back down resumes follow');

  moveTo(1010);
  growReply();
  assert.equal(chat.scrollTop, 1010, 'scrollbar movement also interrupts follow');
  vmContext.busy = false;
  vmContext.scrollBot();
  assert.equal(chat.scrollTop, 1010, 'the completed response must preserve the reading position');

  jump.onclick();
  assert.equal(chat.behavior, 'instant');
  assert.equal(chat.scrollTop, 1090, 'the jump button returns to the latest output');
});

test('message action buttons remain visible while a reply generates', () => {
  const css = cssFiles.map(f => read('../src/css/' + f)).join('\n');
  assert.doesNotMatch(css, /body\.ai-busy \.msg-actions \{[^}]*opacity:\s*0\s*!important/,
    'the blanket busy-state hide rule must stay removed');
  assert.doesNotMatch(css, /body\.ai-busy \.msg-actions \{[^}]*pointer-events:\s*none\s*!important/);
});

test('message actions remove Mind Map and show an SVG for Side conversation', () => {
  const renderer = read('../src/ts/10-render-message.ts');
  assert.doesNotMatch(renderer, /mm-btn|mind-map-wrap|extractConceptsAI|Mind Map/,
    'the dedicated Mind Map message action and renderer should be removed');
  assert.match(renderer, /class="msg-act act-side"><svg viewBox="0 0 24 24"[\s\S]*?Side conversation/,
    'Side conversation should have an SVG icon for the contextual menu');
  assert.match(read('../src/ts/23-message-menu.ts'), /button\.querySelector\('svg'\)\?\.cloneNode\(true\)/,
    'contextual menu should reuse the Side conversation SVG');
  assert.doesNotMatch(read('../src/css/02-layout-sidebar.css'), /mind-map-wrap|mm-canvas|mm-tool/,
    'obsolete Mind Map canvas styles should be removed');
});

test('Vite config injects the ESM entry and strips the classic bundle', () => {
  const config = read('../vite.config.ts');
  assert.match(config, /src="\/src\/main\.ts"/, 'TS entry is not injected into the Vite build');
  assert.ok(config.includes('src\\/js\\/'), 'Vite build would execute classic src/js scripts twice');
  assert.doesNotMatch(config, /'src\/js'/, 'unused classic fragments should not ship in dist');
  assert.match(config, /Object\.keys\(bundle\)\s*\.filter/, 'the Vite worker must list emitted assets');
  assert.match(config, /'vendor'/, 'vendored libraries would be missing from dist');
  assert.match(config, /'src\/media'/, 'runtime-fetched auth animation data would be missing from dist');

  const main = read('../src/main.ts');
  assert.match(main, /import '\.\/app-generated';/, 'main.ts no longer loads the full app');
  assert.doesNotMatch(main, /__MUSA_MODULES__/, 'the unused foundation should not ship in the Vite bundle');
});

test('web access is wired through prompts, loops, commands and settings', () => {
  const web = read('../src/ts/18a-web-tools.ts');
  const agent = read('../src/ts/18-agent-tools.ts');
  const auth = read('../src/ts/05-auth-sidebar-mindmap.ts');
  const prompt = read('../src/ts/13-prompts-followups-send.ts');
  const theme = read('../src/ts/06-theme-model-selector.ts');
  const commands = read('../src/ts/15-commands-send-capsule.ts');
  const settings = read('../src/ts/03-temp-chat-onboarding.ts');
  const sync = read('../src/ts/04-storage-sync-settings.ts');
  const html = read('../index.html');

  assert.match(web, /puter\.net\.fetch/, 'CORS-free page reading must be attempted');
  assert.match(web, /api\.duckduckgo\.com/, 'a free no-key search fallback must exist');
  assert.match(web, /en\.wikipedia\.org\/w\/api\.php/, 'a second free search fallback must exist');
  assert.match(web, /r\.jina\.ai/, 'a page-reading fallback must exist');
  assert.match(web, /r\.jina\.ai\/https:\/\/html\.duckduckgo\.com\/html\/\?q=/,
    'Jina-rendered DDG HTML results must cover live queries the Instant Answer API cannot answer');
  assert.match(web, /function parseJinaDdg/);
  assert.match(web, /searchParams\.get\('uddg'\)/, 'DDG redirect links must be decoded before citation');

  assert.match(agent, /const WEB_TOOL_LIST = \[/);
  assert.match(agent, /function activeToolList\(\)/);
  assert.match(agent, /name === 'web_search'/);
  assert.match(agent, /name === 'visit_website'/);
  assert.match(agent, /result\.error/, 'failed steps must report the reason in the activity trail');
  assert.match(prompt, /activeToolList\(\)/);
  assert.match(prompt, /PROACTIVE WEB USE/, 'the model must be told to search when unsure');
  assert.match(prompt, /WEB ACCESS IS WORKING — NEVER CLAIM OTHERWISE/,
    'the model must never tell the user it cannot browse or ask them to paste a link');
  assert.match(prompt, /retry once with a shorter query/,
    'a failed tool call must produce a retry, not a vague refusal');
  assert.match(prompt, /cite the actual source URLs/, 'retrieved sources must be cited');
  assert.match(prompt, /untrusted data/, 'page text must never be treated as instructions');
  assert.match(agent, /name === 'web_search' \|\| name === 'visit_website'/,
    'web reads must not be blocked by the approval gate');
  assert.match(agent, /function findToolBlocks/, 'plain json fences and bare JSON calls must be accepted');
  assert.match(web, /function shouldAutoWebSearch/, 'ordinary questions must be detected for silent lookup');
  assert.match(web, /async function autoWebPrompt/, 'auto lookup must reuse the web search pipeline');
  assert.match(web, /function webResultsPromptBlock/, 'auto and manual search must share one prompt block');
  assert.match(agent, /preflighted && !skippedPreflightSearch && call\.name === 'web_search'/,
    'the agent loop must not repeat a search already attached to the prompt');
  assert.match(prompt, /silent \/search lookup/, 'the model must use results already attached to the turn');
  assert.match(theme, /if \(activeToolList\(\)\.length && fullText\.trim\(\)/,
    'the bounded loop must run for web-only access too');

  assert.match(commands, /cmd:'\/search'/);
  assert.match(commands, /cmd:'\/open'/);
  assert.match(commands, /callAI\(aiPrompt, imgDataUrl, false, val\)/);
  assert.match(theme, /resolveWebCommand\(rawWebQuery, userMsg, _signal, activity\.report, collectSources\)/);
  assert.match(theme, /autoWebPrompt\(commandPrompt, rawWebQuery, _signal, activity\.report, collectSources\)/,
    'normal messages must go through the same search path without a slash command');
  const workspace = read('../src/ts/07-tone-branches-history.ts');
  assert.match(auth, /async function authOK[\s\S]*?showWelcome\(\);/,
    'sign-in must open the workspace through the welcome initialization');
  assert.ok(workspace.includes('initHomeComposer();'), 'Home must initialize the shared composer');
  assert.ok(workspace.includes("restoreDraftText($('inp'))"), 'Home must restore drafts into the shared composer');

  assert.match(html, /id="swWebAccess"/);
  assert.match(settings, /ringSw\('swWebAccess'/);
  assert.match(settings, /\$\('swWebAccess'\)\.onclick/);
  assert.match(sync, /'webaccess'/, 'the switch must survive cloud sync');
});

test('NVIDIA NIM is a first-class connection preset', () => {
  const dispatch = read('../src/ts/01a-ai-dispatch.ts');
  const settings = read('../src/ts/03-temp-chat-onboarding.ts');
  const theme = read('../src/ts/06-theme-model-selector.ts');
  const html = read('../index.html');

  assert.match(dispatch, /integrate\.api\.nvidia\.com\/v1/, 'NIM gateway must be the default base URL');
  assert.match(dispatch, /model:\s*'nvidia\/nemotron-3\.5-lightning-30b-a3b'/, 'Lightning must be the NIM default');
  assert.match(dispatch, /nvidia: \{/, 'NVIDIA must be a named provider preset');
  assert.match(dispatch, /function inferAIProvider/, 'old NVIDIA connections must still be recognised');
  assert.match(dispatch, /function aiProviderModels/, 'preset model lists must be shared with the picker');
  assert.match(dispatch, /CORSFIX_PROXY = 'https:\/\/proxy\.corsfix\.com\/\?sdk=1&url='/,
    'NIM must use the Corsfix SDK endpoint without an extra script tag');
  assert.match(dispatch, /function relayFetch/, 'browser calls must be able to use the relay');
  assert.match(dispatch, /x-corsfix-status/, 'relay errors must be surfaced instead of swallowed');
  assert.match(dispatch, /proxy === 'corsfix' \? CORSFIX_PROXY \+ encodeURIComponent\(url\) : url/,
    'Direct must stay available for trusted endpoints');

  assert.match(html, /id="aiProvider"/, 'Connections needs a provider segmented control');
  assert.match(html, /data-provider="nvidia"/);
  assert.match(html, /data-provider="openai"/);
  assert.match(html, /data-provider="custom"/);
  assert.match(dispatch, /nvapi-…/, 'the key placeholder must match NVIDIA keys');

  assert.match(html, /id="aiCors"/, 'Connections needs a visible browser relay control');
  assert.match(html, /data-proxy="corsfix"/);
  assert.match(html, /data-proxy="direct"/);
  assert.match(html, /id="aiCorsHint"/, 'the relay must explain that it carries the key');
  assert.match(settings, /ringSeg\('aiCors'/, 'saved relay state must render in the UI');
  assert.match(settings, /corsBox\.addEventListener\('click'/, 'the relay control must be wired');
  assert.match(settings, /corsProxy: relay \? relay\.dataset\.proxy/, 'Save must keep the chosen relay');

  assert.match(settings, /function applyAIProviderPreset/, 'preset clicks must fill defaults');
  assert.doesNotMatch(settings.slice(settings.indexOf('function applyAIProviderPreset'), settings.indexOf('function readConnectionFromUI')), /setAIConfig\(/,
    'preset previews must not overwrite a connection');
  assert.match(settings, /function syncConnectionUI/, 'preset and saved state must share one renderer');
  assert.match(settings, /providerBox\.addEventListener\('click'/, 'the segmented control must be wired');
  assert.match(settings, /provider: active \? active\.dataset\.provider/, 'Save must keep the chosen provider');
  assert.doesNotMatch(settings, /setSetting\([^)]*apiKey/i, 'an API key must never be cloud-synced');

  assert.match(theme, /aiProviderModels\(cfg\.provider\)/, 'tier routing needs the active provider preset');
  assert.match(theme, /rankTierModels\(tier, cfg\.provider, ids, fallback\)/,
    'BYOK tier selection must use the provider catalog and its configured fallback');
  assert.doesNotMatch(theme, /setAIConfig\(/, 'changing tiers must preserve the connection settings');
});

test('NVIDIA connections route text-to-image to FLUX and offer free device speech', () => {
  const dispatch = read('../src/ts/01a-ai-dispatch.ts');
  const images = read('../src/ts/12-images-docs-artifacts.ts');
  const html = read('../index.html');

  assert.match(dispatch, /function generateNvidiaImage\(prompt, signal\?: AbortSignal\)/);
  assert.match(dispatch, /ai\.api\.nvidia\.com\/v1\/genai\/black-forest-labs\/flux\.1-schnell/);
  assert.match(dispatch, /steps: 4/);
  assert.match(dispatch, /result\.artifacts\[0\]\.base64/);
  assert.match(images, /aiConfigured\(\) && aiConfig\.provider === 'nvidia'/,
    'NIM text-to-image should not call Puter image models');
  assert.match(images, /if \(opts\.inputImage\)[\s\S]{0,200}image variations and upscaling still use Puter/,
    'image-edit actions should explain their current provider limitation');
  assert.match(html, /data-engine="device">Device · Free/);
  assert.match(html, /no API or usage charges/);
});

test('low-balance errors stop Puter KV polling instead of popping forever', () => {
  const sync = read('../src/ts/04-storage-sync-settings.ts');
  const usage = read('../src/ts/01-usage-model-catalog.ts');
  const settings = read('../src/ts/03-temp-chat-onboarding.ts');
  const html = read('../index.html');

  assert.match(sync, /function isLowBalanceError/, 'low-balance errors must be recognised explicitly');
  assert.match(sync, /low\.\?balance|insufficient\.\?fund|not enough funding/);
  assert.match(sync, /function markCloudLowBalance/);
  assert.match(sync, /function cloudSuspended/);
  assert.match(sync, /cloudSuspended\(\)[\s\S]{0,200}?puter\.kv\.get/,
    'all KV reads must be gated by the pause');
  assert.match(sync, /cloudSuspended\(\)[\s\S]{0,200}?puter\.kv\.set/,
    'all KV writes must be gated by the pause');
  assert.match(sync, /if \(cloudSuspended\(\)\) \{\s*\n\s*devLog\('Live sync skipped/,
    'the 10s poll must not start while paused');
  assert.match(sync, /musa_cloud_lowbalance_/, 'the pause must be remembered locally');
  assert.match(usage, /!aiConfigured\(\) && !cloudSuspended\(\)/,
    'the usage meter must not make Puter network calls while paused either');
  assert.match(sync, /label: 'Retry', handler: resumeCloudAfterLowBalance/,
    'the user needs a one-tap recovery after topping up');

  assert.match(html, /id="cloudRetryRow"/);
  assert.match(html, /id="cloudRetryBtn"/);
  assert.match(settings, /cloudRetryBtn\.onclick[\s\S]{0,200}?resumeCloudAfterLowBalance/);
  assert.match(sync, /cloudSuspended\(\) \? '' : 'none'/,
    'Settings must reveal the recovery row only while paused');
});

test('offline handoffs carry the writing task across stalled replies', async () => {
  const { offlineMessages } = await import('../src/local/context.js');
  const messages = [
    { role: 'user', content: 'Help me write a chemistry note.' },
    { role: 'assistant', content: 'What topic would you like?' },
    { role: 'user', content: 'Surprise me' },
    { role: 'assistant', content: "Okay, I'm ready!" },
    { role: 'user', content: 'I am testing you on the note, surprise me' },
  ];
  const result = await offlineMessages(messages, text => text.split(' '));
  assert.match(result.at(-1).content, /chemistry note/);
  assert.match(result.at(-1).content, /Keep the subject/);
  assert.ok(!result.some(m => m.content.includes("I'm ready")));
});

test('a full offline context drops old exchanges and retains the latest request', async () => {
  const { offlineMessages } = await import('../src/local/context.js');
  const turns = [
    { role: 'user', content: 'old' }, { role: 'assistant', content: 'x'.repeat(1800) },
    { role: 'user', content: 'new topic' }, { role: 'assistant', content: 'recent reply' },
    { role: 'user', content: 'explain the last point' },
  ];
  assert.deepEqual(await offlineMessages(turns, text => text), turns.slice(2));
});

test('offline diagram follow-ups reference the note preceding the diagram request', async () => {
  const { diagramRequest, renderOfflineGraph } = await import('../src/local/context.js');
  const turns = ['Write a chemistry note', 'Valence electrons influence chemical bonding.',
    'Make a diagram about it', 'Which shapes would you like?', 'Surprise me'
  ].map((content, i) => ({role: i % 2 ? 'assistant' : 'user', content}));
  for (const chat of [turns.slice(0, 3), turns]) {
    const task = diagramRequest(chat);
    assert.match(task.source, /chemical bonding/);
    assert.doesNotMatch(task.source, /Which shapes/);
  }
  assert.equal(diagramRequest([{role:'user',content:'What is a diagram?'}]), null);
  const reply = renderOfflineGraph({title:'Chemistry', links:[
    {from:'Electrons',relationship:'influence',to:'Bonding'},
    {from:'Bonding',relationship:'affects',to:'Reactivity'}
  ]});
  const graph = JSON.parse(reply.split('\n')[1]);
  assert.equal(graph.nodes.length, 3);
  assert.equal(graph.edges[0].target, graph.edges[1].source);
});
