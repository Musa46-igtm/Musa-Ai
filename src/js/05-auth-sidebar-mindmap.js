"use strict";
/* ════════════════════════════════════════
   AUTH
   ════════════════════════════════════════ */
const AUTH_USED_KEY = 'musa_auth_used';
function hasUsedMusaBefore() {
    try {
        return localStorage.getItem(AUTH_USED_KEY) === '1';
    }
    catch {
        return false;
    }
}
function syncResumeLogin() {
    const button = $('resumeLoginBtn');
    if (button)
        button.disabled = !hasUsedMusaBefore();
}
async function boot() {
    // Keep the first-paint theme until we know which account to read.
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
            await authOK(liveId, typeof u.email === 'string' ? u.email : '');
            return;
        }
    }
    catch (e) {
        devLog('Auth check: ' + e.message, 'err');
    }
    /* No active Puter session — clear the session cache, but preserve only the
       non-sensitive fact that this device has used Musa before. */
    localStorage.removeItem('musa_user_id');
    applyThemeAttribute(effectiveTheme(storedThemeChoice()));
    syncResumeLogin();
    $('authScreen')?.classList.remove('auth-checking');
}
async function authOK(id, email = '') {
    user = id;
    profileEmail = email;
    adoptPendingAuthTheme();
    profileEditorDirty = false;
    pendingProfileAvatar = null;
    try {
        localStorage.setItem(AUTH_USED_KEY, '1');
    }
    catch { }
    localStorage.setItem('musa_user_id', id);
    undoPendingSend();
    clearComposerAttachments();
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
    temporaryPersonalized = false;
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
    const initial = id.charAt(0).toUpperCase();
    $('threadProfile').textContent = initial;
    const avatarEl = $('sbAvatar');
    if (avatarEl)
        avatarEl.textContent = initial;
    const unameEl = $('sbUname');
    if (unameEl)
        unameEl.textContent = id.split('@')[0];
    applyProfileIdentity();
    devLog('Signed in as ' + id, 'ok');
    /* Fresh per-account push bookkeeping (accounts can be switched). */
    _chatPushSigs = new Map();
    _cloudSeedTried = false;
    syncMorePageCards();
    // Fill Home from this account's local mode before the sign-in screen lifts.
    restoreMode();
    renderWelcomeSuggestions();
    const authScreen = $('authScreen');
    authScreen.classList.add('gone');
    authScreen.classList.remove('auth-checking');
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
    await syncProfileFromCloud(true);
    /* Begin live cross-device sync: pull chats/modes/deletes every 15s
       so another device's changes appear here without a reload. */
    startLiveSync();
    renderHistory();
    restoreMode();
    initDevToggle();
    updateModeUI(currentMode);
    syncConnectivityModel();
    /* Restore the temporary-chat preference (the conversation itself never persists). */
    try {
        tempChat = localStorage.getItem('musa_temp_' + (user || 'anon')) === '1';
    }
    catch { }
    $('tempChatBtn')?.setAttribute('aria-pressed', String(tempChat));
    showWelcome();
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
async function startPuterSignIn(button) {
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
    button.disabled = true;
    button.classList.add('loading');
    try {
        await puter.auth.signIn();
        const u = await puter.auth.getUser();
        await authOK(u.username || u.email || 'User', typeof u.email === 'string' ? u.email : '');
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
        button.classList.remove('loading');
        button.disabled = false;
        syncResumeLogin();
    }
}
$('googleBtn').onclick = () => startPuterSignIn($('googleBtn'));
$('resumeLoginBtn').onclick = () => startPuterSignIn($('resumeLoginBtn'));
syncResumeLogin();
$('authPrivacyBtn').addEventListener('click', () => {
    openModal('Privacy', `
    <div class="privacy-sheet">
      <p><strong>Your conversations belong to you.</strong> Chats, memories, preferences, and profile details you add (including your birthday and photo) are stored in your own Puter account and mirrored between your signed-in devices. Photos are resized in your browser before syncing. Nothing is sent to a server we operate — there isn't one.</p>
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
const workspaceMenus = document.querySelectorAll('.workspace-menu');
function syncWorkspaceMenus(expanded) {
    for (const menu of workspaceMenus)
        menu.setAttribute('aria-expanded', String(expanded));
}
const sidebarOverlay = $('sbOverlay');
const sidebarWorkspace = $('main');
/* Drag paints once per frame. After release the browser owns the transform
   and workspace effects. */
let sidebarMotionProgress = 0;
let sidebarMotionTarget = 0;
let sidebarSlide = null;
let sidebarFade = null;
let sidebarBlur = null;
const sidebarMotionReduced = () => document.body.classList.contains('reduce-motion') ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const sidebarTransform = (progress) => `translate3d(${(progress - 1) * 100}%, 0, 0)`;
const sidebarBackdropRamp = 0.45;
const sidebarBackdropOpacity = (progress) => Math.min(1, progress / sidebarBackdropRamp);
const sidebarWorkspaceFilter = (progress) => `blur(calc(var(--mobile-drawer-blur) * ${sidebarBackdropOpacity(progress)}))`;
function paintSidebarMotion(progress) {
    sidebarMotionProgress = Math.max(0, Math.min(1, progress));
    sidebar.style.transform = sidebarTransform(sidebarMotionProgress);
    sidebarOverlay.style.opacity = String(sidebarBackdropOpacity(sidebarMotionProgress));
    sidebarWorkspace.style.filter = sidebarWorkspaceFilter(sidebarMotionProgress);
}
function stopSidebarMotion() {
    if (!sidebarSlide)
        return;
    const progress = sidebarSlide.effect?.getComputedTiming().progress ?? 0;
    paintSidebarMotion(sidebarMotionProgress + (sidebarMotionTarget - sidebarMotionProgress) * progress);
    sidebarSlide.cancel();
    sidebarFade?.cancel();
    sidebarBlur?.cancel();
    sidebarSlide = sidebarFade = sidebarBlur = null;
}
function finishSidebarMotion() {
    const opening = sidebarMotionTarget > 0.5;
    if (!desktopSidebarQuery.matches)
        syncWorkspaceMenus(opening);
    sidebarWorkspace.inert = opening;
    $('phoneNav').inert = opening;
    if (opening) {
        sidebar.classList.add('open');
        sidebarOverlay.classList.add('on');
        sidebar.inert = false;
        setMenuIcon('close', undefined);
    }
    else {
        const wasOpen = sidebar.classList.contains('open');
        sidebar.classList.remove('open');
        sidebarOverlay.classList.remove('on');
        sidebar.inert = !desktopSidebarQuery.matches || document.body.classList.contains('desktop-sidebar-collapsed');
        setMenuIcon('menu', undefined);
        if (wasOpen && sidebar.contains(document.activeElement) && !desktopSidebarQuery.matches) {
            const trigger = sidebarWorkspace.querySelector('.screen:not(.gone) .workspace-menu');
            (trigger || sidebarTrigger).focus({ preventScroll: true });
        }
    }
    sidebar.style.removeProperty('transform');
    sidebarOverlay.style.removeProperty('opacity');
    sidebarWorkspace.style.removeProperty('filter');
}
function animateSidebarTo(target) {
    stopSidebarMotion();
    sidebarMotionTarget = target;
    const distance = Math.abs(target - sidebarMotionProgress);
    if (sidebarMotionReduced() || !sidebar.animate || distance < 0.005) {
        sidebarMotionProgress = target;
        finishSidebarMotion();
        return;
    }
    const timing = {
        duration: Math.round(100 + distance * 130),
        easing: 'cubic-bezier(.2,.75,.25,1)',
        fill: 'both',
    };
    const slide = sidebarSlide = sidebar.animate([
        { transform: sidebarTransform(sidebarMotionProgress) }, { transform: sidebarTransform(target) },
    ], timing);
    // Blur the actual workspace so a crisp copy of its text never shows through.
    const backdropFrames = [{ opacity: sidebarBackdropOpacity(sidebarMotionProgress) }];
    const blurFrames = [{ filter: sidebarWorkspaceFilter(sidebarMotionProgress) }];
    const rampOffset = (sidebarBackdropRamp - sidebarMotionProgress) / (target - sidebarMotionProgress);
    if (rampOffset > 0 && rampOffset < 1) {
        backdropFrames.push({ opacity: 1, offset: rampOffset });
        blurFrames.push({ filter: sidebarWorkspaceFilter(1), offset: rampOffset });
    }
    backdropFrames.push({ opacity: sidebarBackdropOpacity(target) });
    blurFrames.push({ filter: sidebarWorkspaceFilter(target) });
    sidebarFade = sidebarOverlay.animate(backdropFrames, timing);
    sidebarBlur = sidebarWorkspace.animate(blurFrames, timing);
    slide.onfinish = () => {
        if (sidebarSlide !== slide)
            return;
        sidebarMotionProgress = target;
        finishSidebarMotion();
        slide.cancel();
        sidebarFade?.cancel();
        sidebarBlur?.cancel();
        sidebarSlide = sidebarFade = sidebarBlur = null;
    };
}
function openSb() {
    if (desktopSidebarQuery.matches || sidebarMotionTarget === 1)
        return;
    sidebar.classList.add('open');
    sidebarOverlay.classList.add('on');
    sidebar.inert = false;
    setMenuIcon('arrow', 'right');
    if (tempChat) {
        const row = $('histList').querySelector('.sb-item.temp');
        row?.replaceWith(tempHistoryRow(tempSessionTitle()));
    }
    const firstAction = $('sbBottomNew')?.getClientRects().length ? $('sbBottomNew') : $('navHome');
    firstAction.focus({ preventScroll: true });
    animateSidebarTo(1);
}
function closeSb() {
    if (desktopSidebarQuery.matches) {
        stopSidebarMotion();
        sidebarMotionTarget = sidebarMotionProgress = 0;
        finishSidebarMotion();
        return;
    }
    if (sidebarMotionTarget === 0 && sidebarMotionProgress === 0)
        return;
    sidebarWorkspace.inert = false;
    setMenuIcon('arrow', 'left');
    animateSidebarTo(0);
}
sidebarTrigger.onclick = () => sidebarMotionTarget === 1 ? closeSb() : openSb();
sidebarOverlay.onclick = closeSb;
// The full-width drawer covers the backdrop. Its empty space can dismiss it.
sidebar.addEventListener('click', event => {
    if (!desktopSidebarQuery.matches && event.target instanceof Element &&
        event.target.matches('#sidebar, #sidebarScroll, #histList, .sb-primary'))
        closeSb();
});
sidebar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || sidebarMotionTarget !== 1)
        return;
    event.preventDefault();
    if ($('toolsSection')?.classList.contains('on')) {
        closeToolsMenu();
        $('sbToolsBtn')?.focus();
        return;
    }
    closeSb();
});
const desktopSidebarButtons = document.querySelectorAll('.desktop-sidebar-toggle');
let desktopSidebarCollapsed = false;
try {
    desktopSidebarCollapsed = localStorage.getItem('musa_desktop_sidebar') === 'collapsed';
}
catch { }
// A software keyboard temporarily frees space without changing the saved layout.
function setTabletTyping(active) {
    if (active === document.body.classList.contains('tablet-typing'))
        return;
    document.body.classList.toggle('tablet-typing', active);
    syncDesktopSidebar();
}
function syncDesktopSidebar() {
    const typing = document.body.classList.contains('tablet-typing');
    const collapsed = desktopSidebarQuery.matches && (typing || desktopSidebarCollapsed);
    syncWorkspaceMenus(!desktopSidebarQuery.matches && sidebar.classList.contains('open'));
    $('workspaceRail').inert = !collapsed || typing;
    document.body.classList.toggle('desktop-sidebar-collapsed', collapsed);
    sidebar.inert = desktopSidebarQuery.matches ? collapsed : !sidebar.classList.contains('open');
    for (const button of desktopSidebarButtons) {
        button.setAttribute('aria-expanded', String(!collapsed));
        button.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
        button.querySelector('.sr-only').textContent = button.title;
    }
}
function toggleDesktopSidebar(button) {
    if (document.body.classList.contains('tablet-typing'))
        return;
    desktopSidebarCollapsed = !desktopSidebarCollapsed;
    try {
        localStorage.setItem('musa_desktop_sidebar', desktopSidebarCollapsed ? 'collapsed' : 'expanded');
    }
    catch { }
    syncDesktopSidebar();
    if (!button.getClientRects().length || button.closest('[inert]')) {
        Array.from(desktopSidebarButtons).find(candidate => !candidate.closest('[inert]') && candidate.getClientRects().length)?.focus();
    }
}
for (const button of desktopSidebarButtons) {
    button.onclick = () => toggleDesktopSidebar(button);
}
for (const button of workspaceMenus) {
    button.onclick = () => sidebarTrigger.click();
}
desktopSidebarQuery.addEventListener?.('change', () => {
    closeSb();
    syncDesktopSidebar();
});
syncDesktopSidebar();
$('workspaceRail').addEventListener('click', event => {
    const button = event.target.closest('button[data-target]');
    if (button)
        $(button.dataset.target)?.click();
});
/* Sidebar shortcuts share the existing search, settings, and new chat actions. */
$('sbBottomNew')?.addEventListener('click', () => { closeSb(); startNewChat(); });
$('sbBottomSearch')?.addEventListener('click', () => $('sbSearchAll')?.click());
$('sbBottomSettings')?.addEventListener('click', () => openProfile());
$('desktopHistorySearch')?.addEventListener('click', () => $('sbSearchAll')?.click());
// Keep the keyboard up until the tap lands, even on browsers that blur on pointerdown.
$('tabletNewChat')?.addEventListener('pointerdown', event => event.preventDefault());
$('tabletNewChat')?.addEventListener('click', () => {
    startNewChat();
    $('inp')?.focus({ preventScroll: true });
});
$('desktopProfileSettings')?.addEventListener('click', () => openProfile());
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
    let active = false, horizontal = false, sx = 0, sy = 0;
    let startOpen = false, w = 264, prog = 0, dragStartProgress = 0;
    let dir = 'right', dirX = 0, lastX = 0, lastT = 0, vel = 0;
    let frame = 0;
    function paint() {
        frame = 0;
        paintSidebarMotion(prog);
        /* Fully extended reads as "close"; otherwise the arrow tracks direction. */
        // @ts-ignore legacy classic-script port
        if (prog >= 0.995)
            setMenuIcon('close');
        else
            setMenuIcon('arrow', dir);
    }
    document.addEventListener('touchstart', e => {
        if (desktopSidebarQuery.matches || e.touches.length !== 1)
            return;
        const t = e.touches[0];
        const open = sidebarMotionTarget === 1;
        if (inHScroll(e.target))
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
    }, { passive: true });
    document.addEventListener('touchmove', e => {
        if (!active || e.touches.length !== 1)
            return;
        const t = e.touches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (!horizontal) {
            if (Math.abs(dx) < 12 && Math.abs(dy) < 12)
                return;
            if (Math.abs(dy) >= Math.abs(dx) || (!sidebarSlide && (startOpen ? dx > 0 : dx < 0))) {
                active = false;
                return;
            }
            stopSidebarMotion();
            dragStartProgress = sidebarMotionProgress;
            horizontal = true;
            w = sb.offsetWidth || 264;
            document.body.classList.add('sb-dragging');
            sb.classList.add('open');
            ov.classList.add('on');
            sb.inert = false;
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
        /* dx is measured from touchstart, so every frame maps directly to the
           finger instead of adding the same travel repeatedly after each paint. */
        prog = Math.max(0, Math.min(1, dragStartProgress + dx / w));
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
            closeSb();
            return;
        }
        const moving = performance.now() - lastT < 90;
        /* A normal swipe should commit decisively: velocity wins while the finger
           is moving, otherwise a conventional 38% position snap is sufficient. */
        const open = moving && Math.abs(vel) > 0.25 ? vel > 0 : prog > 0.38;
        paintSidebarMotion(prog);
        const target = cancelled ? startOpen : open;
        animateSidebarTo(target ? 1 : 0);
        if (target && document.activeElement === $('inp'))
            $('inp').blur();
    }
    document.addEventListener('touchend', () => end(false), { passive: true });
    document.addEventListener('touchcancel', () => end(true), { passive: true });
    desktopSidebarQuery.addEventListener?.('change', () => end(true));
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
/* Recent chats stay unfiltered so the sidebar can show the maximum number of
   conversations. Full-text search remains available from the Recents header. */
$('sbSearchAll').onclick = () => openGlobalSearch();
