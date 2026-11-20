/* Musa AI service worker — makes the app installable and gives it a real
   offline-capable app shell. Only same-origin assets are cached; Puter and
   every API call always go straight to the network. Every rendering library
   and font is same-origin (./vendor). Text, markdown, code and maths work
   offline from a fresh install; Mermaid and PDF.js are cached the first time
   they are used. */
const CACHE = 'musa-ai-756d99f19c';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  /* Source fragments, regenerated in load order by tools/build.sh. */
  /* build:src */
  './src/css/00-base.css?v=81683bb7',
  './src/css/01-auth.css?v=9d09f131',
  './src/css/02-layout-sidebar.css?v=bf967305',
  './src/css/03-header.css?v=37116206',
  './src/css/04-chat-input.css?v=b1b6c22c',
  './src/css/05-chat-extras.css?v=545b6c0f',
  './src/css/06-interactions.css?v=19b1a6b2',
  './src/css/07-images.css?v=6d3a389f',
  './src/css/08-panels.css?v=d2ad00f0',
  './src/css/09-mobile-toasts.css?v=58d65e67',
  './src/css/10-docs-settings.css?v=69589d37',
  './src/css/11-typography-motion.css?v=b97f0a89',
  './src/css/12-onboarding.css?v=59b42378',
  './src/css/13-extras.css?v=c04a9588',
  './src/css/14-mobile-overrides.css?v=d29d0f7b',
  './src/css/15-motion.css?v=495d40f1',
  './src/css/16-features.css?v=32598b41',
  './src/js/app.bundle.js?v=a3883148',
  /* /build:src */
  /* Vendored rendering libraries — pinned in-repo, so precaching them is
     safe and keeps the text/code/maths experience complete offline. */
  './vendor/marked/marked.umd.min.js',
  './vendor/highlight/github-dark.min.css',
  './vendor/highlight/highlight.min.js',
  './vendor/dompurify/purify.min.js',
  './vendor/katex/katex.min.css',
  './vendor/katex/katex.min.js',
  './vendor/katex/auto-render.min.js',
  './vendor/fonts/fonts.css',
  /* Mermaid (~3.5 MB) and PDF.js (~1.4 MB) are intentionally NOT precached:
     they are lazy-loaded on first use and cached by the runtime asset handler
     below. That keeps the first load and install small. */
  /* Font files are referenced by fonts.css and cached on first use (keeps
     install small). */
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
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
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
