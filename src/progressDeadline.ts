// Bound the entire operation, including response parsing. A late reply from a
// transport that ignores abort must never reach the caller after a timeout.
export async function withProgressDeadline<T>(
  controller: AbortController,
  operation: PromiseLike<T>,
  timeout = 12_000,
): Promise<T> {
  const { signal } = controller;
  const interrupted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const timer = globalThis.setTimeout(() => controller.abort(), timeout);
  try {
    return await Promise.race([operation, interrupted]);
  } finally {
    globalThis.clearTimeout(timer);
  }
}
