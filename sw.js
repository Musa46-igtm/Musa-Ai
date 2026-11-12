/* Musa AI service worker — makes the app installable and gives it a real
   offline-capable app shell. Only same-origin assets are cached; Puter and
   every API call always go straight to the network. Every rendering library
   and font is same-origin (./vendor). Text, markdown, code and maths work
   offline from a fresh install; Mermaid and PDF.js are cached the first time
   they are used. */
const CACHE = 'musa-ai-9036b76c11';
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
  './src/css/00-base.css?v=d28576a6',
  './src/css/01-auth.css?v=b5c923dd',
  './src/css/02-layout-sidebar.css?v=cd49dc18',
  './src/css/03-header.css?v=9261ac05',
  './src/css/04-chat-input.css?v=0de2ed5e',
  './src/css/05-chat-extras.css?v=781788f5',
  './src/css/06-interactions.css?v=4eae4b62',
  './src/css/07-images.css?v=090b964f',
  './src/css/08-panels.css?v=8d19fbda',
  './src/css/09-mobile-toasts.css?v=ba25ec6b',
  './src/css/10-docs-settings.css?v=7894d190',
  './src/css/11-typography-motion.css?v=b97f0a89',
  './src/css/12-onboarding.css?v=19cad112',
  './src/css/13-extras.css?v=c04a9588',
  './src/css/14-mobile-overrides.css?v=d29d0f7b',
  './src/css/15-motion.css?v=495d40f1',
  './src/css/16-features.css?v=32598b41',
  './src/js/00-polyfills-state.js?v=64fb81f0',
  './src/js/00-pure.js?v=4c840916',
  './src/js/01-usage-model-catalog.js?v=8b15c661',
  './src/js/02-utils-devlog.js?v=65e6bb80',
  './src/js/03-temp-chat-onboarding.js?v=d369943c',
  './src/js/04-storage-sync-settings.js?v=2953bdee',
  './src/js/05-auth-sidebar-mindmap.js?v=47696781',
  './src/js/06-theme-model-selector.js?v=5c5e2159',
  './src/js/07-tone-branches-history.js?v=8a727bca',
  './src/js/08-search-menus.js?v=daf82047',
  './src/js/09-input-voice-attach.js?v=6197ddd3',
  './src/js/10-render-message.js?v=d0c808b0',
  './src/js/11-mindmap-speech-typing.js?v=9db80710',
  './src/js/12-images-docs-artifacts.js?v=e06c972f',
  './src/js/13-prompts-followups-send.js?v=69752c5b',
  './src/js/14-shortcuts-memory.js?v=a73e87c0',
  './src/js/15-commands-send-capsule.js?v=50fc62fb',
  './src/js/16-modals-boot.js?v=cd089094',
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
