/* Musa AI service worker — makes the app installable and gives it a real
   offline-capable app shell. Only same-origin assets are cached; Puter and
   every API call always go straight to the network. Every rendering library
   and font is same-origin (./vendor). Text, markdown, code and maths work
   offline from a fresh install; model weights remain opt-in downloads. */
const CACHE = 'musa-ai-04eca1d7a4';
const SHELL = [
  './',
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
  './src/css/00-base.css?v=3c9dd17b',
  './src/css/01-auth.css?v=a8e4382b',
  './src/css/02-layout-sidebar.css?v=fe8a2c53',
  './src/css/03-header.css?v=4e516935',
  './src/css/04-chat-input.css?v=07f4c1c5',
  './src/css/05-chat-extras.css?v=5e9e9ac0',
  './src/css/06-interactions.css?v=8cd7ba08',
  './src/css/07-images.css?v=f44f66cd',
  './src/css/08-panels.css?v=ce97c320',
  './src/css/09-mobile-toasts.css?v=7daa4fa4',
  './src/css/10-docs-settings.css?v=2e6a987c',
  './src/css/11-typography-motion.css?v=30ecc510',
  './src/css/12-onboarding.css?v=499e6980',
  './src/css/13-extras.css?v=0ba7d0db',
  './src/css/14-mobile-overrides.css?v=d29d0f7b',
  './src/css/15-motion.css?v=67c56dd3',
  './src/css/16-features.css?v=5a430402',
  './src/css/17-workspace.css?v=5d300eff',
  './src/css/18-local.css?v=d2c362bd',
  './src/css/19-product.css?v=dc31b33f',
  './src/css/20-render-output.css?v=96524b3c',
  './src/css/21-redesign.css?v=2ad8cb29',
  './src/js/app.bundle.js?v=082f8e4c',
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

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      /* add() per file instead of addAll(): one missing optional asset must
         not discard the entire precache (addAll is all-or-nothing). */
      .then(c => Promise.allSettled(SHELL.map(url => c.add(url))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /^musa-ai-[a-f0-9]{10}$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* App navigation: network-first so updates land immediately, cached
     shell as the offline fallback. */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  /* Static same-origin assets: cache-first for instant loads. The shell list
     precaches the exact ?v=-tagged URLs printed in index.html, and tools/build.sh
     changes CACHE whenever any source changes, so a deploy starts from a fresh
     cache instead of serving the previous generation. CSS/JS are also revalidated
     in the background as extra insurance. */
  const live = /\.(?:css|js)$/.test(url.pathname);
  e.respondWith(
    caches.match(req).then(hit => {
      if (!hit) {
        return fetch(req).then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return res;
        });
      }
      if (live) {
        fetch(req)
          .then(res => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then(c => c.put(req, copy));
            }
          })
          .catch(() => {});
      }
      return hit;
    })
  );
});
