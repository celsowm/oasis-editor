/**
 * Dictionary cache contract. Implementations may be IndexedDB-backed or
 * memory-only; the manager verifies size and SHA-256 again on every read.
 */
export interface StoredDictionary {
  key: string;
  locale: string;
  version: string;
  affSha256: string;
  dicSha256: string;
  aff: ArrayBuffer;
  dic: ArrayBuffer;
  storedAt: number;
}

export interface DictionaryStore {
  get(key: string): Promise<StoredDictionary | null>;
  put(entry: StoredDictionary): Promise<void>;
  delete(key: string): Promise<void>;
  close?(): void;
}

export function createMemoryDictionaryStore(): DictionaryStore {
  const entries = new Map<string, StoredDictionary>();
  return {
    async get(key: string): Promise<StoredDictionary | null> {
      return entries.get(key) ?? null;
    },
    async put(entry: StoredDictionary): Promise<void> {
      entries.set(entry.key, entry);
    },
    async delete(key: string): Promise<void> {
      entries.delete(key);
    },
    close(): void {
      entries.clear();
    },
  };
}

/**
 * Use the primary store when it works and fall back to memory when IndexedDB is
 * unavailable (private browsing, denied storage or a closed database).
 */
export function createFallbackDictionaryStore(
  primary: DictionaryStore,
  fallback: DictionaryStore,
): DictionaryStore {
  return {
    async get(key: string): Promise<StoredDictionary | null> {
      try {
        const value = await primary.get(key);
        if (value) return value;
      } catch {
        // Fall through to the memory copy.
      }
      return fallback.get(key);
    },
    async put(entry: StoredDictionary): Promise<void> {
      // Keep the memory copy first so an offline retry still finds the bytes.
      await fallback.put(entry);
      try {
        await primary.put(entry);
      } catch {
        // Memory-only mode is a supported degraded state.
      }
    },
    async delete(key: string): Promise<void> {
      await fallback.delete(key);
      try {
        await primary.delete(key);
      } catch {
        // Ignore storage failures while clearing.
      }
    },
    close(): void {
      primary.close?.();
      fallback.close?.();
    },
  };
}
