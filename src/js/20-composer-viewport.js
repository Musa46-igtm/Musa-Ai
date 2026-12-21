/* ════════════════════════════════════════
   ON-SCREEN KEYBOARD + HOME SCREEN MOTION
   ════════════════════════════════════════
   1. Keyboard geometry. Android Chrome resizes the layout when the keyboard
      opens (interactive-widget=resizes-content); iOS Safari keeps the layout
      viewport full height and only shrinks the visual viewport. Comparing the
      tallest height we have seen with the visible height covers both. While the
      keyboard is up we mark <html class="kb-open"> and size the app to the
      visible area via --app-h, so the composer sits right on the keyboard.
   2. Keyboard dismissed → blur. Pressing the "hide keyboard" arrow on Gboard
      and other keyboards closes the keyboard but leaves the field focused, so
      the composer stays expanded and the greeting stays out of the way. When
      the keyboard goes away we blur the field so everything settles back.
   3. Home screen motion. The greeting and suggestions are vertically centred,
      so any layout change (keyboard, composer growing) used to make them jump.
      Each block is now measured before and after the change and glides
      between the two positions (FLIP). */
(() => {
    const desktop = matchMedia('(min-width: 768px)');
    const starters = $('welcomeSuggestions');
    const mobileStarterParent = starters?.parentElement;
    const desktopStarterParent = $('desktopWelcomeStarters');
    const placeStarters = () => {
        const parent = desktop.matches ? desktopStarterParent : mobileStarterParent;
        if (starters && parent && starters.parentElement !== parent)
            parent.append(starters);
    };
    placeStarters();
    desktop.addEventListener('change', placeStarters);
    const vv = window.visualViewport;
    const root = document.documentElement;
    const isTouch = () => matchMedia('(pointer: coarse)').matches;
    /* The chat composer overlays #chat, so keep the scroll-to-bottom control
       above its live height rather than letting the two controls overlap. */
    const inputZone = document.querySelector('#main > .input-zone');
    const composer = document.getElementById('inp');
    let composerHeight = -1;
    const syncScrollButtonOffset = () => {
        if (!inputZone)
            return;
        const height = Math.ceil(inputZone.getBoundingClientRect().height);
        if (height === composerHeight)
            return;
        composerHeight = height;
        const feed = document.getElementById('chat');
        const pinned = !!feed && feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 4;
        root.style.setProperty('--scroll-button-bottom', `${height + 12}px`);
        root.style.setProperty('--composer-h', `${height}px`); // the feed pads/fades by this much
        if (pinned)
            scrollBot(false);
    };
    syncScrollButtonOffset();
    if (inputZone && typeof ResizeObserver === 'function')
        new ResizeObserver(syncScrollButtonOffset).observe(inputZone);
    else
        window.addEventListener('resize', syncScrollButtonOffset);
    /* ── 1 + 2. Keyboard ─────────────────────────────── */
    let baseW = window.innerWidth;
    let baseH = window.innerHeight;
    let widthChangedAt = 0;
    let keyboardOpen = false;
    let frame = 0;
    let dismissFrame = 0;
    const feed = $('chat');
    let followKeyboard = false;
    let phoneRestHeight = 0;
    const atBottom = () => feed && feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 4;
    composer?.addEventListener('focus', () => {
        if (!desktop.matches && !keyboardOpen)
            phoneRestHeight = window.innerHeight;
        cancelAnimationFrame(dismissFrame);
        followKeyboard = isTouch() && !!atBottom();
        queueKeyboard();
    });
    feed?.addEventListener('touchstart', () => { followKeyboard = false; }, { passive: true });
    const keyboardHeight = () => {
        if (window.innerWidth !== baseW) { // rotation / window resize: re-baseline
            baseW = window.innerWidth;
            baseH = window.innerHeight;
            phoneRestHeight = 0;
            widthChangedAt = Date.now();
        }
        baseH = Math.max(baseH, window.innerHeight);
        const visible = vv ? vv.height : window.innerHeight;
        return Math.round(baseH - visible);
    };
    const syncKeyboard = () => {
        frame = 0;
        const delta = isTouch() ? keyboardHeight() : 0;
        // A software keyboard can flip CSS orientation without rotating the phone.
        const fullscreenPhone = !!document.fullscreenElement && isTouch() &&
            (baseW < 768 || baseH <= 500);
        root.classList.toggle('fullscreen-phone', fullscreenPhone);
        root.classList.toggle('camera-at-edge', fullscreenPhone && baseW > baseH);
        // Anchor the tablet navigation to the unoccluded height through IME resizes.
        if (desktopSidebarQuery.matches && isTouch()) {
            const height = baseH + 'px';
            if (root.style.getPropertyValue('--tablet-nav-height') !== height)
                root.style.setProperty('--tablet-nav-height', height);
        }
        // Track the entire viewport transition. The threshold only controls UI state.
        const open = delta > (keyboardOpen ? 60 : 120);
        if (vv && vv.scale === 1 && (open || (delta > 0 && (keyboardOpen || document.activeElement === composer)))) {
            const height = Math.round(vv.height) + 'px';
            if (root.style.getPropertyValue('--app-h') !== height)
                root.style.setProperty('--app-h', height);
            if (vv.offsetTop || window.scrollY)
                window.scrollTo(0, 0); // iOS scrolls the page up
        }
        else {
            root.style.removeProperty('--app-h');
        }
        // Keep the resting phone height while the layout viewport resizes.
        // CSS subtracts only the height the keyboard actually covers.
        if (inputZone && !desktop.matches && isTouch()) {
            if (open && !phoneRestHeight)
                phoneRestHeight = baseH;
            if (!open && document.activeElement !== composer && window.innerHeight >= phoneRestHeight)
                phoneRestHeight = 0;
            const value = phoneRestHeight ? phoneRestHeight + 'px' : '';
            if (inputZone.style.getPropertyValue('--phone-rest-height') !== value)
                inputZone.style.setProperty('--phone-rest-height', value);
        }
        root.classList.toggle('kb-open', open);
        if (followKeyboard && (open || keyboardOpen) && !document.body.classList.contains('on-welcome'))
            scrollBot(false);
        if (!open && keyboardOpen)
            followKeyboard = false;
        if (open === keyboardOpen)
            return;
        keyboardOpen = open;
        cancelAnimationFrame(dismissFrame);
        if (!open)
            closeModelTierMenu();
        if (!open && composer && document.activeElement === composer) {
            /* The hide-keyboard key can leave the caret in the composer. */
            dismissFrame = requestAnimationFrame(() => {
                if (keyboardOpen || keyboardHeight() > 120 || Date.now() - widthChangedAt < 800)
                    return;
                if (document.activeElement === composer)
                    composer.blur();
            });
        }
    };
    const queueKeyboard = () => { if (!frame)
        frame = requestAnimationFrame(syncKeyboard); };
    composer?.addEventListener('blur', queueKeyboard);
    if (vv) {
        vv.addEventListener('resize', queueKeyboard);
        vv.addEventListener('scroll', queueKeyboard);
    }
    document.addEventListener('focusin', () => { if (keyboardOpen)
        queueKeyboard(); });
    // Browser chrome changes the resting height without a keyboard gesture.
    document.addEventListener('fullscreenchange', () => {
        if (!keyboardOpen) {
            baseH = window.innerHeight;
            phoneRestHeight = 0;
        }
        queueKeyboard();
    });
    window.addEventListener('resize', queueKeyboard);
    window.addEventListener('orientationchange', () => setTimeout(queueKeyboard, 250));
    syncKeyboard();
    /* ── 3. Home screen glide ────────────────────────── */
    const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('reduce-motion');
    /* offsetTop ignores transforms, so in-flight animations never skew the measurement. */
    const layoutTop = (el) => {
        let top = 0;
        let node = el;
        while (node) {
            top += node.offsetTop;
            node = node.offsetParent;
        }
        return top;
    };
    const blocks = () => {
        const welcome = document.getElementById('welcome');
        if (!welcome || !document.body.classList.contains('on-welcome'))
            return [];
        return Array.from(welcome.querySelectorAll('.welcome-center > :not(.welcome-work), .welcome-work > *'))
            .filter(el => el.offsetParent !== null);
    };
    let before = new Map();
    const measureBlocks = () => new Map(blocks().map(el => [el, layoutTop(el)]));
    const snapshot = () => { before = measureBlocks(); };
    /* CSS transitions that move layout (composer morph, hero collapse) are already smooth
       frame by frame; layering a glide on top would only add lag. */
    const layoutTransitionRunning = () => [welcome, hero, inputZone, $('inputBox')].some(node => node?.getAnimations().some(anim => 'transitionProperty' in anim &&
        /margin|padding|height|width/.test(String(anim.transitionProperty))));
    const glide = () => {
        if (desktop.matches || !document.body.classList.contains('on-welcome'))
            return;
        // Read positions once, before starting any animations.
        const now = measureBlocks();
        if (before.size && !reduceMotion() && !layoutTransitionRunning()) {
            for (const [el, top] of now) {
                const was = before.get(el);
                if (was === undefined) {
                    /* A block that just (re)appeared fades in rather than popping. */
                    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
                    continue;
                }
                const delta = was - top;
                if (Math.abs(delta) < 2 || Math.abs(delta) > 420)
                    continue;
                let inFlight = 0; // continue smoothly from mid-animation
                for (const anim of el.getAnimations()) {
                    if (anim.id !== 'welcome-glide')
                        continue;
                    try {
                        inFlight = new DOMMatrix(getComputedStyle(el).transform).m42;
                    }
                    catch { }
                    anim.cancel();
                }
                el.animate([{ transform: `translateY(${delta + inFlight}px)` }, { transform: 'translateY(0)' }], { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'welcome-glide' });
            }
        }
        before = now;
    };
    const welcome = document.getElementById('welcome');
    /* The greeting collapses by animating max-height, which only looks even when the
       starting value is its real height. Keep --hero-h in step with the content. */
    const hero = welcome ? welcome.querySelector('.welcome-hero') : null;
    const measureHero = () => { if (hero && hero.scrollHeight)
        hero.style.setProperty('--hero-h', hero.scrollHeight + 'px'); };
    if (hero) {
        measureHero();
        window.addEventListener('resize', measureHero);
        if (typeof ResizeObserver === 'function') {
            const copy = hero.firstElementChild;
            if (copy)
                new ResizeObserver(measureHero).observe(copy);
        }
    }
    if (welcome && typeof ResizeObserver === 'function') {
        /* Size changes (keyboard, composer growing) are caught here, after layout and before paint. */
        const observer = new ResizeObserver(glide);
        observer.observe(welcome);
        const center = welcome.querySelector('.welcome-center');
        if (center)
            observer.observe(center);
    }
    // Coalesce focus changes. ResizeObserver already handles growing drafts.
    let glideFrame = 0;
    const scheduleGlide = () => {
        if (glideFrame || !document.body.classList.contains('on-welcome'))
            return;
        glideFrame = requestAnimationFrame(() => { glideFrame = 0; glide(); });
    };
    for (const type of ['focusin', 'focusout'])
        inputZone?.addEventListener(type, scheduleGlide);
    /* Entering/leaving the home screen is not a glide — just re-baseline. */
    let wasWelcome = document.body.classList.contains('on-welcome');
    new MutationObserver(() => {
        const isWelcome = document.body.classList.contains('on-welcome');
        if (isWelcome !== wasWelcome) {
            wasWelcome = isWelcome;
            snapshot();
        }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    snapshot();
})();
