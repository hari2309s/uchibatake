/**
 * Remembers a pure function's last few results by a key made from its inputs, for
 * calculations screens repeat on every render (a screen re-renders when anything it
 * reads changes, and the rows it gets are new objects each time, so identity can't be used).
 */
export function memoByKey<A extends unknown[], R>(fn: (...args: A) => R, key: (...args: A) => string, size = 24): (...args: A) => R {
  const cache = new Map<string, R>();
  return (...args: A) => {
    const k = key(...args);
    const hit = cache.get(k);
    if (hit !== undefined || cache.has(k)) {
      // Most recently used goes last.
      cache.delete(k);
      cache.set(k, hit as R);
      return hit as R;
    }
    const value = fn(...args);
    cache.set(k, value);
    if (cache.size > size) cache.delete(cache.keys().next().value as string);
    return value;
  };
}

/** A row's identity and version, for memo keys. */
export const rowKey = (r: { id: string; updated_at: number } | null | undefined) => (r ? `${r.id}@${r.updated_at}` : "-");
