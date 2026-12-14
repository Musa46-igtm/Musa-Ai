import { animate, motionValue } from 'framer-motion/dom';

type ComposerProgress = (value: number, immediate: boolean, onComplete?: () => void) => void;

declare global {
  interface Window {
    musaComposerProgress?: (write: (progress: number) => void) => ComposerProgress;
  }
}

// A single MotionValue drives the existing composer DOM across its lifetime.
window.musaComposerProgress = write => {
  const progress = motionValue(0);
  progress.on('change', value => write(Math.max(0, Math.min(1, value))));
  return (next, immediate, onComplete) => {
    if (immediate || Math.abs(progress.get() - next) < .001) {
      progress.jump(next);
      onComplete?.();
      return;
    }
    animate(progress, next, {
      type: 'spring', stiffness: 410, damping: 36, mass: .8,
      restDelta: .001, restSpeed: .01, onComplete,
    });
  };
};
