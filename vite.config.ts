import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';

const root = __dirname;

/**
 * The classic site loads generated source fragments. Vite emits its own
 * bundled entry and stylesheet and keeps the shared assets at their paths.
 */
const legacyAssets = [
  // Classic fragments are intentionally excluded from the Vite output: '**/src/js/**'.
  'robots.txt',
  'humans.txt',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'manifest.webmanifest',
  'vendor',
];

function copyLegacyAssets(outDir: string, androidLab: boolean): Plugin {
  return {
    name: 'musa-copy-legacy-assets',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      // The relative start URL, scope and icons are resolved against the manifest.
      // Use the copy at the app root instead of Vite's hashed assets directory.
      handler: html => html.replace(/(<link rel="manifest" href=")[^"]+"/, '$1./manifest.webmanifest"'),
    },
    writeBundle(_options, bundle) {
      const dist = resolve(root, outDir);
      for (const asset of legacyAssets) {
        const from = resolve(root, asset);
        if (existsSync(from)) cpSync(from, resolve(dist, asset), { recursive: true });
      }
      if (androidLab) return;
      const template = readFileSync(resolve(root, 'sw.js'), 'utf8');
      const assets = Object.keys(bundle)
        .filter(file => file.startsWith('assets/') && !file.endsWith('.map') && !file.endsWith('.webmanifest'))
        .sort();
      const html = readFileSync(resolve(dist, 'index.html'));
      const htmlHash = createHash('sha256').update(html).digest('hex').slice(0, 16);
      const version = createHash('sha256').update(template).update(html).update(assets.join('\n')).digest('hex').slice(0, 10);
      const worker = template
        .replace(/  \/\* build:src \*\/[\s\S]*?  \/\* \/build:src \*\//, assets.map(file => `  './${file}',`).join('\n'))
        .replace(/^  '\.\/src\/[^']+',\n/gm, '')
        .replace(/const CACHE = '[^']+';/, `const CACHE = 'musa-ai-${version}';`)
        .replace(/const HTML_HASH = '[^']*';/, `const HTML_HASH = '${htmlHash}';`);
      writeFileSync(resolve(dist, 'sw.js'), worker);
    },
  };
}

/**
 * Keep index.html usable as a plain static page: only Vite gets the compiled
 * TypeScript entry. The static bundle (and any stale fragment tags from an old
 * generated page) must be removed, or the app would bind handlers twice. The
 * `pre` order lets Vite rewrite the injected module to a hashed asset.
 */
function injectTypeScriptEntry(androidLab: boolean): Plugin {
  return {
    name: 'musa-inject-ts-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html: string) {
        if (androidLab) {
          html = html.replace(/<script src="https:\/\/js\.puter\.com\/v2\/"><\/script>/, '')
            .replace(/<script>\s*\/\* A complete release takes control together[\s\S]*?<\/script>/, '')
            .replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n' +
              '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; connect-src \'self\' blob:; font-src \'self\' data:; img-src \'self\' data: blob:; media-src \'self\' blob:; object-src \'none\'; base-uri \'none\'">');
        }
        const withoutClassicApp = html.replace(
          /^[ \t]*<script\b[^>]*\bsrc=["'][^"']*src\/js\/[^"']+\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>[ \t]*(?:\r?\n)?/gim,
          '',
        );
        if (withoutClassicApp.includes('data-musa-ts-entry')) return withoutClassicApp;
        return withoutClassicApp.replace(
          '</body>',
          androidLab
            ? '  <script type="module" src="/src/android-lab/main.ts" data-musa-ts-entry></script>\n  </body>'
            : '  <script type="module" src="/src/main.ts" data-musa-ts-entry></script>\n  </body>',
        );
      },
    },
  };
}

const androidLabMode = ({ mode }: { mode: string }) => {
  const androidLab = mode === 'android-lab';
  const outDir = androidLab ? 'dist-android-lab' : 'dist';
  return {
    root,
    resolve: { alias: { '@': resolve(root, 'src') } },
    publicDir: false,
    build: {
      outDir,
      assetsDir: 'assets',
      emptyOutDir: true,
      sourcemap: true,
      minify: 'esbuild',
      cssCodeSplit: false,
    },
    server: {
      port: 3000,
      host: true,
      allowedHosts: true,
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
    plugins: [
      tailwindcss(),
      copyLegacyAssets(outDir, androidLab),
      injectTypeScriptEntry(androidLab),
    ],
  } satisfies import('vite').UserConfig;
};
export default defineConfig(androidLabMode);
