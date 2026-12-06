import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';

const root = __dirname;

/**
 * The deployed site is still the classic static build: index.html loads one
 * `src/js` bundle and the `src/css` stylesheets directly. Those files are not
 * ES modules, so Vite cannot bundle them. CSS is copied verbatim into dist;
 * the compiled TypeScript entry in dist/index.html replaces the classic app,
 * so the generated fragments are deliberately NOT copied into dist.
 */
const legacyAssets = [
  'sw.js',
  'robots.txt',
  'humans.txt',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'vendor',
];

function copyLegacyAssets(): Plugin {
  return {
    name: 'musa-copy-legacy-assets',
    apply: 'build',
    writeBundle() {
      const dist = resolve(root, 'dist');
      for (const asset of legacyAssets) {
        const from = resolve(root, asset);
        if (existsSync(from)) cpSync(from, resolve(dist, asset), { recursive: true });
      }
    },
  };
}

/**
 * Keep index.html usable as a plain static page: only Vite gets the compiled
 * TypeScript entry. The static bundle (and any stale fragment tags from an old
 * generated page) must be removed, or the app would bind handlers twice. The
 * `pre` order lets Vite rewrite the injected module to a hashed asset.
 */
function injectTypeScriptEntry(): Plugin {
  return {
    name: 'musa-inject-ts-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html: string) {
        const withoutClassicApp = html.replace(
          /^[ \t]*<script\b[^>]*\bsrc=["'][^"']*src\/js\/[^"']+\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>[ \t]*(?:\r?\n)?/gim,
          '',
        );
        if (withoutClassicApp.includes('data-musa-ts-entry')) return withoutClassicApp;
        return withoutClassicApp.replace(
          '</body>',
          '  <script type="module" src="/src/main.ts" data-musa-ts-entry></script>\n  </body>',
        );
      },
    },
  };
}

export default defineConfig({
  root,
  resolve: { alias: { '@': resolve(root, 'src') } },
  publicDir: false,
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: true,
    minify: 'esbuild',
    cssCodeSplit: false,
  },
  server: {
    port: 3000,
    host: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  plugins: [
    tailwindcss(),
    copyLegacyAssets(),
    injectTypeScriptEntry(),
    VitePWA({
      registerType: 'autoUpdate',
      // index.html already registers ./sw.js for the static deployment.
      injectRegister: null,
      includeAssets: [
        'apple-touch-icon.png',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
      ],
      manifest: {
        name: 'Musa AI',
        short_name: 'Musa AI',
        description:
          'A fast, private AI assistant for writing, research, images and code — with memory that syncs across your devices.',
        theme_color: '#121212',
        background_color: '#121212',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
        categories: ['productivity', 'utilities'],
        shortcuts: [
          {
            name: 'New Chat',
            short_name: 'New Chat',
            description: 'Start a new conversation',
            url: '/?new=true',
            icons: [{ src: '/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        // 'production' minifies with terser, whose worker cannot start on all
        // hosts (notably Termux). esbuild already minified our assets.
        mode: 'development',
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,json,webmanifest}'],
        // These are lazy-loaded on first use by the app itself (see sw.js).
        globIgnores: [
          'manifest.webmanifest', // VitePWA adds the generated manifest separately.
          '**/src/js/**',
          '**/vendor/katex/**',
          '**/vendor/fonts/files/**',
          '**/mermaid.min.js',
          '**/pdf*.js',
          '**/*.map',
        ],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // Lazy vendor assets: KaTeX and font files are cached after first use.
            urlPattern: /\/vendor\/(?:katex|fonts)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'vendor-lazy-assets',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/js\.puter\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'puter-cdn',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 7 },
              networkTimeoutSeconds: 10,
            },
          },
          {
            urlPattern: /^https:\/\/.*\.puter\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'puter-api',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 7 },
              networkTimeoutSeconds: 15,
            },
          },
        ],
        skipWaiting: true,
        clientsClaim: true,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
});
