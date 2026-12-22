// Bound the entire operation, including response parsing. A late reply from a
// transport that ignores abort must never reach the caller after a timeout.
export async function withProgressDeadline<T>(
  controller: AbortController,
  operation: PromiseLike<T>,
): Promise<T> {
  const { signal } = controller;
  const interrupted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    return await Promise.race([operation, interrupted]);
  } finally {
    window.clearTimeout(timer);
  }
}
