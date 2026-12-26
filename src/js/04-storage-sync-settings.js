/* ════════════════════════════════════════
   STORAGE
   ════════════════════════════════════════ */
function store() {
    if (!user)
        return { chats: [] };
    try {
        const raw = localStorage.getItem('musa2_' + user);
        const data = raw ? JSON.parse(raw) : { chats: [] };
        return data && typeof data === 'object' && Array.isArray(data.chats) ? data : { chats: [] };
    }
    catch {
        /* Corrupt or unreadable local store must not stop the app from booting. */
        return { chats: [] };
    }
}
function save(d) {
    if (!user)
        return;
    if (!d.deleted)
        d.deleted = [];
    d.updatedAt = Date.now(); // bump so cross-device merges prefer the latest version
    try {
        localStorage.setItem('musa2_' + user, JSON.stringify(d));
    }
    catch (e) {
        /* Local quota is full — usually inline image data. Keep every chat and
           every message, but drop the oldest inline images first, stopping as
           soon as the store fits. Both `img` and `image.url` data payloads count. */
        devLog('Local storage full — trimming old inline images', 'warn');
        let slimmed = false;
        try {
            const slim = { ...d, chats: d.chats.map(c => ({ ...c, msgs: (c.msgs || []).map(m => m && ({ ...m, ...(m.image ? { image: { ...m.image } } : {}) })) })) };
            const withImages = [];
            slim.chats.forEach(c => (c.msgs || []).forEach(m => {
                if (m && ((typeof m.img === 'string' && m.img.startsWith('data:')) ||
                    (m.image && typeof m.image.url === 'string' && m.image.url.startsWith('data:'))))
                    withImages.push(m);
            }));
            /* Oldest first: the new messages and their images stay intact. */
            for (const m of withImages) {
                if (typeof m.img === 'string' && m.img.startsWith('data:'))
                    m.img = '';
                if (m.image && typeof m.image.url === 'string' && m.image.url.startsWith('data:'))
                    m.image.url = '';
                try {
                    localStorage.setItem('musa2_' + user, JSON.stringify(slim));
                    slimmed = true;
                    break;
                }
                catch { }
            }
        }
        catch { /* still full — keep the in-memory copy */ }
        warnQuota(!slimmed);
    }
    /* Order matters: publish the index and chat bodies BEFORE the rev marker.
       A device that sees a new rev must never pull a stale index. */
    broadcastChange(); // instant same-browser notification
    // Never publish a partial local index before checking this account's cloud data.
    const sequence = ++saveSequence;
    if (!_indexReady) {
        _localRev = -1;
        return;
    }
    const account = user;
    // Serialize writes and coalesce queued edits. Publish the index only once
    // its bodies are available, then notify other devices.
    saveChain = saveChain.then(async () => {
        const current = () => sequence === saveSequence && account === user && !signingOut;
        if (!current())
            return;
        const changed = (d.chats || []).filter(c => c?.id && _chatPushSigs.get(c.id) !== sigOf(c));
        const uploaded = await pushChatsBatched(changed);
        if (!current())
            return;
        if (!uploaded || !await cloudPushIndex(d)) {
            if (current())
                _localRev = -1;
            return;
        }
        if (current())
            bumpCloudVersion();
    }).catch(() => { if (account === user)
        _localRev = -1; });
}
let saveSequence = 0;
let saveChain = Promise.resolve();
/* Surface quota pressure instead of failing silently. Rate-limited so a burst
   of saves doesn't stack toasts. */
let _quotaNoticeAt = 0;
function warnQuota(severe) {
    const now = Date.now();
    if (now - _quotaNoticeAt < 60000)
        return;
    _quotaNoticeAt = now;
    try {
        toast(severe
            ? 'Local storage is full — download a backup, then delete old chats'
            : 'Local storage was full — older inline images were trimmed from the local copy', severe ? 'err' : 'warn', 6000);
    }
    catch { }
}
/* True localStorage bytes for this account's chats (UTF-16 code units). */
function chatStoreBytes() {
    if (!user)
        return 0;
    try {
        return (localStorage.getItem('musa2_' + user) || '').length * 2;
    }
    catch {
        return 0;
    }
}
function refreshStorageUsage() {
    const row = $('cloudRetryRow');
    if (row)
        row.style.display = cloudSuspended() ? '' : 'none';
    const el = $('storageUsage');
    if (!el)
        return;
    const paused = cloudSuspended()
        ? ' Puter cloud sync is paused (low balance) — chats are stored only on this device until you retry.'
        : '';
    const b = chatStoreBytes();
    if (!b) {
        el.textContent = 'No local chat cache yet.' + paused;
        return;
    }
    const size = b < 1024 ? '<1 KB' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
    el.textContent = 'Local chat cache: ' + size
        + '. Browsers usually allow about 5 MB; if it fills up, download a backup and delete old chats.' + paused;
}
/* ── Full backup / restore (chats + folders) ─────────────────────────────── */
function backupPayload() {
    const d = store();
    return {
        app: 'musa-ai',
        schema: 2,
        exportedAt: new Date().toISOString(),
        data: {
            chats: (d.chats || []).map(({ sharePath, shareUrl, ...chat }) => chat),
            folders: d.folders || [],
            projects: typeof projectRecords === 'function'
                ? projectRecords().map(project => readProjectRecord(project.id)).filter(Boolean)
                : [],
            updatedAt: d.updatedAt || Date.now(),
        },
    };
}
function downloadBackup() {
    const backup = backupPayload();
    if (!backup.data.chats.length && !backup.data.projects.length && !backup.data.folders.length) {
        toast('Nothing to back up yet');
        return false;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    a.download = 'musa_backup_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
}
function parseBackup(text) {
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch {
        throw new Error('That file is not valid JSON');
    }
    const payload = raw?.data && (Array.isArray(raw.data.chats) || Array.isArray(raw.data.projects)) ? raw.data : raw;
    if (!payload || (!Array.isArray(payload.chats) && !Array.isArray(payload.projects)))
        throw new Error('That is not a Musa AI backup');
    /* Keep only well-formed chats/messages so a hand-edited or corrupt file
       cannot break rendering after a restore. */
    const chats = (Array.isArray(payload.chats) ? payload.chats : [])
        .filter(c => c && typeof c.id === 'string' && Array.isArray(c.msgs))
        .map(({ sharePath, shareUrl, ...c }) => ({
        ...c,
        title: typeof c.title === 'string' && c.title.trim() ? c.title : 'Untitled chat',
        msgs: c.msgs.filter(m => m && typeof m.text === 'string'),
    }))
        .filter(c => c.msgs.length);
    const folders = Array.isArray(payload.folders)
        ? payload.folders.filter(f => f && typeof f.id === 'string' && typeof f.name === 'string')
        : [];
    const projects = Array.isArray(payload.projects) && typeof normalizeProjectRecord === 'function'
        ? payload.projects.filter(item => item && /^[a-zA-Z0-9_-]{1,100}$/.test(item.id))
            .map(normalizeProjectRecord).filter(Boolean)
        : [];
    if (!chats.length && !projects.length && !folders.length)
        throw new Error('The backup contains no usable chats or projects');
    return { chats, folders, projects };
}
function applyBackup(data) {
    /* Import is additive: tombstones from the file are ignored so restoring a
       backup can never delete chats that exist on this account. */
    const current = store();
    const shared = new Map();
    for (const chat of current.chats) {
        if (chat.shareUrl)
            shared.set(chat.id, { shareUrl: chat.shareUrl, sharePath: chat.sharePath });
    }
    const chats = data.chats.map(chat => ({ ...chat, ...shared.get(chat.id) }));
    const merged = mergeStore(current, { chats, folders: data.folders || [], deleted: [] });
    let projects = 0;
    let skippedProjects = 0;
    const deletedProjects = new Set(typeof readProjectIndex === 'function' ? readProjectIndex().deleted : []);
    for (const project of data.projects || []) {
        if (deletedProjects.has(project.id) || (readProjectRecord(project.id)?.updatedAt ?? -1) >= project.updatedAt) {
            skippedProjects++;
            continue;
        }
        try {
            saveProjectRecord(project);
            projects++;
        }
        catch {
            skippedProjects++;
        }
    }
    save(merged);
    return { chats: data.chats.length, total: merged.chats.length, projects, skippedProjects };
}
/* ════════════════════════════════════════
   CLOUD SYNC  (Puter KV — per-user key/value)
   localStorage is the fast cache + offline fallback.
   KV is the source of truth across devices.
   All cloud ops are fully non-blocking & swallowed — they can NEVER
   break the send path or the UI.

   Deletion across devices uses TOMBSTONES: each store carries a
   `deleted` array of chat ids. An id in `deleted` on ANY device means
   that chat is gone everywhere. This prevents the classic union-merge
   "resurrection" bug where a deleted chat reappears after sync.
   ════════════════════════════════════════ */
/* ── Low-balance circuit breaker ───────────────────────────────────────
   Puter shows its own modal for a low account balance. Its 10s KV poll used
   to reopen that modal forever after credits ran out. One low-balance
   response now parks ALL cloud traffic locally, stops the poll, and remembers
   the state on this device until the user explicitly retries (after topping
   up, or after switching to a custom provider like NVIDIA NIM). */
let _cloudBlocked = false;
let _cloudBlockedFor = '';
let _cloudNoticeAt = 0;
function cloudBlockedKey() { return 'musa_cloud_lowbalance_' + (user || 'anon'); }
function cloudSuspended() {
    const key = cloudBlockedKey();
    if (key !== _cloudBlockedFor) {
        _cloudBlockedFor = key;
        try {
            _cloudBlocked = !!localStorage.getItem(key);
        }
        catch {
            _cloudBlocked = false;
        }
    }
    return _cloudBlocked;
}
function isLowBalanceError(e) {
    const raw = (e && (e.message || e.error || e.code || e.type || e.name)) || e;
    const s = String(raw || '').toLowerCase();
    return /low.?balance|insufficient.?fund|not enough funding|please upgrade|out of credits|credits?.{0,24}(?:run|ran|used) out|billing/.test(s);
}
function markCloudLowBalance(e) {
    if (!isLowBalanceError(e))
        return false;
    const key = cloudBlockedKey();
    _cloudBlockedFor = key;
    _cloudBlocked = true;
    try {
        localStorage.setItem(key, String(Date.now()));
    }
    catch { }
    stopLiveSync();
    if (Date.now() - _cloudNoticeAt > 60000) {
        _cloudNoticeAt = Date.now();
        devLog('Puter cloud paused — low balance', 'warn');
        try {
            toast('Puter cloud paused — low balance. Chats are safe on this device; add funds or use a custom provider.', 'err', 7000, 'toast', { label: 'Retry', handler: resumeCloudAfterLowBalance });
        }
        catch { }
    }
    return true;
}
function resumeCloudAfterLowBalance() {
    const key = cloudBlockedKey();
    _cloudBlockedFor = key;
    _cloudBlocked = false;
    _cloudNoticeAt = 0;
    try {
        localStorage.removeItem(key);
    }
    catch { }
    devLog('Puter cloud sync resumed', 'ok');
    startLiveSync();
    if (typeof syncProfileFromCloud === 'function')
        void syncProfileFromCloud(true);
    /* One real probe decides immediately whether funds are back. If they are
       not, markCloudLowBalance() parks the sync again without a poll loop. */
    cloudRev().catch(() => { });
}
/* Resolves true only on a confirmed write. Callers that gate retries (chat
   body signatures, rev bumps) depend on knowing whether the write landed. */
function cloudPush(key, value) {
    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false)
            return Promise.resolve(false);
        if (cloudSuspended())
            return Promise.resolve(false);
        if (!window.puter || typeof puter.kv?.set !== 'function')
            return Promise.resolve(false);
        return Promise.resolve(puter.kv.set(key, value)).then(() => true).catch(e => {
            markCloudLowBalance(e);
            devLog('cloudPush failed: ' + (e && e.message || e), 'warn');
            return false;
        });
    }
    catch (e) {
        markCloudLowBalance(e);
        devLog('cloudPush sync error: ' + (e && e.message || e), 'warn');
        return Promise.resolve(false);
    }
}
async function cloudPull(key, distinguishFailure = false) {
    const unavailable = distinguishFailure ? undefined : null;
    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false)
            return unavailable;
        if (cloudSuspended())
            return unavailable;
        if (!window.puter || typeof puter.kv?.get !== 'function')
            return unavailable;
        return (await puter.kv.get(key)) ?? null;
    }
    catch (e) {
        markCloudLowBalance(e);
        return unavailable;
    }
}
async function cloudDel(key) {
    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false)
            return null;
        if (cloudSuspended())
            return null;
        if (!window.puter || typeof puter.kv?.del !== 'function')
            return null;
        return await Promise.resolve(puter.kv.del(key));
    }
    catch (e) {
        markCloudLowBalance(e);
        return null;
    }
}
/* ── Sharded chat storage ──────────────────────────────────────────────
   A single Puter KV value is capped at ~400 KB, which one image-heavy chat
   can exceed. Chats therefore live in their own keys, and `musa2_<user>`
   becomes a small index (metadata, folders, tombstones) that every device
   can pull cheaply on each sync tick.
   Local storage still keeps the full store for instant/offline reads. */
let _chatPushSigs = new Map();
let _indexReady = false;
function chatCloudKey(id) { return 'musa_chat_' + (user || 'anon') + '_' + id; }
function cloudPushIndex(d) {
    if (cloudSuspended() || !user || !window.puter || typeof puter.kv?.set !== 'function')
        return Promise.resolve(false);
    const idx = buildIndex(d);
    let size = utf8Len(JSON.stringify(idx));
    if (size > 380 * 1024) {
        /* Enormous libraries: keep pinned + most recent metadata, never bodies. */
        const ranked = idx.chats.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (+b.updatedAt || 0) - (+a.updatedAt || 0));
        while (ranked.length && utf8Len(JSON.stringify({ ...idx, chats: ranked })) > 380 * 1024)
            ranked.pop();
        idx.chats = ranked;
    }
    return cloudPush('musa2_' + user, idx);
}
function queueChatPush(c, force = false) {
    if (cloudSuspended() || !c || !c.id || !user)
        return Promise.resolve(false);
    if (!window.puter || typeof puter.kv?.set !== 'function')
        return Promise.resolve(false);
    // A metadata placeholder must never replace the real conversation body.
    if (c.msgCount > 0 && !c.msgs?.length)
        return Promise.resolve(true);
    const account = user;
    const sig = sigOf(c);
    if (!force && _chatPushSigs.get(c.id) === sig)
        return Promise.resolve(true);
    /* Record the signature only after a confirmed write; otherwise a transient
       KV failure leaves the body missing while the index advertises the chat. */
    return cloudPush(chatCloudKey(c.id), fitChatForCloud(c)).then(ok => {
        if (ok && account === user)
            _chatPushSigs.set(c.id, sig);
        return ok;
    });
}
/* Limit initial uploads so a large library doesn't flood the provider. */
async function pushChatsBatched(chats) {
    const account = user;
    const sequence = saveSequence;
    for (let i = 0; i < chats.length; i += 4) {
        if (account !== user || sequence !== saveSequence || signingOut || cloudSuspended())
            return false;
        const results = await Promise.all(chats.slice(i, i + 4).map(c => queueChatPush(c, true)));
        if (!results.every(Boolean))
            return false;
        if (i + 4 < chats.length)
            await new Promise(resolve => setTimeout(resolve, 120));
    }
    return true;
}
/* Union-merge a local store with a remote one, respecting deletions on both sides.
   Merge priority is `updatedAt` (not `ts`) so a later title/message edit always
   wins — this fixes the "Naming…" bug where a title update had the same `ts` as
   the initial push and lost the merge. */
/* Cheap "did anything change?" probe: a tiny version counter in KV.
   Polling this (instead of pulling the whole store) keeps cross-device
   sync snappy without hammering Puter on every tick. */
let _localRev = -1;
async function cloudRev() {
    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false)
            return null;
        if (cloudSuspended())
            return null;
        if (!window.puter || typeof puter.kv?.get !== 'function')
            return null;
        const v = await Promise.resolve(puter.kv.get('musa_rev_' + user));
        return (v && (typeof v === 'object' ? v.rev : v)) || 0;
    }
    catch (e) {
        markCloudLowBalance(e);
        return null;
    }
}
function bumpCloudVersion() {
    const account = user;
    const rev = Math.max(Date.now(), _localRev + 1);
    _localRev = rev;
    cloudPush('musa_rev_' + account, { rev }).then(ok => {
        if (!ok && account === user && _localRev === rev)
            _localRev = -1;
    });
    broadcastChange(); // tell same-browser tabs to pull now
}
/* One-time upgrade from the old "everything in one KV value" layout. */
async function migrateLegacyRemote(remote, local, isLive) {
    const merged = mergeStore(local, remote);
    // @ts-ignore legacy classic-script port
    merged.chats.forEach(c => { if (!c.updatedAt)
        c.updatedAt = Date.parse(c.ts || 0) || Date.now(); });
    // @ts-ignore legacy classic-script port
    merged.updatedAt = Date.now();
    const account = user;
    const raw = JSON.stringify(merged);
    try {
        localStorage.setItem('musa2_' + account, raw);
    }
    catch {
        warnQuota(true);
        return false;
    }
    purgeAutoMemoryForChats(merged.deleted || []);
    if (isLive) {
        renderHistory();
        loadBranchesFromStore();
        renderActiveChat();
    }
    if (!await pushChatsBatched(merged.chats) || account !== user || signingOut ||
        localStorage.getItem('musa2_' + account) !== raw)
        return false;
    return cloudPushIndex(merged);
}
/* Fill in chat bodies for metadata rows discovered on first login. Batched
   so a large library doesn't stall or flood Puter. */
let _hydratingChats = false;
let _hydratePending = new Set();
let _hydrateOwner = null;
async function hydrateMissingChats(ids) {
    if (!user || !ids?.length)
        return;
    if (_hydrateOwner !== user) {
        _hydratePending.clear();
        _hydrateOwner = user;
    }
    /* Requests arriving mid-hydration are queued, not dropped — otherwise new
       placeholder ids stay empty until some unrelated rev change re-queues them. */
    ids.forEach(id => _hydratePending.add(id));
    if (_hydratingChats)
        return;
    _hydratingChats = true;
    try {
        while (_hydratePending.size) {
            const account = _hydrateOwner;
            if (account !== user) {
                _hydratePending.clear();
                break;
            }
            const batch = [..._hydratePending].slice(0, 4);
            batch.forEach(id => _hydratePending.delete(id));
            const bodies = await Promise.all(batch.map(id => cloudPull(chatCloudKey(id))));
            if (account !== user)
                continue;
            const d = store();
            let any = false, activeHydrated = false;
            bodies.forEach((b, i) => {
                if (!b || b.id !== batch[i] || !Array.isArray(b.msgs)) {
                    _localRev = -1;
                    return;
                }
                const idx = d.chats.findIndex(c => c && c.id === b.id);
                if (idx === -1)
                    return;
                const cur = d.chats[idx];
                const curEmpty = !(cur.msgs && cur.msgs.length);
                if (curEmpty && (+b.updatedAt || 0) < (+cur.updatedAt || 0)) {
                    _localRev = -1;
                    return;
                }
                if (curEmpty || (+b.updatedAt || 0) >= (+cur.updatedAt || 0)) {
                    d.chats[idx] = b;
                    any = true;
                    if (b.id === chatId)
                        activeHydrated = true;
                }
                _chatPushSigs.set(b.id, sigOf(b));
            });
            if (any) {
                try {
                    localStorage.setItem('musa2_' + user, JSON.stringify(d));
                }
                catch {
                    _localRev = -1;
                    warnQuota(true);
                    return;
                }
                renderHistory();
                if (activeHydrated && chatId && !busy && !chatMsgs.length)
                    renderActiveChat();
            }
            if (_hydratePending.size)
                await new Promise(r => setTimeout(r, 120));
        }
    }
    finally {
        _hydratingChats = false;
    }
}
let _syncChain = Promise.resolve();
function cloudSyncUser(isLive = false) {
    /* Serialize every full sync — poll, login and BroadcastChannel all funnel
       through here. Overlapping merges each write their own `out` snapshot and
       can lose tombstones/folders from the other one. */
    const account = user;
    _syncChain = _syncChain.then(async () => {
        if (account !== user || signingOut)
            return;
        await saveChain;
        if (account !== user || signingOut)
            return;
        const sequence = saveSequence;
        _indexReady = false;
        const ok = await _cloudSyncUserBody(isLive);
        if (account !== user || signingOut)
            return;
        _indexReady = !!ok && sequence === saveSequence;
        if (!_indexReady)
            _localRev = -1;
    });
    return _syncChain;
}
async function _cloudSyncUserBody(isLive = false) {
    try {
        if (cloudSuspended() || !user || !window.puter || typeof puter.kv?.get !== 'function')
            return;
        const account = user;
        const key = 'musa2_' + account;
        const remote = await cloudPull(key, true);
        if (remote === undefined || account !== user || signingOut)
            return false;
        // Read local state after the network wait. If another tab or a new turn
        // changes it during body downloads, discard this merge and retry next poll.
        const snapshot = localStorage.getItem(key);
        const local = snapshot ? JSON.parse(snapshot) : { chats: [] };
        if (!Array.isArray(local?.chats))
            return false;
        const current = () => account === user && !signingOut && snapshot === localStorage.getItem(key);
        if (remote === null) {
            if (!await pushChatsBatched(local.chats) || !current())
                return false;
            return await cloudPushIndex(local);
        }
        if (!Array.isArray(remote.chats))
            return false;
        if (isLegacyStore(remote))
            return await migrateLegacyRemote(remote, local, isLive);
        const uploads = [];
        let incomplete = false;
        const deleted = new Set([...(local.deleted || []), ...(remote.deleted || [])]);
        const localById = new Map();
        (local.chats || []).forEach(c => { if (c && c.id)
            localById.set(c.id, c); });
        const remoteIds = new Set((remote.chats || []).map(m => m && m.id));
        const merged = [];
        const toHydrate = [];
        let changed = false;
        for (const meta of (remote.chats || [])) {
            if (!meta || !meta.id || deleted.has(meta.id))
                continue;
            const mine = localById.get(meta.id);
            const rSig = +meta.updatedAt || 0;
            const lSig = mine ? (+mine.updatedAt || 0) : -1;
            const remoteNewer = !mine || rSig > lSig;
            /* A placeholder written on first login has metadata but no messages. */
            const emptyPlaceholder = !!(mine && !(mine.msgs && mine.msgs.length) && +meta.msgCount > 0);
            if (!remoteNewer && !emptyPlaceholder) {
                merged.push(mine);
                if (lSig > rSig)
                    uploads.push(mine);
                else
                    _chatPushSigs.set(mine.id, sigOf(mine));
                continue;
            }
            /* A brand-new device can discover hundreds of chats at once. Pulling
               every body synchronously would block login, so placeholders go in
               now and the bodies hydrate in the background. */
            if (!mine) {
                merged.push({ ...meta, msgs: [] });
                toHydrate.push(meta.id);
                changed = true;
                continue;
            }
            if (emptyPlaceholder) {
                merged.push(mine);
                toHydrate.push(meta.id);
                continue;
            }
            /* Remote is newer for a chat we already have — fetch its new body. */
            const fetched = await cloudPull(chatCloudKey(meta.id));
            if (account !== user || signingOut)
                return false;
            if (fetched?.id === meta.id && Array.isArray(fetched.msgs) && (+fetched.updatedAt || 0) >= rSig) {
                merged.push(fetched);
                _chatPushSigs.set(fetched.id, sigOf(fetched));
                changed = true;
            }
            else {
                // Stamping a stale body with remote metadata prevents all future retries.
                merged.push(mine);
                incomplete = true;
            }
        }
        /* Local chats missing from the index: created offline or on a new device. */
        for (const c of (local.chats || [])) {
            if (!c || !c.id || deleted.has(c.id) || remoteIds.has(c.id))
                continue;
            merged.push(c);
            uploads.push(c);
            changed = true;
        }
        const deletedFolders = new Set([...(local.deletedFolders || []), ...(remote.deletedFolders || [])]);
        const folderMap = Object.create(null);
        [...(remote.folders || []), ...(local.folders || [])].forEach(f => {
            if (f && f.id && !deletedFolders.has(f.id))
                folderMap[f.id] = f;
        });
        const out = {
            chats: merged, deleted: [...deleted], deletedFolders: [...deletedFolders],
            folders: Object.values(folderMap), updatedAt: Date.now(),
        };
        if (!current())
            return false;
        const remoteDelSet = new Set(remote.deleted || []);
        const publish = uploads.length || [...deleted].some(id => !remoteDelSet.has(id)) ||
            [...deletedFolders].some(id => !(remote.deletedFolders || []).includes(id));
        const structurallyChanged = changed || local.chats.length !== merged.length ||
            merged.some((chat, i) => chat !== local.chats[i]) ||
            (local.deleted || []).length !== deleted.size ||
            (local.deletedFolders || []).length !== deletedFolders.size ||
            (local.folders || []).length !== Object.keys(folderMap).length;
        if (structurallyChanged) {
            try {
                localStorage.setItem(key, JSON.stringify(out));
            }
            catch {
                warnQuota(true);
                return false;
            }
            removeChatDrafts(out.deleted);
            purgeAutoMemoryForChats(out.deleted);
            if (isLive) {
                renderHistory();
                loadBranchesFromStore();
                renderActiveChat();
            }
            else {
                devLog('Synced ' + merged.length + ' chat(s) from cloud', 'ok');
            }
        }
        if (toHydrate.length)
            void hydrateMissingChats(toHydrate);
        if (incomplete)
            return false;
        if (publish) {
            const beforeUpload = localStorage.getItem(key);
            if (!await pushChatsBatched(uploads) || account !== user || signingOut ||
                localStorage.getItem(key) !== beforeUpload)
                return false;
            if (!await cloudPushIndex(out) || account !== user || signingOut)
                return false;
            bumpCloudVersion();
        }
        return true;
    }
    catch {
        return false;
    }
}
/* Lightweight poll: only pull the full store when the cloud version changed. */
let _pollBusy = false;
async function pollCloud() {
    /* Never stack polls — if a tick's network work outlasts the 3s interval
       the calls pile up and the main thread queues their continuations, which
       shows up as periodic lag spikes. */
    if (_pollBusy || document.hidden || signingOut)
        return;
    _pollBusy = true;
    try {
        await _pollCloudBody();
    }
    finally {
        _pollBusy = false;
    }
}
async function _pollCloudBody() {
    const account = user;
    const rev = await cloudRev();
    if (account !== user || signingOut)
        return;
    if (rev === null) {
        if (typeof syncProjectsFromCloud === 'function')
            await syncProjectsFromCloud();
        return;
    }
    if (!_indexReady || rev !== _localRev) {
        _localRev = rev;
        await cloudSyncUser(true);
    }
    /* Settings + usage mirror are lightweight per-key pulls — run them on
       every tick so Memory / System Prompt / Capsules / Usage limits stay
       live across devices too (they push on every edit, now they pull live). */
    await pullSettingsUsage();
    await syncProfileFromCloud(true);
    if (typeof syncProjectsFromCloud === 'function')
        await syncProjectsFromCloud();
    /* Re-render the usage meter every tick so the "Resets in" countdown
       ticks down live (it's backed by the cloud-synced resetAt now). */
    if (typeof renderUsageMeter === 'function')
        renderUsageMeter(true);
}
/* Pull usage + per-user settings (memory, system prompt, capsules) from the
   cloud and re-render where they changed. Cheap: a few small KV gets per tick. */
let _lastUsageSig = '';
async function pullSettingsUsage() {
    const account = user;
    if (cloudSuspended() || !user || !window.puter || typeof puter.kv?.get !== 'function')
        return;
    try {
        // Usage (per-day key)
        const k = usageKey();
        if (k) {
            const remote = await cloudPull(k);
            if (account !== user)
                return;
            if (remote && typeof remote === 'object') {
                const local = getUsage();
                const merged = { calls: Math.max(local.calls, remote.calls || 0), tokens: Math.max(local.tokens, remote.tokens || 0), resetAt: Math.max(local.resetAt || 0, remote.resetAt || 0) || nextMidnight() };
                const sig = JSON.stringify(merged);
                if (sig !== _lastUsageSig) {
                    _lastUsageSig = sig;
                    localStorage.setItem(k, JSON.stringify(merged));
                    /* Always push the merged union back to the cloud so every device
                       converges on the max across devices. The earlier guard
                       (only push if resetAt changed) meant a count/token-only update
                       on an already-shared reset boundary never propagated, leaving
                       the two devices' counters split. puter.kv is last-write-wins,
                       so re-pushing the max is safe and is what keeps them in sync. */
                    cloudPush(k, merged);
                    bumpCloudVersion();
                    renderUsageMeter(true);
                }
            }
        }
        // Per-user settings (memory, system prompt, capsules) — always re-pull;
        // the per-key comparisons below prevent redundant writes/re-renders, and
        // relying on the local sig would miss a CHANGE made on another device.
        for (const base of ['theme', 'rate limit', 'mode', 'modelTier', 'autoMemory']) {
            const remote = await cloudPull(userKey(base));
            if (account !== user)
                return;
            if (remote === null || remote === undefined)
                continue;
            let local;
            if (base === 'theme') {
                local = getSetting('theme', null);
                let winner = remote;
                if (remote && typeof remote === 'object' && remote.v) {
                    const remoteTs = remote.ts || 0;
                    const localTs = (local && local.ts) || 0;
                    if (remoteTs >= localTs)
                        winner = remote;
                    else
                        winner = local;
                }
                const current = document.body.getAttribute('data-theme') || 'light';
                const choice = (winner && ['dark', 'light', 'system'].includes(winner.v)) ? winner.v : 'light';
                if (winner && winner.v)
                    setSetting('theme', winner);
                const eff = effectiveTheme(choice);
                if (eff !== current)
                    applyThemeAttribute(eff);
            }
            else if (base === 'modelTier') {
                if (!busy && !window.__aiRunning && Object.hasOwn(MODEL_TIERS, remote) && remote !== getModelTier()) {
                    setSetting('modelTier', remote, false);
                    syncConnectivityModel();
                }
            }
            else if (base === 'mode') {
                /* Don't override a mode adopted from the currently open chat. */
                if (!_modeLocked && remote && ['norm', 'dev', 'root'].includes(remote) && remote !== currentMode) {
                    /* Mirror another device's mode without wiping this device's open chat. */
                    applyMode(remote, { resetChat: false, persist: false, remember: true });
                }
            }
            else if (base === 'rate limit') {
                if (typeof remote === 'number' && remote !== window._remoteRateLimitMs) {
                    window._remoteRateLimitMs = remote;
                    renderUsageMeter(true);
                }
            }
            else if (base === 'autoMemory') {
                /* Whole-array last-write-wins (the value carries its own ts). */
                const remoteObj = Array.isArray(remote) ? { ts: 0, items: remote }
                    : (remote && typeof remote === 'object' ? remote : null);
                if (remoteObj && (remoteObj.ts || 0) > (getAutoMem().ts || 0)) {
                    localStorage.setItem(userKey('autoMemory'), JSON.stringify(remoteObj));
                }
            }
        }
        /* Sync all other user settings that are pushed to cloud but not handled above.
           These are simple last-write-wins values (no timestamp in localStorage). */
        for (const base of [
            'density', 'accent', 'focusmode', 'reducemotion', 'followups', 'autotitle', 'draftwarn', 'autospeak',
            'voiceEngine', 'voiceRate', 'voiceURI', 'ttsVoice', 'nickname',
            'tone', 'chaos', 'memlearning', 'agentmode', 'agentapproval', 'webaccess'
        ]) {
            try {
                const remote = await cloudPull(userKey(base));
                if (account !== user)
                    return;
                if (remote !== null && remote !== undefined) {
                    localStorage.setItem(userKey(base), JSON.stringify(remote));
                    /* Re-apply UI-affecting settings immediately. */
                    if (base === 'density') {
                        document.body.classList.toggle('compact', remote === 'compact');
                        ringSeg('profDensity', 'seg-btn', d => d.dataset.density, remote);
                    }
                    else if (base === 'accent') {
                        applyAccent(remote);
                    }
                    else if (base === 'focusmode') {
                        setFocusMode(!!remote, true, false);
                    }
                    else if (base === 'reducemotion') {
                        document.body.classList.toggle('reduce-motion', !!remote);
                        ringSw('swMotion', !!remote);
                    }
                    else if (base === 'followups')
                        ringSw('swFollowups', !!remote);
                    else if (base === 'autotitle')
                        ringSw('swAutotitle', !!remote);
                    else if (base === 'draftwarn')
                        ringSw('swDraftWarn', !!remote);
                    else if (base === 'autospeak')
                        ringSw('swAutospeak', !!remote);
                    else if (base === 'agentmode') {
                        ringSw('swAgentMode', !!remote);
                        try {
                            updateAgentDot();
                        }
                        catch { }
                    }
                    else if (base === 'agentapproval')
                        ringSw('swAgentApproval', !!remote);
                    else if (base === 'webaccess')
                        ringSw('swWebAccess', !!remote);
                    else if (base === 'voiceEngine') {
                        syncVoiceEngineUI();
                        ringSeg('profVoiceEngine', 'seg-btn', d => d.dataset.engine, remote);
                    }
                    else if (base === 'voiceRate') {
                        const r = $('voiceRate'), rv = $('voiceRateVal');
                        if (r)
                            r.value = remote;
                        if (rv)
                            rv.textContent = parseFloat(remote).toFixed(1) + '×';
                    }
                    else if (base === 'voiceURI') {
                        const v = $('voiceSelect');
                        if (v)
                            v.value = remote;
                    }
                    else if (base === 'ttsVoice') {
                        const v = $('ttsVoiceSelect');
                        if (v)
                            v.value = remote;
                    }
                    else if (base === 'nickname') {
                        const n = $('profNick');
                        if (n && document.activeElement !== n)
                            n.value = remote;
                    }
                    else if (base === 'tone' && Object.hasOwn(TONES, remote))
                        currentTone = remote;
                    else if (base === 'chaos') {
                        chaosMode = !!remote;
                        const cb = $('chaosToggleBtn');
                        if (cb)
                            cb.classList.toggle('active', chaosMode);
                    }
                    else if (base === 'memlearning') {
                        ringSw('swMemory', !!remote);
                        if (!remote) {
                            try {
                                window.clearPendingLearnFns?.();
                            }
                            catch { }
                        }
                    }
                }
            }
            catch { /* ignore per-setting */ }
        }
        /* Refresh any open capsule panel when a capsule arrives from another device. */
        if (typeof checkCapsules === 'function')
            checkCapsules();
    }
    catch (e) { /* cloud unavailable — keep local */ }
}
/* Cross-device delete: mark the id as tombstoned everywhere, drop it
   locally, and push immediately. The live-sync loop (below) then
   propagates it to every other device. */
function tombstoneChats(ids) {
    const d = store();
    const removed = new Set(ids);
    removeChatDrafts(ids);
    d.deleted = [...new Set([...(d.deleted || []), ...ids])];
    d.chats = d.chats.filter(c => !removed.has(c.id));
    save(d);
    for (const id of removed) {
        cloudDel(chatCloudKey(id));
        _chatPushSigs.delete(id);
    }
    purgeAutoMemoryForChats(ids);
}
/* ════════════════════════════════════════
   LIVE SYNC  — periodic pull so chats/modes/deletes from another
   device show up here without a reload. Runs every 15s while signed in.
   Reuses the same non-blocking cloud path; never interrupts the UI.
   ════════════════════════════════════════ */
const LIVE_SYNC_MS = 10000;
let _liveSyncTimer = null;
let _bc = null;
function startLiveSync() {
    stopLiveSync();
    if (cloudSuspended()) {
        devLog('Live sync skipped — Puter cloud paused (low balance)', 'warn');
        return;
    }
    // Cross-device: cheap 10s version poll (only pulls the full store when the
    // cloud version changed). BroadcastChannel still makes same-browser tabs instant.
    _liveSyncTimer = setInterval(pollCloud, LIVE_SYNC_MS);
    // Same-browser (two tabs/windows on this machine): truly instant via BroadcastChannel.
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            _bc = new BroadcastChannel('musa2_sync_' + (user || 'anon'));
            _bc.onmessage = async (e) => {
                if (e.data && e.data.type === 'changed') {
                    await cloudSyncUser(true);
                    await pullSettingsUsage();
                    await syncProfileFromCloud(true);
                }
                else if (e.data && e.data.type === 'toast') {
                    toast(e.data.msg, e.data.toastType || '');
                }
                else if (e.data && e.data.type === 'devlog') {
                    devLog(e.data.msg, e.data.toastType || '');
                }
            };
        }
        catch {
            _bc = null;
        }
    }
}
function stopLiveSync() {
    if (_liveSyncTimer) {
        clearInterval(_liveSyncTimer);
        _liveSyncTimer = null;
    }
    if (_bc) {
        try {
            _bc.close();
        }
        catch { }
        _bc = null;
    }
}
/* Reconnect is an explicit sync boundary: pull the current cloud index first,
   merge by updatedAt, then retry local-only bodies and tombstones. */
if (typeof window.addEventListener === 'function')
    window.addEventListener('offline', () => stopLiveSync());
if (typeof window.addEventListener === 'function')
    window.addEventListener('online', () => {
        if (!user)
            return;
        setTimeout(async () => {
            try {
                await cloudSyncUser(true);
                await syncProfileFromCloud(true);
                const rev = await cloudRev();
                if (_indexReady && rev !== null)
                    _localRev = rev;
                startLiveSync();
                renderHistory();
            }
            catch { }
        }, 250);
    });
/* When this tab saves, tell other tabs on the SAME browser to pull now. */
function broadcastChange() {
    if (_bc) {
        try {
            _bc.postMessage({ type: 'changed' });
        }
        catch { }
    }
}
function broadcastToast(msg, type = '') {
    if (_bc) {
        try {
            _bc.postMessage({ type: 'toast', msg, toastType: type });
        }
        catch { }
    }
}
function broadcastDevLog(msg, type = '') {
    if (_bc) {
        try {
            _bc.postMessage({ type: 'devlog', msg, toastType: type });
        }
        catch { }
    }
}
/* ════════════════════════════════════════
   PER-USER CLOUD-BACKED SETTINGS
   Memory, custom system prompt, and time capsules are now stored
   per-user AND mirrored to Puter KV so they work across devices.
   Old global keys (musa_notes / musa_sysprompt) are migrated once.
   ════════════════════════════════════════ */
function userKey(base) { return 'musa_' + base + '_' + (user || 'anon'); }
function getSetting(base, fallback) {
    try {
        return JSON.parse(localStorage.getItem(userKey(base)) || JSON.stringify(fallback));
    }
    catch {
        return fallback;
    }
}
function setSetting(base, value, sync = true) {
    const k = userKey(base);
    try {
        localStorage.setItem(k, JSON.stringify(value));
    }
    catch {
        warnQuota(true);
    }
    if (sync)
        cloudPush(k, value); // mirror to cloud even if local storage is full
}
/* Pull these settings down from the cloud on login so another device's
   edits surface here. */
async function syncSettingsFromCloud() {
    const account = user;
    if (!user || cloudSuspended())
        return;
    for (const base of ['notes', 'sysprompt', 'capsules', 'gallery', 'reactions', 'savedPrompts']) {
        try {
            const remote = await cloudPull(userKey(base));
            if (account !== user)
                return;
            if (remote === null || remote === undefined)
                continue;
            const local = (() => { try {
                return JSON.parse(localStorage.getItem(userKey(base)));
            }
            catch {
                return null;
            } })();
            /* Timestamp last-write-wins. The old rules (union / longest-wins) made
               deletions impossible: a trimmed memory, removed capsule or reaction
               decrement always came back from a stale device on next login. Legacy
               untimestamped values still fall back to "longer wins" once. */
            const isWrapped = v => !!(v && typeof v === 'object' && !Array.isArray(v) && Number.isFinite(+v.ts));
            const rv = isWrapped(remote) ? remote : { ts: 0, v: remote };
            const lv = isWrapped(local) ? local : { ts: 0, v: local };
            let winner = null;
            if (+rv.ts > +lv.ts)
                winner = rv;
            else if (+rv.ts === +lv.ts && JSON.stringify(rv.v ?? '').length > JSON.stringify(lv.v ?? '').length)
                winner = rv;
            if (winner) {
                localStorage.setItem(userKey(base), JSON.stringify(winner));
                if (base === 'capsules')
                    devLog('Synced capsules from cloud', 'ok');
            }
        }
        catch { /* cloud unavailable for this key — skip */ }
    }
}
/* Convenience accessors used throughout the app.
   Memory / system prompt / capsules / reactions carry their own timestamp so a
   deliberate delete or trim wins the cross-device merge (plain "longest wins"
   resurrected old content). Legacy plain values are still read correctly. */
function unwrapTs(v, field, fallback) {
    if (v && typeof v === 'object' && !Array.isArray(v) && field in v)
        return v[field];
    return v === null || v === undefined ? fallback : v;
}
function getMemory() { const v = unwrapTs(getSetting('notes', ''), 'v', ''); return typeof v === 'string' ? v : ''; }
function setMemory(v) { setSetting('notes', { ts: Date.now(), v: String(v || '') }); }
function getSysPrompt() { const v = unwrapTs(getSetting('sysprompt', ''), 'v', ''); return typeof v === 'string' ? v : ''; }
function setSysPrompt(v) { setSetting('sysprompt', { ts: Date.now(), v: String(v || '') }); }
function getCapsules() {
    const v = unwrapTs(getSetting('capsules', []), 'items', []);
    /* Malformed synced/imported capsules must not throw inside the delivery
       interval or the capsule modal. */
    return Array.isArray(v)
        ? v.filter(c => c && typeof c.text === 'string' && Number.isFinite(Number(c.deliverAt)))
        : [];
}
function setCapsules(v) { setSetting('capsules', { ts: Date.now(), items: Array.isArray(v) ? v : [] }); }
