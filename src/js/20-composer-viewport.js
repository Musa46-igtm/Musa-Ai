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
    const vv = window.visualViewport;
    const root = document.documentElement;
    const isTouch = () => matchMedia('(pointer: coarse)').matches;
    /* The chat composer overlays #chat, so keep the scroll-to-bottom control
       above its live height rather than letting the two controls overlap. */
    const inputZone = document.querySelector('#main > .input-zone');
    const syncScrollButtonOffset = () => {
        if (!inputZone)
            return;
        const feed = document.getElementById('chat');
        const pinned = !!feed && feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
        const height = Math.ceil(inputZone.getBoundingClientRect().height);
        root.style.setProperty('--scroll-button-bottom', `${height + 12}px`);
        root.style.setProperty('--composer-h', `${height}px`); // the feed pads/fades by this much
        if (pinned && feed)
            feed.scrollTop = feed.scrollHeight; // a taller composer must not hide the latest message
    };
    syncScrollButtonOffset();
    window.addEventListener('resize', syncScrollButtonOffset);
    if (inputZone && typeof ResizeObserver === 'function')
        new ResizeObserver(syncScrollButtonOffset).observe(inputZone);
    /* ── 1 + 2. Keyboard ─────────────────────────────── */
    let baseW = window.innerWidth;
    let baseH = window.innerHeight;
    let widthChangedAt = 0;
    let keyboardOpen = false;
    let frame = 0;
    let dismissTimer = 0;
    const keyboardHeight = () => {
        if (window.innerWidth !== baseW) { // rotation / window resize: re-baseline
            baseW = window.innerWidth;
            baseH = window.innerHeight;
            widthChangedAt = Date.now();
        }
        baseH = Math.max(baseH, window.innerHeight);
        const visible = vv ? vv.height : window.innerHeight;
        return Math.round(baseH - visible);
    };
    const isTextField = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|file|color)$/i.test(el.type)) || el.isContentEditable);
    const syncKeyboard = () => {
        frame = 0;
        const open = isTouch() && keyboardHeight() > 120;
        if (open && vv) {
            root.style.setProperty('--app-h', Math.round(vv.height) + 'px');
            if (vv.offsetTop || window.scrollY)
                window.scrollTo(0, 0); // iOS scrolls the page up
        }
        else {
            root.style.removeProperty('--app-h');
        }
        root.classList.toggle('kb-open', open);
        if (open === keyboardOpen)
            return;
        keyboardOpen = open;
        clearTimeout(dismissTimer);
        try {
            if (typeof scrollBot === 'function')
                scrollBot(false);
        }
        catch { }
        if (!open) {
            /* Keyboard closed but the caret is still in a field: that is the hide-keyboard key. */
            dismissTimer = setTimeout(() => {
                if (keyboardOpen || Date.now() - widthChangedAt < 800)
                    return;
                const active = document.activeElement;
                if (isTextField(active))
                    active.blur();
            }, 120);
        }
    };
    const queueKeyboard = () => { if (!frame)
        frame = requestAnimationFrame(syncKeyboard); };
    if (vv) {
        vv.addEventListener('resize', queueKeyboard);
        vv.addEventListener('scroll', queueKeyboard);
    }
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
    const snapshot = () => { before = new Map(blocks().map(el => [el, layoutTop(el)])); };
    /* CSS transitions that move layout (composer morph, hero collapse) are already smooth
       frame by frame; layering a glide on top would only add lag. */
    const layoutTransitionRunning = () => document.getAnimations().some(a => /margin|padding|height|width/.test(a.transitionProperty || ''));
    const glide = () => {
        const now = blocks();
        if (before.size && !reduceMotion() && !layoutTransitionRunning()) {
            for (const el of now) {
                const was = before.get(el);
                if (was === undefined) {
                    /* A block that just (re)appeared fades in rather than popping. */
                    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
                    continue;
                }
                const delta = was - layoutTop(el);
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
                el.animate([{ transform: `translateY(${delta + inFlight}px)` }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'welcome-glide' });
            }
        }
        snapshot();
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
    /* Changes that move blocks without resizing anything (padding, hidden hero): reading
       layout inside the event forces it to be current, so we animate before the next paint. */
    for (const type of ['focusin', 'focusout', 'input'])
        document.addEventListener(type, glide, true);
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
