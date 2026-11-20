/**
 * Musa AI - Performance monitoring
 * Lightweight, dependency-free startup instrumentation.
 */

export interface PerformanceStats {
  /** Time from module evaluation to the document becoming interactive. */
  bootMs: number;
  /** Number of long tasks observed so far. */
  longTasks: number;
}

/**
 * Start observing long tasks and record boot time once the DOM is ready.
 * Safe to call more than once — only the first call has an effect.
 */
let started = false;

export function initPerformance(): void {
  if (started) return;
  started = true;

  const startedAt = performance.now();
  let longTasks = 0;

  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        longTasks += list.getEntries().length;
      });
      observer.observe({ type: 'longtask', buffered: true });
    } catch {
      // 'longtask' is not observed in every engine; monitoring is best-effort.
    }
  }

  const report = (): void => {
    const stats: PerformanceStats = {
      bootMs: performance.now() - startedAt,
      longTasks,
    };
    document.documentElement.dataset.musaBootMs = stats.bootMs.toFixed(1);
    if (import.meta.env.DEV) console.debug('[Musa AI] startup', stats);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', report, { once: true });
  } else {
    queueMicrotask(report);
  }
}
