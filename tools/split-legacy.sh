#!/usr/bin/env bash
# One-time migration helper: split the original monolithic main.js/styles.css
# into ordered source fragments under src/. The fragments are concatenated
# back by build.sh; right after this script runs, build.sh must reproduce the
# original files byte-for-byte.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p src/js src/css

split_js() { # $1 = start, $2 = end, $3 = filename
  sed -n "${1},${2}p" main.js > "src/js/$3"
}
split_css() {
  sed -n "${1},${2}p" styles.css > "src/css/$3"
}

# ── main.js ────────────────────────────────────────────────────────────────
split_js 1    62  00-polyfills-state.js
split_js 63   427 01-usage-model-catalog.js
split_js 428  626 02-utils-devlog.js
split_js 627  992 03-temp-chat-onboarding.js
split_js 993  1626 04-storage-sync-settings.js
split_js 1627 2054 05-auth-sidebar-mindmap.js
split_js 2055 2593 06-theme-model-selector.js
split_js 2594 3316 07-tone-branches-history.js
split_js 3317 3889 08-search-menus.js
split_js 3890 4209 09-input-voice-attach.js
split_js 4210 4599 10-render-message.js
split_js 4600 5181 11-mindmap-speech-typing.js
split_js 5182 5898 12-images-docs-artifacts.js
split_js 5899 6152 13-prompts-followups-send.js
split_js 6153 6569 14-shortcuts-memory.js
split_js 6570 6953 15-commands-send-capsule.js
split_js 6954 7203 16-modals-boot.js

# ── styles.css ─────────────────────────────────────────────────────────────
split_css 1    74   00-base.css
split_css 75   198  01-auth.css
split_css 199  443  02-layout-sidebar.css
split_css 444  666  03-header.css
split_css 667  951  04-chat-input.css
split_css 952  1174 05-chat-extras.css
split_css 1175 1521 06-interactions.css
split_css 1522 1661 07-images.css
split_css 1662 1943 08-panels.css
split_css 1944 2322 09-mobile-toasts.css
split_css 2323 2657 10-docs-settings.css
split_css 2658 2729 11-typography-motion.css
split_css 2730 3568 12-onboarding.css
split_css 3569 3825 13-extras.css
split_css 3826 3893 14-mobile-overrides.css

echo "Split complete. Now run tools/build.sh and verify with git diff."
