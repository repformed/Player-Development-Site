import { withProgressDeadline } from "./progressDeadline";

// Background reads must not replace dashboard forms or trigger billing actions.
export function watchDashboard<T>(
  read: (signal: AbortSignal) => PromiseLike<T>,
  apply: (result: T) => void,
  failed: () => void,
) {
  let active = true;
  let current: AbortController | undefined;
  async function check() {
    if (!active || document.hidden || current) return;
    const controller = new AbortController();
    current = controller;
    try {
      const result = await withProgressDeadline(controller, read(controller.signal));
      if (active) apply(result);
    } catch {
      if (active) failed();
    } finally {
      current = undefined;
    }
  }
  void check();
  const timer = window.setInterval(check, 30000);
  window.addEventListener("online", check);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    active = false;
    current?.abort();
    window.clearInterval(timer);
    window.removeEventListener("online", check);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  };
}
