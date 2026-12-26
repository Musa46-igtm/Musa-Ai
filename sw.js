/* Musa AI service worker — makes the app installable and gives it a real
   offline-capable app shell. Only same-origin assets are cached; Puter and
   every API call always go straight to the network. Every rendering library
   and font is same-origin (./vendor). Text, markdown, code and maths work
   offline from a fresh install; model weights remain opt-in downloads. */
const CACHE = 'musa-ai-4e3f2a4d61';
const HTML_HASH = '7981808853376b30';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './src/local/chat.js',
  './src/local/context.js',
  './src/media/musa-ribbon.webp',
  './vendor/wllama/runtime.js',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  /* Source fragments, regenerated in load order by tools/build.sh. */
  /* build:src */
  './src/css/00-base.css?v=f16f053d',
  './src/css/01-auth.css?v=d4601620',
  './src/css/02-layout-sidebar.css?v=909d4570',
  './src/css/03-header.css?v=7d0233bd',
  './src/css/04-chat-input.css?v=3186a1f9',
  './src/css/05-chat-extras.css?v=5e9e9ac0',
  './src/css/06-interactions.css?v=ddf2651a',
  './src/css/07-images.css?v=f44f66cd',
  './src/css/08-panels.css?v=c470aeff',
  './src/css/09-mobile-toasts.css?v=c4cd978c',
  './src/css/10-docs-settings.css?v=541235ac',
  './src/css/11-typography-motion.css?v=de128fe9',
  './src/css/12-onboarding.css?v=44bdbcff',
  './src/css/13-extras.css?v=0ba7d0db',
  './src/css/14-mobile-overrides.css?v=27be009f',
  './src/css/15-motion.css?v=4dbb92c5',
  './src/css/16-features.css?v=7151c323',
  './src/css/17-workspace.css?v=4bbded67',
  './src/css/18-local.css?v=962eedd9',
  './src/css/19-product.css?v=6a83eee3',
  './src/css/20-projects.css?v=71cd1d4d',
  './src/css/20-render-output.css?v=33ee5dc3',
  './src/css/21-home-reference-layout.css?v=cd556983',
  './src/css/22-composer-polish.css?v=79aef689',
  './src/css/23-desktop-parity.css?v=02849855',
  './src/css/24-message-menu.css?v=558ef79f',
  './src/css/25-desktop-workspace.css?v=e97c240b',
  './src/css/26-temporary-welcome.css?v=ffbf9601',
  './src/css/27-surface-transitions.css?v=31609a30',
  './src/css/28-more-navigation.css?v=b59650fb',
  './src/css/29-chat-index.css?v=d89cee0b',
  './src/js/app.bundle.js?v=b7070ec4',
  './vendor/lottie/lottie.min.js',
  './src/media/login-character.json',
  /* /build:src */
  /* Vendored rendering libraries — pinned in-repo, so precaching them is
     safe and keeps the text/code/maths experience complete offline. */
  './vendor/marked/marked.umd.min.js',
  './vendor/highlight/github-dark.min.css',
  './vendor/highlight/highlight.min.js',
  './vendor/dompurify/purify.min.js',
  './vendor/fonts/fonts.css',
  './vendor/mermaid/mermaid.min.js',
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './vendor/katex/katex.min.js',
  './vendor/katex/katex.min.css',
  './vendor/katex/auto-render.min.js',
  './vendor/fonts/files/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa0ZL7SUc.woff2',
  './vendor/fonts/files/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2',
  './vendor/fonts/files/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx3cwhsk.woff2',
];

const scope = new URL(self.registration.scope);
const shellURL = new URL('index.html', scope);
const shellAssets = new Set(SHELL.map(path => new URL(path, scope).href));
const appAssets = SHELL.filter(path => /^\.\/(?:assets|src\/(?:css|js|local)|vendor\/(?:dompurify|marked|highlight))\//.test(path));
const required = ['./index.html', './manifest.webmanifest', ...appAssets];

async function cacheAsset(cache, path) {
  const url = new URL(path, scope);
  const response = await fetch(url, { cache: 'reload' });
  if (!response.ok) throw new Error(`Could not precache ${path}: ${response.status}`);
  const type = response.headers.get('content-type') || '';
  if ((url.pathname.endsWith('.css') && !type.includes('text/css')) ||
      (url.pathname.endsWith('.js') && !/(?:java|ecma)script/.test(type))) {
    throw new Error(`Unexpected content type for ${path}`);
  }
  const expected = url.href === shellURL.href ? HTML_HASH : url.searchParams.get('v');
  if (expected) {
    const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
    const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (!hash.startsWith(expected)) throw new Error(`Deploy changed while precaching ${path}`);
  }
  await cache.put(url, response);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      // A failed required fetch leaves the previous worker in control.
      const results = await Promise.allSettled(required.map(path => cacheAsset(cache, path)));
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      await Promise.allSettled(SHELL.filter(path => !required.includes(path)).map(path => cacheAsset(cache, path)));
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const older = (await caches.keys()).filter(key => /^musa-ai-[a-f0-9]{10}$/.test(key) && key !== CACHE);
    // An open tab may still need a versioned chunk while it finishes a reply.
    await Promise.all(older.slice(0, -1).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(scope.href)) return;
  if (request.mode === 'navigate') {
    if (url.pathname !== scope.pathname && url.pathname !== shellURL.pathname) return;
    // Online navigations should see the deployed HTML immediately. Never
    // overwrite the verified offline shell with a different release.
    event.respondWith((async () => {
      const live = fetch(request, { cache: 'no-store' }).catch(() => null);
      const saved = caches.open(CACHE).then(cache => cache.match(shellURL)).catch(() => null);
      // A stalled network can take minutes to reject. Only bound the wait
      // when a verified shell exists, so a cold visit can still finish.
      let timer;
      try {
        const fallback = new Promise(resolve => {
          timer = setTimeout(() => resolve(saved.then(page => page || live)), 3000);
        });
        const response = await Promise.race([live, fallback]);
        if (response?.ok && response.headers.get('content-type')?.includes('text/html')) return response;
        return (await saved) || response || Response.error();
      } finally {
        clearTimeout(timer);
      }
    })());
    return;
  }
  const path = url.pathname.slice(scope.pathname.length);
  if (!/^(?:assets|vendor|src)\//.test(path) && !shellAssets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    if (path.startsWith('assets/') || url.searchParams.has('v')) {
      const previous = await caches.match(request);
      if (previous) return previous;
    }
    const response = await fetch(request);
    // Never cache a partial download, an error document or a private response.
    if (response.status === 200 && !response.headers.get('content-type')?.includes('text/html') &&
        !/no-store|private/i.test(response.headers.get('cache-control') || '')) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  })());
});
