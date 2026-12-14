/* ════════════════════════════════════════
   PURE HELPERS  (no DOM, no network)
   Kept side-effect free so tests/ can load this file on its own and exercise
   the logic that is easiest to break: escaping, metadata, cloud sizing and
   the merge/tombstone rules. Everything else in the app can call these —
   classic-script function declarations are hoisted across the bundle.
   ════════════════════════════════════════ */
function esc(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
/* Image sources arrive from stored messages, backup imports and cloud sync —
   never interpolate them straight into an attribute. Allow only raster data
   URLs, http(s), and blob URLs; everything else becomes an empty src. */
function safeImgSrc(v) {
    const s = String(v || '').trim();
    if (/^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(s))
        return s;
    if (/^https?:\/\/[^\s"']+$/i.test(s))
        return s;
    if (/^blob:[^\s"']+$/i.test(s))
        return s;
    return '';
}
function relativeTime(iso) {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    const h = Math.floor(m / 60);
    const d = Math.floor(h / 24);
    if (m < 1)
        return 'Just now';
    if (m < 60)
        return `${m}m ago`;
    if (h < 24)
        return `${h}h ago`;
    if (d < 7)
        return `${d}d ago`;
    return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function nextMidnight() { const n = new Date(); n.setUTCHours(24, 0, 0, 0); return n.getTime(); }
const IDX_VERSION = 2;
function utf8Len(s) { try {
    return new TextEncoder().encode(s).length;
}
catch {
    return s.length;
} }
function metaOf(c) {
    if (!c || !c.id)
        return null;
    return {
        id: c.id, title: c.title, ts: c.ts,
        updatedAt: +c.updatedAt || 0, tone: c.tone, mode: c.mode,
        folder: c.folder || null, projectId: c.projectId || null, pinned: !!c.pinned,
        msgCount: (c.msgs || []).length,
        hasBranches: !!(c.branches && c.branches.length),
    };
}
function sigOf(c) { const m = metaOf(c); return m ? JSON.stringify(m) : ''; }
function buildIndex(d) {
    return {
        v: IDX_VERSION,
        updatedAt: d.updatedAt || Date.now(),
        deleted: d.deleted || [],
        deletedFolders: d.deletedFolders || [],
        folders: d.folders || [],
        chats: (d.chats || []).map(metaOf).filter(Boolean),
    };
}
/* A chat body must fit one KV value. If inline images push it over the cap,
   drop the oldest image payloads from the cloud copy first (text and the newest
   images stay). Local storage keeps the untouched version. */
function fitChatForCloud(chat) {
    if (!chat || !chat.id)
        return chat;
    if (utf8Len(JSON.stringify(chat)) <= 380 * 1024)
        return chat;
    let copy;
    try {
        copy = JSON.parse(JSON.stringify(chat));
    }
    catch {
        return chat;
    }
    for (let i = 0; i < copy.msgs.length - 1; i++) {
        if (utf8Len(JSON.stringify(copy)) <= 380 * 1024)
            break;
        const m = copy.msgs[i];
        if (typeof m.img === 'string' && m.img.startsWith('data:'))
            m.img = '';
        if (m.image && typeof m.image.url === 'string' && m.image.url.startsWith('data:'))
            m.image.url = '';
    }
    /* Still too large (an exceptionally long text thread): keep the most recent
       messages so the chat remains usable elsewhere. */
    if (utf8Len(JSON.stringify(copy)) > 380 * 1024) {
        copy.msgs = copy.msgs.slice(-60);
        copy.truncated = true;
    }
    return copy;
}
function mergeStore(local, remote) {
    local = local || { chats: [] };
    remote = remote || { chats: [] };
    if (!Array.isArray(local.chats))
        local.chats = [];
    if (!Array.isArray(remote.chats))
        remote.chats = [];
    // Union the tombstone sets so a delete on EITHER side wins everywhere.
    const deleted = new Set([...(local.deleted || []), ...(remote.deleted || [])]);
    const byId = {};
    local.chats.forEach(c => { if (c && c.id)
        byId[c.id] = c; });
    remote.chats.forEach(c => {
        if (!c || !c.id || deleted.has(c.id))
            return;
        const lu = byId[c.id] ? (+byId[c.id].updatedAt || new Date(byId[c.id].ts || 0).getTime()) : -1;
        const ru = +c.updatedAt || new Date(c.ts || 0).getTime();
        if (!byId[c.id] || ru > lu) {
            byId[c.id] = c;
        }
    });
    // @ts-ignore legacy classic-script port
    const chats = Object.values(byId).filter(c => !deleted.has(c.id));
    const deletedFolders = new Set([...(local.deletedFolders || []), ...(remote.deletedFolders || [])]);
    const folders = {};
    [...(remote.folders || []), ...(local.folders || [])].forEach(f => {
        if (f && f.id && !deletedFolders.has(f.id))
            folders[f.id] = f;
    });
    return { chats, deleted: [...deleted], deletedFolders: [...deletedFolders], folders: Object.values(folders) };
}
function isLegacyStore(remote) {
    return !!(remote && !remote.v && Array.isArray(remote.chats));
}
/** All inputs are CSS pixels in layout-viewport coordinates. */
function mobileKeyboardFrame(viewportTop, viewportHeight, viewportWidth, restingBottom, keyboard) {
    const top = Math.max(0, Math.round(viewportTop));
    const visibleBottom = Math.round(viewportTop + viewportHeight);
    // A floating keyboard should not shrink the entire workspace.
    const docked = !!keyboard && keyboard.height > 0 && keyboard.top >= top &&
        keyboard.width >= viewportWidth * .7 && keyboard.bottom >= restingBottom - 32;
    // Geometry providers can describe the same keyboard. Use the nearer edge once.
    const bottom = docked ? Math.min(visibleBottom, Math.round(keyboard.top)) : visibleBottom;
    return { top, height: Math.max(1, bottom - top), inset: Math.max(0, restingBottom - bottom), docked };
}
