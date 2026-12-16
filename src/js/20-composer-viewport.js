/* ════════════════════════════════════════
   ON-SCREEN KEYBOARD — keep the layout on the visible viewport
   ════════════════════════════════════════
   Android Chrome resizes the layout when the keyboard opens
   (interactive-widget=resizes-content), so nothing is needed there.
   iOS Safari keeps the layout viewport full height and instead scrolls the
   page up, which pushes the header away and leaves a dead gap above the
   keyboard. When the visual viewport is meaningfully shorter than the window
   we mark <html class="kb-open">, size the app to the visual viewport via
   --app-h, and pin the page so the composer sits directly on the keyboard. */
(() => {
    const vv = window.visualViewport;
    if (!vv)
        return;
    const root = document.documentElement;
    let frame = 0;
    let wasOpen = false;
    const sync = () => {
        frame = 0;
        const covered = Math.round(window.innerHeight - vv.height);
        const open = covered > 120 && matchMedia('(pointer: coarse)').matches;
        if (open) {
            root.style.setProperty('--app-h', Math.round(vv.height) + 'px');
            if (vv.offsetTop || window.scrollY)
                window.scrollTo(0, 0);
        }
        else {
            root.style.removeProperty('--app-h');
        }
        root.classList.toggle('kb-open', open);
        if (open !== wasOpen) {
            wasOpen = open;
            /* Keep the newest message visible when the feed gets shorter or taller. */
            try {
                if (typeof scrollBot === 'function')
                    scrollBot(false);
            }
            catch { }
        }
    };
    const queue = () => { if (!frame)
        frame = requestAnimationFrame(sync); };
    vv.addEventListener('resize', queue);
    vv.addEventListener('scroll', queue);
    window.addEventListener('orientationchange', () => setTimeout(queue, 250));
    sync();
})();
