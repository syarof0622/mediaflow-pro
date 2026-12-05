const entries = new Map<string, { expires: number; value?: unknown; pending?: Promise<unknown> }>();

export function clearQueryCache() { entries.clear(); }

export function invalidateQueryCachePrefix(prefix: string) {
  for (const key of entries.keys()) {
    if (key.startsWith(prefix)) entries.delete(key);
  }
}

export async function cachedQuery<T>(key: string, loader: () => Promise<T>, ttl = 60_000): Promise<T> {
  const existing = entries.get(key);
  if (existing && existing.expires > Date.now()) {
    return structuredClone(await (existing.pending || existing.value)) as T;
  }
  const entry = { expires: Date.now() + ttl, pending: loader() } as { expires: number; value?: T; pending?: Promise<T> };
  entries.set(key, entry);
  try {
    const value = await entry.pending!;
    if (entries.get(key) === entry) {
      entry.value = structuredClone(value);
      entry.pending = undefined;
      entry.expires = Date.now() + ttl;
    }
    return structuredClone(value);
  } catch (error) {
    if (entries.get(key) === entry) entries.delete(key);
    throw error;
  }
}
