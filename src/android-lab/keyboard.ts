import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import './lab.css';

document.body.classList.add('android-keyboard-lab');

interface ImeFrame {
  overlapPx: number;
  webWidthPx: number;
  interactive: boolean;
  progress: number;
}

interface KeyboardState {
  overlap: number;
  interactive: boolean;
}

declare global {
  interface Window {
    musaAndroidKeyboard?: KeyboardState;
  }
}

interface MusaImePlugin {
  initialize(): Promise<ImeFrame>;
  addListener(name: 'frame', onFrame: (frame: ImeFrame) => void): Promise<PluginListenerHandle>;
  beginGesture(options: { id: number; opening: boolean; reducedMotion: boolean }): Promise<void>;
  updateGesture(options: { id: number; distance: number; scale: number }): Promise<void>;
  endGesture(options: { id: number; velocity: number; cancelled: boolean }): Promise<void>;
  hide(): Promise<void>;
}

if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('MusaIme')) {
  const plugin = registerPlugin<MusaImePlugin>('MusaIme');
  // The shadcn bridge upgrades the input after this module initializes.
  const field = () => document.querySelector<HTMLTextAreaElement>('#inp');
  const thread = document.querySelector<HTMLElement>('#chat')!;
  const box = document.querySelector<HTMLElement>('#inputBox')!;
  const state: KeyboardState = window.musaAndroidKeyboard = { overlap: 0, interactive: false };
  let nativeWidth = 0;
  let sequence = 0;
  let pendingFrame = 0;
  let touch: {
    id: number; identifier: number; opening: boolean; x: number; y: number;
    latestY: number; time: number; velocity: number; claimed: boolean; scrollStart?: number;
  } | undefined;

  const handle = document.createElement('button');
  handle.className = 'lab-keyboard-handle';
  handle.type = 'button';
  handle.setAttribute('aria-label', 'Open keyboard. Swipe up for interactive opening.');
  handle.addEventListener('click', () => {
    if (state.overlap) void plugin.hide().catch(() => {});
    else field()?.focus({ preventScroll: true });
  });
  box.prepend(handle);

  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.body.classList.contains('reduce-motion');
  const paintComposer = (progress: number) => {
    const moving = progress >= 0 && progress <= 1 && !reducedMotion();
    box.classList.toggle('native-keyboard-adapting', moving);
    if (moving) box.style.setProperty('--native-expand', String(progress));
    else box.style.removeProperty('--native-expand');
  };
  const applyFrame = (frame: ImeFrame) => {
    nativeWidth = frame.webWidthPx;
    state.overlap = nativeWidth ? frame.overlapPx * document.documentElement.clientWidth / nativeWidth : 0;
    state.interactive = frame.interactive;
    paintComposer(frame.progress);
    const label = state.overlap ? 'Hide keyboard. Drag down to control it.' : 'Open keyboard. Swipe up to control it.';
    if (handle.getAttribute('aria-label') !== label) handle.setAttribute('aria-label', label);
    window.dispatchEvent(new Event('musa-native-keyboard-frame'));
  };
  void plugin.addListener('frame', applyFrame).then(() => plugin.initialize()).then(applyFrame).catch(() => {
    paintComposer(-1);
    handle.remove();
    delete window.musaAndroidKeyboard;
    window.dispatchEvent(new Event('musa-native-keyboard-frame'));
  });

  const start = (event: TouchEvent, opening: boolean, scrollStart?: number) => {
    if (!state.interactive || event.touches.length !== 1 || !nativeWidth) return;
    if (opening ? state.overlap > 0 : !state.overlap || document.activeElement !== field()) return;
    const point = event.touches[0];
    touch = { id: ++sequence, identifier: point.identifier, opening, x: point.screenX, y: point.screenY,
      latestY: point.screenY, time: event.timeStamp, velocity: 0, claimed: false, scrollStart };
  };

  const sendProgress = () => {
    pendingFrame = 0;
    if (!touch?.claimed) return;
    if (touch.scrollStart !== undefined) {
      thread.scrollTop = Math.max(0, touch.scrollStart - (touch.latestY - touch.y));
    }
    void plugin.updateGesture({
      id: touch.id,
      distance: touch.latestY - touch.y,
      scale: nativeWidth / document.documentElement.clientWidth,
    }).catch(() => {});
  };

  const end = (cancelled: boolean, time: number) => {
    if (!touch) return;
    cancelAnimationFrame(pendingFrame);
    if (touch.claimed) {
      if (!cancelled) sendProgress();
      void plugin.endGesture({
        id: touch.id,
        velocity: time - touch.time < 85 ? touch.velocity : 0,
        cancelled,
      }).catch(() => {});
    }
    pendingFrame = 0;
    touch = undefined;
  };

  handle.addEventListener('touchstart', event => start(event, !state.overlap), { passive: true });
  thread.addEventListener('touchstart', event => {
    if (!(event.target instanceof Element) || event.target.closest('a, button, input, textarea, pre, [role="button"], .diagram-canvas, .mind-map-wrap')) return;
    start(event, false, thread.scrollTop);
  }, { passive: true });
  document.addEventListener('touchmove', event => {
    if (!touch) return;
    const point = event.touches[0];
    if (event.touches.length !== 1 || point.identifier !== touch.identifier) {
      end(true, event.timeStamp);
      return;
    }
    const dx = point.screenX - touch.x;
    const dy = point.screenY - touch.y;
    if (!touch.claimed) {
      const toward = touch.opening ? -dy : dy;
      if (toward < -5 || Math.abs(dx) > Math.max(8, toward)) {
        end(true, event.timeStamp);
        return;
      }
      if (toward < 5) return;
      if (!event.cancelable) {
        end(true, event.timeStamp);
        return;
      }
      touch.claimed = true;
      touch.y += touch.opening ? -5 : 5;
      touch.latestY += touch.opening ? -5 : 5;
      if (touch.scrollStart !== undefined) {
        window.dispatchEvent(new Event('musa-native-keyboard-history-drag'));
      }
      const id = touch.id;
      void plugin.beginGesture({
        id,
        opening: touch.opening,
        reducedMotion: reducedMotion(),
      }).catch(() => {
        if (touch?.id !== id) return;
        paintComposer(-1);
        end(true, performance.now());
      });
      // The opening request still needs a focused editor for Android to supply an IME.
      if (touch.opening) {
        paintComposer(0);
        field()?.focus({ preventScroll: true });
      }
    }
    if (event.cancelable) event.preventDefault();
    const elapsed = Math.max(8, event.timeStamp - touch.time);
    touch.velocity = touch.velocity * .4 + (point.screenY - touch.latestY) / elapsed * .6;
    touch.latestY = point.screenY;
    touch.time = event.timeStamp;
    if (!pendingFrame) pendingFrame = requestAnimationFrame(sendProgress);
  }, { passive: false, capture: true });
  document.addEventListener('touchend', event => end(event.touches.length > 0, event.timeStamp), { passive: true });
  document.addEventListener('touchcancel', event => end(true, event.timeStamp), { passive: true });
  window.addEventListener('blur', () => end(true, performance.now()));
  document.querySelector('#menuBtn')?.addEventListener('click', () => {
    if (state.overlap) {
      end(true, performance.now());
      void plugin.hide().catch(() => {});
    }
  }, { capture: true });
}
