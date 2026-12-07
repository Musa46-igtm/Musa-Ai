"use strict";
/* ════════════════════════════════════════
   AUTH
   ════════════════════════════════════════ */
async function boot() {
    document.body.setAttribute('data-theme', effectiveTheme(storedThemeChoice()));
    try {
        document.body.classList.toggle('compact', getSetting('density', 'comfortable') === 'compact');
        document.body.classList.toggle('reduce-motion', !!getSetting('reducemotion', false));
        applyAccent(getSetting('accent', 'sand'));
        setFocusMode(!!getSetting('focusmode', false), true, false);
    }
    catch { }
    /* Always verify the live Puter session — never trust the cache alone.
       The cache is only used to match the correct per-user data store AFTER
       Puter confirms who is actually signed in. This prevents one account's
       data from leaking into a different account's session. */
    try {
        const isLoggedIn = await puter.auth.isSignedIn();
        if (isLoggedIn) {
            const u = await puter.auth.getUser();
            const liveId = u.username || u.email || 'User';
            /* If the cached ID doesn't match the live session, clear stale data */
            const cached = localStorage.getItem('musa_user_id');
            if (cached && cached !== liveId) {
                localStorage.removeItem('musa_user_id');
                devLog('Stale session cleared (was ' + cached + ', now ' + liveId + ')', 'warn');
            }
            await authOK(liveId);
            return;
        }
    }
    catch (e) {
        devLog('Auth check: ' + e.message, 'err');
    }
    /* No active Puter session — clear any stale cache and show auth screen */
    localStorage.removeItem('musa_user_id');
    /* Auth screen is visible by default — nothing more needed */
}
async function authOK(id) {
    $('authScreen').classList.add('gone');
    user = id;
    localStorage.setItem('musa_user_id', id);
    /* Account switch (or sign-in without reload) must never carry the previous
       account's in-memory conversation/branches/temp state into the new one. */
    chatId = null;
    chatMsgs = [];
    branches = [];
    activeBranch = null;
    _modeLocked = false;
    busy = false;
    abortRequested = false;
    tempChat = false;
    window.__aiRunning = false;
    if (_rateRetryTimer) {
        clearTimeout(_rateRetryTimer);
        _rateRetryTimer = null;
    }
    const _chatEl = $('chat');
    if (_chatEl)
        _chatEl.innerHTML = '';
    _lastUsageSig = '';
    /* boot() ran before we knew the user, so it could only read anon settings.
       Re-apply the signed-in account's own local preferences immediately. */
    try {
        applyThemeAttribute(effectiveTheme(storedThemeChoice()));
        document.body.classList.toggle('compact', getSetting('density', 'comfortable') === 'compact');
        document.body.classList.toggle('reduce-motion', !!getSetting('reducemotion', false));
        applyAccent(getSetting('accent', 'sand'));
        setFocusMode(!!getSetting('focusmode', false), true, false);
    }
    catch { }
    migrateLocalUsage(); // fold old local-date usage into the new UTC key
    $('sbAvatar').textContent = id.charAt(0).toUpperCase();
    $('sbUname').textContent = id.split('@')[0];
    devLog('Signed in as ' + id, 'ok');
    /* Fresh per-account push bookkeeping (accounts can be switched). */
    _chatPushSigs = new Map();
    _cloudSeedTried = false;
    /* Pull latest chats from cloud first so this device reflects other devices */
    const history = $('histList');
    if (history && !store().chats.length) {
        history.setAttribute('aria-busy', 'true');
        history.innerHTML = '<span class="sr-only">Loading conversations</span>' +
            '<div class="history-skeleton" aria-hidden="true"><i></i><i></i><i></i></div>';
    }
    else
        renderHistory();
    try {
        await cloudSyncUser();
    }
    finally {
        history?.removeAttribute('aria-busy');
        renderHistory();
    }
    /* After the first sync every local chat has a known cloud signature, so
       later saves only push what actually changed. */
    seedPushSigs(store());
    /* Seed our version marker from the cloud so the live poll doesn't think
       everything changed on the first tick (and doesn't miss anything either). */
    const r0 = await cloudRev();
    if (r0 !== null)
        _localRev = r0;
    /* One-time correction: overwrite today's cloud usage if the old bug had
       inflated it. MUST run BEFORE syncUsageFromCloud, otherwise that pull's
       max-merge resurrects the polluted cloud value into our corrected local. */
    await pushUsageCorrection();
    /* Pull this device's daily usage mirror so the counter reflects other devices too */
    await syncUsageFromCloud();
    /* Migrate old global memory/system-prompt keys, then pull memory +
       custom system prompt + time capsules from the cloud. */
    migrateLegacySettings();
    await syncSettingsFromCloud();
    /* Begin live cross-device sync: pull chats/modes/deletes every 15s
       so another device's changes appear here without a reload. */
    startLiveSync();
    renderHistory();
    restoreMode();
    initDevToggle();
    updateModeUI(currentMode);
    applyModelUI(getSetting('model', null));
    /* Restore the temporary-chat preference (the conversation itself never persists). */
    try {
        tempChat = localStorage.getItem('musa_temp_' + (user || 'anon')) === '1';
    }
    catch { }
    if (tempChat) {
        const btn = $('tempChatBtn');
        if (btn)
            btn.setAttribute('aria-pressed', 'true');
        /* renderHistory() above ran before the preference was restored, so the
           quiet sidebar label needs one more pass to show up on first paint. */
        renderHistory();
        syncWelcomeTempNote();
    }
    setGreeting();
    /* The welcome markup is already visible on first paint. showWelcome() wires
       its composer when starting a new chat, but a fresh sign-in goes through
       authOK() instead — without this the home send button stayed disabled and
       clicking it did nothing. */
    initWelcomeComposer();
    wireScreenNav();
    checkCapsules();
    renderUsageMeter();
    /* First-run onboarding tour for new accounts (once per user). */
    try {
        maybeShowOnboarding();
    }
    catch { }
    // Repair any stuck "Naming…" titles (including the older three-dot spelling)
    const stuckTitle = t => t === 'Naming…' || t === 'Naming...';
    const d = store();
    if (d.chats.some(c => stuckTitle(c.title))) {
        (async () => {
            for (const c of store().chats) {
                if (stuckTitle(c.title) && c.msgs.length > 0) {
                    const newT = await genTitle(c.msgs[0].text);
                    const d2 = store();
                    const idx = d2.chats.findIndex(ch => ch.id === c.id);
                    if (idx !== -1) {
                        d2.chats[idx].title = newT;
                        d2.chats[idx].updatedAt = Date.now();
                        save(d2);
                    }
                }
            }
            renderHistory();
        })();
    }
}
$('googleBtn').onclick = async () => {
    const btn = $('googleBtn');
    const errDiv = $('authErrMsg');
    if (errDiv)
        errDiv.style.display = 'none';
    if (!window.puter || !puter.auth) {
        if (errDiv) {
            errDiv.textContent = 'Could not reach the sign-in service. Check your connection and reload.';
            errDiv.style.display = 'block';
        }
        return;
    }
    btn.disabled = true;
    btn.classList.add('loading');
    try {
        await puter.auth.signIn();
        const u = await puter.auth.getUser();
        await authOK(u.username || u.email || 'User');
    }
    catch (e) {
        devLog('Google auth failed: ' + (e && e.message), 'err');
        const msg = (e?.message || '').toLowerCase();
        const isPopupBlocked = msg.includes('popup') || msg.includes('blocked') || msg.includes('closed') || msg.includes('cancel') || msg.includes('open');
        const isNetwork = msg.includes('network') || msg.includes('fetch') || msg.includes('offline') || msg.includes('timeout');
        const text = isPopupBlocked
            ? 'Sign-in was interrupted. Allow popups for this site, then try again.'
            : isNetwork
                ? 'Network problem during sign-in. Check your connection and try again.'
                : 'Sign-in failed. Please try again in a moment.';
        if (errDiv) {
            errDiv.textContent = text;
            errDiv.style.display = 'block';
        }
        else
            toast(text, 'err');
    }
    finally {
        btn.classList.remove('loading');
        btn.disabled = false;
    }
};
$('authPrivacyBtn').addEventListener('click', () => {
    openModal('Privacy', `
    <div class="privacy-sheet">
      <p><strong>Your conversations belong to you.</strong> Chats, memories and preferences are stored in your own Puter account and mirrored between your signed-in devices. Nothing is sent to a server we operate — there isn't one.</p>
      <p><strong>Model calls</strong> go directly from your browser to the model provider through Puter. Like any AI service, prompts are processed to generate a reply; avoid sharing secrets you wouldn't share with any online assistant.</p>
      <p><strong>Web access</strong> is optional and on by default. When Musa searches or opens a page, that query or URL goes to Puter or a free no-key search service — you can switch it off any time in Settings → Web access. Website results are read only; nothing on a page can change your settings.</p>
      <p><strong>Temporary chat</strong> keeps a conversation out of local storage and cloud sync entirely.</p>
      <p><strong>Data controls</strong> in Settings let you export everything, delete every conversation, or forget what the assistant has learned.</p>
      <p class="privacy-note">Sign out at any time from Settings → Account.</p>
    </div>`);
});
/* ════════════════════════════════════════
   SIDEBAR
   ════════════════════════════════════════ */
/* The hamburger morphs hamburger → directional arrow → close X. [data-state]
   picks which glyph is shown; [data-dir] mirrors the arrow when a drag is
   pushed back the other way. */
function setMenuIcon(state, dir) {
    const b = $('menuBtn');
    if (!b)
        return;
    if (b.dataset.state !== state) {
        b.dataset.state = state;
        b.setAttribute('aria-expanded', state === 'close' ? 'true' : 'false');
    }
    if (dir && b.dataset.dir !== dir)
        b.dataset.dir = dir;
}
const desktopSidebarQuery = window.matchMedia('(min-width: 768px)');
const sidebar = $('sidebar');
const sidebarTrigger = $('menuBtn');
const originalSidebarClose = $('sbClose');
const sidebarClose = window.musaUiElement?.('button', 'sb-close', {
    id: 'sbClose', 'aria-label': 'Close sidebar'
}) || originalSidebarClose;
if (sidebarClose !== originalSidebarClose) {
    sidebarClose.append(...originalSidebarClose.childNodes);
    originalSidebarClose.replaceWith(sidebarClose);
}
function openSb() {
    if (desktopSidebarQuery.matches || sidebar.classList.contains('open'))
        return;
    sidebar.classList.add('open');
    $('sbOverlay').classList.add('on');
    sidebar.inert = false;
    setMenuIcon('close', undefined);
    if (tempChat) {
        const row = $('histList').querySelector('.sb-item.temp');
        row?.replaceWith(tempHistoryRow(tempSessionTitle()));
    }
    sidebarClose.focus({ preventScroll: true });
}
function closeSb() {
    const wasOpen = sidebar.classList.contains('open');
    sidebar.classList.remove('open');
    $('sbOverlay').classList.remove('on');
    setMenuIcon('menu', undefined);
    if (wasOpen && sidebar.contains(document.activeElement) && !desktopSidebarQuery.matches) {
        sidebarTrigger.focus({ preventScroll: true });
    }
    sidebar.inert = desktopSidebarQuery.matches ? desktopSidebarCollapsed : true;
}
sidebarTrigger.onclick = () => sidebar.classList.contains('open') ? closeSb() : openSb();
sidebarClose.onclick = closeSb;
$('sbOverlay').onclick = closeSb;
sidebar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !sidebar.classList.contains('open'))
        return;
    event.preventDefault();
    closeSb();
});
const desktopSidebarButtons = document.querySelectorAll('.desktop-sidebar-toggle');
let desktopSidebarCollapsed = false;
try {
    desktopSidebarCollapsed = localStorage.getItem('musa_desktop_sidebar') === 'collapsed';
}
catch { }
function syncDesktopSidebar() {
    const collapsed = desktopSidebarQuery.matches && desktopSidebarCollapsed;
    document.body.classList.toggle('desktop-sidebar-collapsed', collapsed);
    sidebar.inert = desktopSidebarQuery.matches ? collapsed : !sidebar.classList.contains('open');
    for (const button of desktopSidebarButtons) {
        button.setAttribute('aria-expanded', String(!collapsed));
        button.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
        button.querySelector('.sr-only').textContent = button.title;
    }
}
for (const button of desktopSidebarButtons) {
    button.onclick = () => {
        desktopSidebarCollapsed = !desktopSidebarCollapsed;
        try {
            localStorage.setItem('musa_desktop_sidebar', desktopSidebarCollapsed ? 'collapsed' : 'expanded');
        }
        catch { }
        syncDesktopSidebar();
    };
}
desktopSidebarQuery.addEventListener?.('change', () => {
    closeSb();
    syncDesktopSidebar();
});
syncDesktopSidebar();
/* Mobile drawer: a live drag that tracks the finger instead of snapping at a
   fixed threshold. The panel follows the touch, the menu button morphs into a
   direction-aware arrow while you drag (flipping if you push back), and it
   settles into a close X when the drawer is open. We deliberately avoid the
   screen edges so we never fight Android's system back gesture, and swipes
   inside horizontally scrollable content (code blocks, tables) are ignored. */
(function sidebarSwipe() {
    const sb = $('sidebar'), ov = $('sbOverlay');
    if (!sb || !ov)
        return;
    const inHScroll = node => {
        for (let n = node; n && n !== document.body; n = n.parentElement) {
            const o = getComputedStyle(n).overflowX;
            if ((o === 'auto' || o === 'scroll') && n.scrollWidth > n.clientWidth + 4)
                return true;
        }
        return false;
    };
    /* Rubber-band past both ends so over-dragging resists rather than overshoots. */
    const band = v => v < 0 ? v * 0.32 : v > 1 ? 1 + (v - 1) * 0.32 : v;
    let active = false, horizontal = false, sx = 0, sy = 0;
    let startOpen = false, w = 264, prog = 0;
    let dir = 'right', dirX = 0, lastX = 0, lastT = 0, vel = 0;
    let frame = 0;
    function paint() {
        frame = 0;
        sb.style.transform = 'translateX(' + ((prog - 1) * 100).toFixed(3) + '%)';
        ov.style.opacity = prog.toFixed(3);
        /* Fully extended reads as "close"; otherwise the arrow tracks direction. */
        // @ts-ignore legacy classic-script port
        if (prog >= 0.995)
            setMenuIcon('close');
        else
            setMenuIcon('arrow', dir);
    }
    /* Drop the inline styles so the CSS classes animate the rest of the way. */
    function settle(open) {
        sb.style.transform = '';
        ov.style.opacity = '';
        if (open)
            openSb();
        else
            closeSb();
    }
    document.addEventListener('touchstart', e => {
        if (desktopSidebarQuery.matches || e.touches.length !== 1)
            return;
        const t = e.touches[0];
        const open = sb.classList.contains('open');
        /* Gestures that begin inside an open mind map belong to the map. */
        if (e.target && e.target.closest && e.target.closest('.mind-map-wrap.on'))
            return;
        if (!open && inHScroll(e.target))
            return;
        active = true;
        horizontal = false;
        sx = t.clientX;
        sy = t.clientY;
        startOpen = open;
        dir = 'right';
        dirX = t.clientX;
        lastX = t.clientX;
        lastT = performance.now();
        vel = 0;
        prog = open ? 1 : 0;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
        if (!active || e.touches.length !== 1)
            return;
        const t = e.touches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (!horizontal) {
            if (Math.abs(dx) < 12 && Math.abs(dy) < 12)
                return;
            if (Math.abs(dy) > Math.abs(dx)) {
                active = false;
                return;
            } /* vertical scroll wins */
            horizontal = true;
            w = sb.offsetWidth || 264;
            document.body.classList.add('sb-dragging');
        }
        if (e.cancelable)
            e.preventDefault();
        const now = performance.now();
        const dt = Math.max(1, now - lastT);
        vel = vel * 0.75 + ((t.clientX - lastX) / dt) * 0.25;
        lastX = t.clientX;
        lastT = now;
        /* Only flip the arrow on real travel, so sensor jitter can't flicker it. */
        if (Math.abs(t.clientX - dirX) > 2) {
            dir = t.clientX > dirX ? 'right' : 'left';
            dirX = t.clientX;
        }
        prog = band(startOpen ? 1 + dx / w : dx / w);
        if (!frame)
            frame = requestAnimationFrame(paint);
    }, { passive: false });
    function end(cancelled) {
        const wasDrag = horizontal;
        active = false;
        horizontal = false;
        if (!wasDrag)
            return;
        if (frame)
            cancelAnimationFrame(frame);
        frame = 0;
        document.body.classList.remove('sb-dragging');
        if (desktopSidebarQuery.matches) {
            settle(false);
            return;
        }
        const moving = performance.now() - lastT < 90;
        const open = moving && Math.abs(vel) > 0.45 ? vel > 0 : prog > 0.5;
        settle(cancelled ? startOpen : open);
    }
    document.addEventListener('touchend', () => end(false), { passive: true });
    document.addEventListener('touchcancel', () => end(true), { passive: true });
    desktopSidebarQuery.addEventListener?.('change', () => end(true));
})();
/* ════════════════════════════════════════
   MIND MAP FOCUS MODE
   The container only takes the page over while a finger is actually on it. A
   gesture that STARTS inside the map keeps everything landing outside from doing
   anything for as long as it is held — so panning can never drag out the drawer,
   scroll the chat or click something behind it. Let go, without touching the map,
   and the rest of the page lives again: taps, swipes and scrolls outside all work
   normally even with the map still open.
   ════════════════════════════════════════ */
(function mindMapFocus() {
    const DOWN = ['pointerdown', 'mousedown', 'touchstart'];
    const UP = ['pointerup', 'pointercancel', 'mouseup', 'touchend', 'touchcancel'];
    const TRAIL = ['click', 'dblclick', 'contextmenu'];
    const COOL = 150; /* the click a mouse fires right as the button comes up */
    const STUCK = 25000; /* a held gesture must never be able to lock the page */
    const inMap = t => !!(t && t.nodeType === 1 && t.closest('.mind-map-wrap.on'));
    /* Check if a touch/pointer event's current position is over an open mind map */
    const pointInMap = e => {
        if (!e)
            return false;
        const x = e.clientX ?? (e.touches?.[0]?.clientX) ?? (e.changedTouches?.[0]?.clientX);
        const y = e.clientY ?? (e.touches?.[0]?.clientY) ?? (e.changedTouches?.[0]?.clientY);
        if (x === undefined || y === undefined)
            return false;
        const el = document.elementFromPoint(x, y);
        return !!(el && el.closest && el.closest('.mind-map-wrap.on'));
    };
    let on = false;
    let live = false; /* a gesture that began on an open map is still down */
    let cool = 0; /* ms until which that gesture's trailing click stays dead */
    let since = 0; /* when live went true, for the stuck watchdog */
    function sync() {
        const next = !!document.querySelector('.mind-map-wrap.on');
        if (next === on)
            return;
        on = next;
        document.body.classList.toggle('mm-open', on);
        /* Closing the map always hands the page straight back. */
        if (!on) {
            live = false;
            cool = 0;
        }
    }
    function closeAllMaps() {
        document.querySelectorAll('.mind-map-wrap.on').forEach(w => {
            w.classList.remove('on');
            const row = w.closest('.msg');
            const btn = row && row.querySelector('.mm-btn');
            if (btn)
                btn.classList.remove('active');
        });
        sync();
    }
    function stop(e) {
        e.stopPropagation();
        if (e.cancelable)
            e.preventDefault();
    }
    function guard(e) {
        const t = e.target;
        if (!t || t.nodeType !== 1)
            return;
        /* Ending a gesture is never blocked — it only hands the page back, with a
           short grace for the click a mouse fires after letting go. */
        if (UP.includes(e.type)) {
            if (live) {
                live = false;
                cool = performance.now() + COOL;
            }
            return;
        }
        /* For DOWN events: only lock if the gesture STARTS on the map */
        if (DOWN.includes(e.type)) {
            if (inMap(t)) {
                live = true;
                since = performance.now();
                cool = 0;
            }
            return;
        }
        /* For MOVE events (touchmove, mousemove, wheel): only block if the
           CURRENT pointer position is over the map. This allows the page to work
           normally when the finger/cursor leaves the map container. */
        if (e.type === 'touchmove' || e.type === 'mousemove' || e.type === 'wheel') {
            if (!pointInMap(e))
                return; // finger/cursor not on map -> let page handle it
            /* Finger/cursor IS on map -> ensure live is true so the map gets the gesture */
            if (!live) {
                live = true;
                since = performance.now();
            }
            return; // don't stop() - let the map's own handlers process the move
        }
        /* For trailing clicks (TRAIL): block only during the cool-down after a
           map gesture ends, and only if the click lands on the map. */
        const trail = TRAIL.includes(e.type) && performance.now() < cool;
        if (trail && inMap(t)) {
            stop(e);
            return;
        }
        /* Outside the container, with no active map gesture -> page works normally */
    }
    /* Register only the events we need to intercept */
    DOWN.concat(UP, TRAIL).forEach(type => {
        document.addEventListener(type, guard, { capture: true, passive: false });
    });
    /* Move/wheel need special handling - check current pointer position */
    ['touchmove', 'mousemove', 'wheel'].forEach(type => {
        document.addEventListener(type, guard, { capture: true, passive: false });
    });
    /* Nothing holds the page hostage across a tab switch or a lost focus. */
    window.addEventListener('blur', () => { live = false; cool = 0; });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            live = false;
            cool = 0;
        }
    });
    /* Escape always gets you out. */
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !on)
            return;
        /* A modal/Settings/onboarding owns Escape first — this capture handler
           otherwise stops the key before the modal's bubble listener sees it. */
        if (typeof isOverlayOpen === 'function' && isOverlayOpen())
            return;
        e.stopPropagation();
        if (e.cancelable)
            e.preventDefault();
        closeAllMaps();
    }, { capture: true, passive: false });
    /* Track open/close however it happens: the toggle, a removed message, a re-render. */
    const root = document.getElementById('chat') || document.body;
    const involvesMap = n => n.nodeType === 1 &&
        (n.classList.contains('mind-map-wrap') || !!n.querySelector('.mind-map-wrap'));
    new MutationObserver(list => {
        for (const m of list) {
            if (m.type === 'attributes' &&
                m.target.classList && m.target.classList.contains('mind-map-wrap')) {
                sync();
                return;
            }
            if (m.type === 'childList') {
                for (const n of m.addedNodes)
                    if (involvesMap(n)) {
                        sync();
                        return;
                    }
                for (const n of m.removedNodes)
                    if (involvesMap(n)) {
                        sync();
                        return;
                    }
            }
        }
    }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
})();
/* Desktop rail: collapse the sidebar to an icon strip. Device-level pref. */
const SB_RAIL_KEY = 'musa-ui-sbRail';
function applySbRail(on) {
    document.body.classList.toggle('sb-rail', !!on);
    const btn = $('sbRailBtn');
    if (btn)
        btn.title = on ? 'Expand sidebar' : 'Collapse sidebar';
}
try {
    applySbRail(localStorage.getItem(SB_RAIL_KEY) === '1');
}
catch (e) { }
const sbRailBtn = $('sbRailBtn');
if (sbRailBtn)
    sbRailBtn.onclick = () => {
        const on = !document.body.classList.contains('sb-rail');
        applySbRail(on);
        try {
            localStorage.setItem(SB_RAIL_KEY, on ? '1' : '0');
        }
        catch (e) { }
    };
/* In the rail the tool buttons show icons only — give each a native tooltip. */
document.querySelectorAll('#toolsSection .pm-item').forEach(it => {
    if (!it.title)
        it.title = (it.textContent || '').trim();
});
/* Sidebar search — filters the list live; Enter opens the full message search. */
const originalSidebarSearch = $('sbSearchInput');
const sidebarSearchGroup = window.musaUiSearch?.(originalSidebarSearch);
if (sidebarSearchGroup) {
    sidebarSearchGroup.classList.add('sb-search-group');
    originalSidebarSearch.closest('.sb-search').replaceChildren(sidebarSearchGroup);
}
const sidebarSearch = $('sbSearchInput');
const clearSidebarSearch = sidebarSearch.closest('.sb-search').querySelector('.search-clear');
function updateSidebarSearch() {
    if (clearSidebarSearch)
        clearSidebarSearch.hidden = !sidebarSearch.value;
    refreshHistory();
}
sidebarSearch.addEventListener('input', updateSidebarSearch);
sidebarSearch.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
        event.preventDefault();
        openGlobalSearch(sidebarSearch.value.trim());
    }
    if (event.key === 'Escape' && sidebarSearch.value) {
        event.preventDefault();
        sidebarSearch.value = '';
        updateSidebarSearch();
    }
});
if (clearSidebarSearch)
    clearSidebarSearch.onclick = () => {
        sidebarSearch.value = '';
        updateSidebarSearch();
        sidebarSearch.focus();
    };
