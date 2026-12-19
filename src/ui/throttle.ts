// Limita cuántas órdenes mandamos a HA mientras arrastras un control:
// como mucho una cada `ms` milisegundos, y siempre la última.
export interface Throttle {
  run: (fn: () => void) => void;
  flush: (fn: () => void) => void;
}

export function createThrottle(ms: number): Throttle {
  let last = 0;
  let timer: number | undefined;
  return {
    run(fn) {
      window.clearTimeout(timer);
      const wait = ms - (performance.now() - last);
      if (wait <= 0) {
        last = performance.now();
        fn();
      } else {
        timer = window.setTimeout(() => {
          last = performance.now();
          fn();
        }, wait);
      }
    },
    flush(fn) {
      window.clearTimeout(timer);
      last = performance.now();
      fn();
    },
  };
}
