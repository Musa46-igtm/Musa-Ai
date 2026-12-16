// ESLint 9 flat config. It lints the compiled classic bundle (the same code the
// browser runs; TypeScript itself is checked by `npm run typecheck`) plus the
// service worker and tooling, and only enables rules that catch real bugs.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'vendor/**', 'src/js/[0-9]*.js', 'src/app-generated.ts'] },
  {
    files: ['src/js/app.bundle.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: { ...globals.browser, puter: 'readonly', hljs: 'readonly', DOMPurify: 'readonly', mermaid: 'readonly', katex: 'readonly', pdfjsLib: 'readonly', renderMathInElement: 'readonly' },
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-empty': 'off',
      'no-control-regex': 'off',
      'no-prototype-builtins': 'off',
      'no-useless-escape': 'off',
      'no-unused-vars': 'off',
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-unmodified-loop-condition': 'off',
    },
  },
  {
    files: ['sw.js', 'tools/**/*.mjs', 'tests/**/*.mjs', 'vite.config.ts'].filter(f => !f.endsWith('.ts')),
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node, ...globals.serviceworker } },
    rules: { ...js.configs.recommended.rules, 'no-empty': 'off', 'no-unused-vars': 'off', 'no-useless-escape': 'off' },
  },
];
