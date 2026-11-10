/* Musa AI service worker — makes the app installable and gives it a real
   offline-capable app shell. Only same-origin assets are cached; Puter and
   every API call always go straight to the network. Every rendering library
   and font is now same-origin (./vendor), so the UI, markdown, code, maths,
   diagrams and PDFs all work from the cache with no connection. */
const CACHE = 'musa-ai-d6f8bfa5cb';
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
  './src/css/00-base.css?v=6209362e',
  './src/css/01-auth.css?v=9c70c08c',
  './src/css/02-layout-sidebar.css?v=91f1613d',
  './src/css/03-header.css?v=169e542a',
  './src/css/04-chat-input.css?v=6c095867',
  './src/css/05-chat-extras.css?v=bc57fc10',
  './src/css/06-interactions.css?v=e04b61c2',
  './src/css/07-images.css?v=090b964f',
  './src/css/08-panels.css?v=8d19fbda',
  './src/css/09-mobile-toasts.css?v=ba25ec6b',
  './src/css/10-docs-settings.css?v=5d22e8f1',
  './src/css/11-typography-motion.css?v=b97f0a89',
  './src/css/12-onboarding.css?v=5ce9f9d3',
  './src/css/13-extras.css?v=70fbba2f',
  './src/css/14-mobile-overrides.css?v=3503bfa6',
  './src/js/00-polyfills-state.js?v=64fb81f0',
  './src/js/00-pure.js?v=4c840916',
  './src/js/01-usage-model-catalog.js?v=8b15c661',
  './src/js/02-utils-devlog.js?v=c3ea6cc3',
  './src/js/03-temp-chat-onboarding.js?v=d11386fd',
  './src/js/04-storage-sync-settings.js?v=ecf781b2',
  './src/js/05-auth-sidebar-mindmap.js?v=b98c210d',
  './src/js/06-theme-model-selector.js?v=5ef010a0',
  './src/js/07-tone-branches-history.js?v=4746507d',
  './src/js/08-search-menus.js?v=f3bfd582',
  './src/js/09-input-voice-attach.js?v=fcc1d81c',
  './src/js/10-render-message.js?v=d0c808b0',
  './src/js/11-mindmap-speech-typing.js?v=9db80710',
  './src/js/12-images-docs-artifacts.js?v=e8ae92ed',
  './src/js/13-prompts-followups-send.js?v=69752c5b',
  './src/js/14-shortcuts-memory.js?v=882db27f',
  './src/js/15-commands-send-capsule.js?v=066c466a',
  './src/js/16-modals-boot.js?v=34249e82',
  /* /build:src */
  /* Vendored rendering libraries — pinned in-repo, so precaching them is
     safe and makes the first offline visit complete. */
  './vendor/marked/marked.umd.min.js',
  './vendor/highlight/github-dark.min.css',
  './vendor/highlight/highlight.min.js',
  './vendor/dompurify/purify.min.js',
  './vendor/mermaid/mermaid.min.js',
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './vendor/katex/katex.min.css',
  './vendor/katex/katex.min.js',
  './vendor/katex/auto-render.min.js',
  './vendor/fonts/fonts.css',
  /* Font files are referenced by fonts.css and cached on first use by the
     cache-first asset handler below (keeps install small). */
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
