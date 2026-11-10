# Vendored dependencies

Every browser library used by Musa AI is committed here, pinned to an exact
version, so the app is not exposed to a CDN compromise and keeps working
offline. **Only Puter.js remains remote** (`https://js.puter.com/v2/`), because
sign-in and model calls require the network by definition.

| Local path | Package | Version | Licence |
|---|---|---|---|
| `marked/marked.umd.min.js` | [marked](https://github.com/markedjs/marked) | 18.2.0 | MIT |
| `dompurify/purify.min.js` | [DOMPurify](https://github.com/cure53/DOMPurify) | 3.4.17 | MPL-2.0 OR Apache-2.0 |
| `highlight/highlight.min.js` + `github-dark.min.css` | [highlight.js](https://github.com/highlightjs/highlight.js) | 11.8.0 | BSD-3-Clause |
| `mermaid/mermaid.min.js` | [Mermaid](https://github.com/mermaid-js/mermaid) | 11.17.2 | MIT |
| `pdfjs/pdf.min.js` + `pdf.worker.min.js` | [PDF.js](https://github.com/mozilla/pdf.js) | 3.11.174 | Apache-2.0 |
| `katex/*` | [KaTeX](https://github.com/KaTeX/KaTeX) | 0.16.11 | MIT |
| `fonts/*` | [Inter](https://github.com/rsms/inter) | v20 (Google Fonts) | OFL-1.1 |
| `fonts/*` | [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | v24 (Google Fonts) | OFL-1.1 |

Licence texts sit next to each package (`LICENSE`, `LICENSE-*.txt`).

## Updating a library

1. Pick the new exact version.
2. Download the same file path, for example:

   ```bash
   curl -fsSL https://cdn.jsdelivr.net/npm/marked@<version>/lib/marked.umd.min.js \
     -o vendor/marked/marked.umd.min.js
   ```

3. Update the table above, refresh its `LICENSE`, then run `bash tools/build.sh`
   so the new content hash propagates to `index.html` and the service worker.
4. Reload with DevTools → Application → Service Workers → Update, or the app
   picks it up on the next visit.

> The KaTeX CSS references `fonts/KaTeX_*.woff2|woff`. If you upgrade KaTeX,
> re-run the font download loop in `tools/split-legacy.sh`'s sibling notes or
> copy `dist/fonts/*` from the tarball.

## Fonts

`vendor/fonts/fonts.css` is Google Fonts' generated CSS with every
`fonts.gstatic.com` URL rewritten to a local `./files/<hash>.woff2`. All
subsets (latin, latin-ext, cyrillic, greek, vietnamese) are kept so the typography
does not regress for non-Latin text.
