"use strict";
/* ════════════════════════════════════════
   MESSAGE ACTION MENU
   ════════════════════════════════════════
   Assistant replies have a compact, always-visible toolbar for Copy, feedback,
   Speak, Share and More. Other actions remain wired by renderMsg() but hidden
   with display:none; this module builds the contextual menu from those controls.

   This module builds ONE floating overlay on demand from those same buttons.
   Choosing an item forwards the click to the real button, so behaviour,
   storage and anything other code appends later (Sources, Retry) stay in sync.

   How it opens
   · touch    – press and hold a message for 450 ms (cancelled by movement,
                scrolling, a second finger, or a selection in progress)
   · mouse    – hover shows a compact icon bar; right-click shows the full menu
   · keyboard – focus a message (Tab), then Enter / Space / Menu key / Shift+F10

   The overlay is position:fixed on <body>, so opening it never moves a
   message, resizes a bubble or touches the scroll position. */
(() => {
    const chat = document.getElementById('chat');
    if (!chat)
        return;
    // Keep the action inside the conversation so it disappears with the page.
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'utility-pill quote-selection';
    quote.textContent = 'Quote selection';
    quote.hidden = true;
    chat.after(quote);
    let selected = null;
    function clearQuote() {
        selected = null;
        quote.hidden = true;
    }
    document.addEventListener('selectionchange', () => {
        const selection = window.getSelection();
        const node = selection?.anchorNode;
        const element = node instanceof Element ? node : node?.parentElement;
        const prose = element?.closest('.msg-prose');
        const row = prose?.closest('.msg');
        if (!selection || selection.isCollapsed || !row || !chat.contains(row) ||
            !prose.contains(selection.focusNode) || !row.querySelector('.act-quote'))
            return clearQuote();
        const text = selection.toString().trim();
        if (!text)
            return clearQuote();
        selected = { row, text };
        quote.hidden = false;
    });
    quote.onpointerdown = event => event.preventDefault();
    quote.onclick = () => {
        if (selected && chat.contains(selected.row))
            appendQuote(selected.text);
        clearQuote();
    };
    const LONG_PRESS_MS = 450;
    const MOVE_TOLERANCE = 10; // px of finger travel that cancels a long-press
    const EDGE = 8; // keep this far from screen edges and chrome
    const GAP = 8; // distance between message and menu
    const BAR_SHOW_DELAY = 140;
    const BAR_HIDE_DELAY = 220;
    /* Targets that keep their own behaviour: links, controls, code, tables, media… */
    const NATIVE = 'a, button, input, textarea, select, summary, details, pre, code, table, img, video, canvas, ' +
        '[contenteditable="true"], .musa-render, .code-hdr, .doc-card, .reaction-tray, .reaction-picker, .swipe-tray, .msg-menu';
    let menu = null;
    let current = null;
    let openedAt = 0;
    let focusReturn;
    let ignoreLongPressRelease = false;
    let showTimer = 0;
    let hideTimer = 0;
    /* Move focus without letting the browser scroll the page to reveal the element. */
    const focusQuiet = (el) => { el?.focus?.({ preventScroll: true }); };
    const isCoarse = () => matchMedia('(pointer: coarse)').matches;
    const rowOf = (target) => target instanceof Element ? target.closest('#chat > .msg') : null;
    const hasActions = (row) => !row.classList.contains('shared-root') && !!row.querySelector('.msg-actions button, .reaction-add-btn');
    const svg = (markup) => {
        const holder = document.createElement('span');
        holder.innerHTML = markup;
        return holder.firstElementChild;
    };
    const ICON_REACT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>';
    const ICON_SELECT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="13" y2="17"/></svg>';
    const ICON_MORE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
    /* ── Items: read straight from the message's real (hidden) controls ── */
    const labelOf = (button) => (button.querySelector('.copy-label')?.textContent || button.textContent || button.getAttribute('aria-label') || button.title || '')
        .replace(/\s+/g, ' ').trim();
    const collectItems = (row) => {
        const items = [];
        row.querySelectorAll('.msg-actions button').forEach(button => {
            if (button.hidden || button.disabled)
                return;
            /* These are already permanently available below assistant replies. */
            if (row.classList.contains('ai') && row.querySelector('.ai-response-toolbar') && button.matches('.act-copy, .act-speak'))
                return;
            const label = labelOf(button);
            if (!label)
                return;
            items.push({
                label,
                icon: button.querySelector('svg')?.cloneNode(true),
                pressed: button.classList.contains('active'),
                run: () => button.click(),
            });
        });
        const react = row.querySelector('.reaction-add-btn');
        if (react) {
            items.push({
                label: 'React',
                icon: svg(ICON_REACT),
                keepOpen: true,
                run: () => {
                    /* The existing picker builds itself next to the (hidden) + button. Re-home it
                       inside the menu; its own handlers keep saving and re-rendering reactions. */
                    let picker = row.querySelector('.reaction-picker');
                    if (!picker) {
                        react.click();
                        picker = row.querySelector('.reaction-picker');
                    }
                    if (!picker) {
                        react.click();
                        picker = row.querySelector('.reaction-picker');
                    }
                    if (!picker || !menu)
                        return;
                    picker.removeAttribute('style');
                    menu.dataset.variant = 'menu';
                    menu.classList.add('is-picker');
                    menu.replaceChildren(picker);
                    picker.addEventListener('click', () => setTimeout(() => close(), 0), true);
                    place(menu, row, 'menu');
                },
            });
        }
        /* Touch screens select text on long-press natively, which would fight the menu,
           so message text is not selectable there until you ask for it. */
        if (isCoarse() && row.querySelector('.msg-prose')) {
            items.push({ label: 'Select text', icon: svg(ICON_SELECT), run: () => selectText(row) });
        }
        return items;
    };
    const selectText = (row) => {
        const prose = row.querySelector('.msg-prose');
        const selection = window.getSelection();
        if (!prose || !selection)
            return;
        row.classList.add('select-mode');
        const range = document.createRange();
        range.selectNodeContents(prose);
        selection.removeAllRanges();
        selection.addRange(range);
        const finish = () => {
            const now = window.getSelection();
            if (!now || now.isCollapsed) {
                row.classList.remove('select-mode');
                document.removeEventListener('selectionchange', finish);
            }
        };
        setTimeout(() => document.addEventListener('selectionchange', finish), 300);
    };
    /* ── Placement: above or below the message, inside the safe area ── */
    const safeArea = () => {
        const vv = window.visualViewport;
        const vw = document.documentElement.clientWidth;
        const vh = vv ? vv.height : window.innerHeight;
        const header = document.querySelector('#main > header');
        const composer = document.getElementById('inputBox');
        const top = (header ? header.getBoundingClientRect().bottom : 0) + EDGE;
        const bottom = Math.min(composer ? composer.getBoundingClientRect().top : vh, vh) - EDGE;
        return { top, bottom: Math.max(bottom, top + 80), vw };
    };
    function place(el, row, variant, point) {
        const area = safeArea();
        el.style.maxHeight = Math.max(120, area.bottom - area.top) + 'px';
        el.style.visibility = 'hidden';
        el.style.left = '0px';
        el.style.top = '0px';
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const anchor = row.querySelector('.msg-prose') || row;
        const r = anchor.getBoundingClientRect();
        const isUser = row.classList.contains('user');
        let left = point ? point.x : isUser ? r.right - w : r.left;
        let top;
        let above = false;
        if (variant === 'bar') {
            /* Just under the message; tucked inside its bottom edge if it runs past the screen. */
            top = r.bottom + 4 <= area.bottom - h ? r.bottom + 4 : Math.min(r.bottom, area.bottom) - h - 6;
            above = top < r.bottom - h;
        }
        else if (point) {
            /* Right-click: open at the pointer, flipping up when there is no room below. */
            top = point.y + 6 + h > area.bottom ? point.y - h - 6 : point.y + 6;
            above = top < point.y;
        }
        else {
            const roomAbove = r.top - area.top;
            const roomBelow = area.bottom - r.bottom;
            if (roomAbove >= h + GAP) {
                top = r.top - h - GAP;
                above = true;
            }
            else if (roomBelow >= h + GAP) {
                top = r.bottom + GAP;
            }
            else {
                /* A message taller than the screen: hang the menu off the middle of what is visible. */
                const y = (Math.max(r.top, area.top) + Math.min(r.bottom, area.bottom)) / 2;
                above = y - h - GAP >= area.top;
                top = above ? y - h - GAP : y + GAP;
            }
        }
        left = Math.min(Math.max(EDGE, left), area.vw - w - EDGE);
        top = Math.min(Math.max(area.top, top), area.bottom - h);
        el.style.left = Math.round(left) + 'px';
        el.style.top = Math.round(top) + 'px';
        el.style.setProperty('--origin-x', isUser && !point ? 'right' : 'left');
        el.style.setProperty('--origin-y', above ? 'bottom' : 'top');
        el.style.visibility = '';
    }
    /* ── Open / close ── */
    const build = (row, variant, items) => {
        const el = document.createElement('div');
        el.id = 'msgMenu';
        el.className = 'msg-menu';
        el.dataset.variant = variant;
        el.setAttribute('role', 'menu');
        el.setAttribute('aria-label', 'Message actions');
        const list = variant === 'bar' ? items.filter(item => item.icon) : items;
        list.forEach(item => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'msg-menu-item';
            button.setAttribute('role', 'menuitem');
            button.tabIndex = -1;
            button.title = item.label;
            button.setAttribute('aria-label', item.label);
            if (item.pressed)
                button.setAttribute('aria-pressed', 'true');
            if (item.icon || variant === 'menu') {
                /* Rows without an icon keep an empty icon column so every label lines up. */
                const icon = document.createElement('span');
                icon.className = 'msg-menu-icon';
                icon.setAttribute('aria-hidden', 'true');
                if (item.icon)
                    icon.appendChild(item.icon);
                button.appendChild(icon);
            }
            const label = document.createElement('span');
            label.className = 'msg-menu-label';
            label.textContent = item.label;
            button.appendChild(label);
            button.addEventListener('click', event => {
                event.stopPropagation();
                if (ignoreLongPressRelease && event.detail !== 0)
                    return;
                if (item.keepOpen) {
                    item.run();
                    return;
                }
                close();
                item.run();
            });
            el.appendChild(button);
        });
        if (variant === 'bar') {
            /* Items without an icon (Side conversation, Sources …) live in the full menu. */
            const rest = items.length - list.length;
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'msg-menu-item';
            more.setAttribute('role', 'menuitem');
            more.tabIndex = -1;
            more.title = 'More actions';
            more.setAttribute('aria-label', 'More actions');
            const icon = document.createElement('span');
            icon.className = 'msg-menu-icon';
            icon.setAttribute('aria-hidden', 'true');
            icon.appendChild(svg(ICON_MORE));
            more.appendChild(icon);
            more.addEventListener('click', event => { event.stopPropagation(); open(row, 'menu', {}); });
            if (rest > 0 || list.length)
                el.appendChild(more);
        }
        return el;
    };
    function open(row, variant, options = {}) {
        if (!hasActions(row))
            return;
        const items = collectItems(row);
        if (!items.length)
            return;
        close(true);
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        const el = build(row, variant, items);
        menu = el;
        current = row;
        openedAt = Date.now();
        focusReturn = options.focusReturn;
        ignoreLongPressRelease = !!options.longPress;
        // A fresh press on the menu is intentional, even immediately after it opened.
        el.addEventListener('pointerdown', () => { ignoreLongPressRelease = false; });
        document.body.appendChild(el);
        place(el, row, variant, options.point);
        row.classList.add('msg-menu-open');
        document.addEventListener('pointerdown', onOutsidePointer, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onViewportChange);
        window.addEventListener('orientationchange', onViewportChange);
        window.addEventListener('blur', onViewportChange);
        document.addEventListener('keydown', onMenuKey, true);
        if (variant === 'bar') {
            el.addEventListener('pointerenter', () => clearTimeout(hideTimer));
            el.addEventListener('pointerleave', scheduleHide);
        }
        if (focusReturn)
            focusQuiet(el.querySelector('.msg-menu-item'));
        else if (variant === 'menu' && isCoarse()) {
            try {
                navigator.vibrate?.(8);
            }
            catch { }
        }
    }
    function close(silent = false) {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        if (!menu)
            return;
        const row = current;
        const hadPicker = menu.classList.contains('is-picker');
        menu.remove();
        menu = null;
        current = null;
        row?.classList.remove('msg-menu-open');
        document.removeEventListener('pointerdown', onOutsidePointer, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onViewportChange);
        window.removeEventListener('orientationchange', onViewportChange);
        window.removeEventListener('blur', onViewportChange);
        document.removeEventListener('keydown', onMenuKey, true);
        /* A reaction picker that was never used: let its own click-away logic reset itself. */
        if (hadPicker)
            document.dispatchEvent(new MouseEvent('click'));
        if (!silent && focusReturn?.isConnected)
            focusQuiet(focusReturn);
        focusReturn = undefined;
    }
    /* ── Dismissal ── */
    function onOutsidePointer(event) {
        if (menu && !menu.contains(event.target))
            close();
    }
    function onScroll(event) {
        if (!menu)
            return;
        if (event.target instanceof Node && menu.contains(event.target))
            return; // the menu's own overflow
        if (Date.now() - openedAt < 200)
            return;
        close();
    }
    function onViewportChange() { close(); }
    function onMenuKey(event) {
        if (!menu)
            return;
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            return;
        }
        const items = Array.from(menu.querySelectorAll('.msg-menu-item'));
        if (!items.length || !menu.contains(document.activeElement)) {
            if (event.key === 'Tab')
                close();
            return;
        }
        const index = items.indexOf(document.activeElement);
        const horizontal = menu.dataset.variant === 'bar';
        const next = horizontal ? 'ArrowRight' : 'ArrowDown';
        const prev = horizontal ? 'ArrowLeft' : 'ArrowUp';
        let target = -1;
        if (event.key === next)
            target = (index + 1) % items.length;
        else if (event.key === prev)
            target = (index - 1 + items.length) % items.length;
        else if (event.key === 'Home')
            target = 0;
        else if (event.key === 'End')
            target = items.length - 1;
        else if (event.key === 'Tab') {
            close();
            return;
        }
        if (target >= 0) {
            event.preventDefault();
            focusQuiet(items[target]);
        }
    }
    /* ── Touch: long-press ── */
    let press = null;
    let swallowClickUntil = 0;
    const cancelPress = () => { if (press) {
        clearTimeout(press.timer);
        press = null;
    } };
    chat.addEventListener('pointerdown', event => {
        cancelPress();
        if (event.pointerType !== 'touch' || !event.isPrimary)
            return;
        const target = event.target;
        const row = rowOf(target);
        if (!row || !hasActions(row) || target.closest(NATIVE))
            return;
        /* Someone adjusting a text selection in this message: not ours to interrupt. */
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.anchorNode && row.contains(selection.anchorNode))
            return;
        const started = { id: event.pointerId, x: event.clientX, y: event.clientY, row, timer: 0 };
        started.timer = setTimeout(() => {
            if (press !== started)
                return;
            press = null;
            swallowClickUntil = Date.now() + 600;
            open(row, 'menu', { longPress: true });
        }, LONG_PRESS_MS);
        press = started;
    }, { passive: true });
    chat.addEventListener('pointermove', event => {
        if (!press || event.pointerId !== press.id)
            return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE)
            cancelPress();
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
        chat.addEventListener(type, event => { if (press && event.pointerId === press.id)
            cancelPress(); }, { passive: true });
    }
    chat.addEventListener('scroll', cancelPress, { passive: true });
    chat.addEventListener('touchstart', event => { if (event.touches.length > 1)
        cancelPress(); }, { passive: true });
    /* The lift-off after a long-press must not "click" whatever is underneath. */
    chat.addEventListener('click', event => {
        if (Date.now() < swallowClickUntil) {
            event.preventDefault();
            event.stopPropagation();
            swallowClickUntil = 0;
        }
    }, true);
    /* ── Right-click (and the long-press contextmenu some Android browsers fire) ── */
    chat.addEventListener('contextmenu', event => {
        const row = rowOf(event.target);
        if (!row || !hasActions(row))
            return;
        const target = event.target;
        if (target.closest('a, input, textarea, select, [contenteditable="true"], img, video, .msg-menu'))
            return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.toString().trim() &&
            selection.anchorNode && row.contains(selection.anchorNode))
            return; // keep the browser's Copy / Search menu
        event.preventDefault();
        if (menu && current === row && menu.dataset.variant === 'menu')
            return;
        const fromTouch = event.pointerType === 'touch';
        open(row, 'menu', fromTouch ? { longPress: true } : { point: { x: event.clientX, y: event.clientY } });
    }, true);
    /* ── Mouse: hover bar ── */
    function scheduleHide() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => { if (menu && menu.dataset.variant === 'bar')
            close(true); }, BAR_HIDE_DELAY);
    }
    chat.addEventListener('pointerover', event => {
        if (event.pointerType !== 'mouse')
            return;
        const row = rowOf(event.target);
        if (!row || !hasActions(row))
            return;
        if (menu && menu.dataset.variant === 'menu')
            return; // a full menu is already open
        if (document.body.classList.contains('ai-busy') && row === chat.lastElementChild)
            return; // still streaming
        if (current === row) {
            clearTimeout(hideTimer);
            return;
        }
        clearTimeout(showTimer);
        showTimer = setTimeout(() => open(row, 'bar', {}), BAR_SHOW_DELAY);
    });
    chat.addEventListener('pointerout', event => {
        if (event.pointerType !== 'mouse')
            return;
        const row = rowOf(event.target);
        const to = event.relatedTarget;
        if (!row || (to && (row.contains(to) || menu?.contains(to))))
            return;
        clearTimeout(showTimer);
        scheduleHide();
    });
    chat.addEventListener('wheel', () => { if (menu?.dataset.variant === 'bar')
        close(true); }, { passive: true });
    /* ── Keyboard ── */
    const describe = (row) => {
        if (row.tabIndex < 0 || !row.hasAttribute('tabindex'))
            row.tabIndex = 0;
        if (!row.hasAttribute('role'))
            row.setAttribute('role', 'group');
        if (!row.hasAttribute('aria-label'))
            row.setAttribute('aria-label', row.classList.contains('user') ? 'Your message' : 'Musa AI reply');
    };
    chat.querySelectorAll(':scope > .msg').forEach(describe);
    new MutationObserver(records => {
        for (const record of records)
            record.addedNodes.forEach(node => {
                if (node instanceof HTMLElement && node.matches('.msg'))
                    describe(node);
            });
    }).observe(chat, { childList: true });
    chat.addEventListener('keydown', event => {
        const row = event.target;
        if (!row.matches?.('#chat > .msg') || !hasActions(row))
            return;
        const isMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
        if (event.key === 'Enter' || event.key === ' ' || isMenuKey) {
            event.preventDefault();
            open(row, 'menu', { focusReturn: row });
        }
    });
    /* Other modules (the swipe tray's "More") can open the menu directly. */
    window.openMessageMenu = (row, variant = 'menu', trigger) => open(row, variant, { focusReturn: trigger });
})();
