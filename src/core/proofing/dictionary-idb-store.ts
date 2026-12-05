import type { DictionaryStore, StoredDictionary } from "./dictionary-store.js";

export interface IndexedDbDictionaryStoreOptions {
  /** Database name; one database holds every verified dictionary pack. */
  name?: string;
  /** Injectable factory for tests and hosts that wrap IndexedDB. */
  factory?: IDBFactory;
}

const DB_VERSION = 1;
const STORE_NAME = "dictionaries";
const DEFAULT_DB_NAME = "oasis-proofing-dictionaries";

function isStoredDictionary(value: unknown): value is StoredDictionary {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === "string" &&
    typeof entry.locale === "string" &&
    typeof entry.version === "string" &&
    typeof entry.affSha256 === "string" &&
    typeof entry.dicSha256 === "string" &&
    typeof entry.storedAt === "number" &&
    entry.aff instanceof ArrayBuffer &&
    entry.dic instanceof ArrayBuffer
  );
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = (): void => resolve(request.result);
    request.onerror = (): void =>
      reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = (): void => resolve();
    transaction.onabort = transaction.onerror = (): void =>
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
  });
}

/**
 * IndexedDB-backed verified dictionary cache.
 *
 * The database is opened lazily on the first read/write, so importing this
 * module is safe during SSR and in environments without IndexedDB. Every entry
 * is re-verified by the dictionary manager after it is read; a malformed record
 * is discarded rather than trusted.
 */
export function createIndexedDbDictionaryStore(
  options: IndexedDbDictionaryStoreOptions = {},
): DictionaryStore {
  const name = options.name ?? DEFAULT_DB_NAME;
  let opening: Promise<IDBDatabase> | null = null;

  function open(): Promise<IDBDatabase> {
    if (opening) return opening;
    const factory = options.factory ?? globalThis.indexedDB;
    if (!factory) {
      return Promise.reject(new Error("IndexedDB is unavailable"));
    }
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(name, DB_VERSION);
      request.onupgradeneeded = (): void => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = (): void => {
        const db = request.result;
        db.onversionchange = (): void => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      request.onerror = (): void => {
        opening = null;
        reject(request.error ?? new Error(`Failed to open ${name}`));
      };
      request.onblocked = (): void => {
        opening = null;
        reject(new Error(`Opening ${name} is blocked by another tab`));
      };
    });
    return opening;
  }

  async function deleteEntry(db: IDBDatabase, key: string): Promise<void> {
    const transaction = db.transaction([STORE_NAME], "readwrite");
    transaction.objectStore(STORE_NAME).delete(key);
    await transactionComplete(transaction);
  }

  return {
    async get(key: string): Promise<StoredDictionary | null> {
      const db = await open();
      const transaction = db.transaction([STORE_NAME], "readonly");
      const value = await requestResult(
        transaction.objectStore(STORE_NAME).get(key),
      );
      if (value === undefined) return null;
      if (!isStoredDictionary(value) || value.key !== key) {
        await deleteEntry(db, key).catch(() => undefined);
        return null;
      }
      return value;
    },
    async put(entry: StoredDictionary): Promise<void> {
      if (!isStoredDictionary(entry)) {
        throw new Error("refusing to store a malformed dictionary entry");
      }
      const db = await open();
      const transaction = db.transaction([STORE_NAME], "readwrite");
      transaction.objectStore(STORE_NAME).put(entry);
      await transactionComplete(transaction);
    },
    async delete(key: string): Promise<void> {
      const db = await open();
      await deleteEntry(db, key);
    },
    close(): void {
      const pending = opening;
      opening = null;
      void pending?.then((db) => db.close()).catch(() => undefined);
    },
  };
}
