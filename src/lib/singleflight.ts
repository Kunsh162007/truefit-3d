const IN_FLIGHT_MAP = new Map<string, Promise<unknown>>();

/**
 * Coalesces identical concurrent requests (same cache key / poll / upload) into one promise
 * so rapid clicks or multi-tab polls never trigger duplicate Clothsy/Modal API work.
 */
export async function coalesceInFlight<T>(
  key: string,
  factory: () => Promise<T>
): Promise<T> {
  const existing = IN_FLIGHT_MAP.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      return await factory();
    } finally {
      IN_FLIGHT_MAP.delete(key);
    }
  })();

  IN_FLIGHT_MAP.set(key, promise);
  return promise;
}
