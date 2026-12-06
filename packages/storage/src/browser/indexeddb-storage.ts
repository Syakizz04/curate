import {
  createDefaultInterestProfile,
  createDefaultSettings,
  type AppSettings,
  type FeedbackEvent,
  type FilterRule,
  type InterestProfile,
  type RuleSuggestion,
  type SyncMetadata,
} from "@curate/domain";
import { CurateError } from "@curate/shared";
import {
  STORE_NAMES,
  type CachedClassification,
  type CurateStorage,
  type StoreName,
} from "../interfaces/index.js";

const DEFAULT_DB_NAME = "curate_db";
const DB_VERSION = 1;
const SINGLETON_KEY = "singleton";

interface SingletonRecord<T> {
  id: typeof SINGLETON_KEY;
  value: T;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new CurateError("IndexedDB request failed.", {
          code: "STORAGE_ERROR",
          cause: request.error,
        }),
      );
  });
}

function transactionComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        new CurateError("IndexedDB transaction failed.", {
          code: "STORAGE_ERROR",
          cause: tx.error,
        }),
      );
    tx.onabort = () =>
      reject(
        new CurateError("IndexedDB transaction aborted.", {
          code: "STORAGE_ERROR",
          cause: tx.error,
        }),
      );
  });
}

function createDefaultSyncMetadata(): SyncMetadata {
  const now = new Date().toISOString();
  return {
    deviceId:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `device-${Math.random().toString(36).slice(2, 10)}`,
    revision: 0,
    syncEnabled: false,
    updatedAt: now,
  };
}

export interface IndexedDbStorageOptions {
  dbName?: string;
  indexedDbFactory?: IDBFactory;
}

export class IndexedDbStorage implements CurateStorage {
  private readonly dbName: string;
  private readonly factory: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbStorageOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    const factory = options.indexedDbFactory ?? globalThis.indexedDB;
    if (!factory) {
      throw new CurateError("IndexedDB is not available in this environment.", {
        code: "STORAGE_ERROR",
      });
    }
    this.factory = factory;
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise((resolve, reject) => {
      const request = this.factory.open(this.dbName, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        for (const storeName of STORE_NAMES) {
          if (!db.objectStoreNames.contains(storeName)) {
            const keyPath = storeName === "classification_cache" ? "key" : "id";
            db.createObjectStore(storeName, { keyPath });
          }
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(
          new CurateError(`Failed to open IndexedDB database "${this.dbName}".`, {
            code: "STORAGE_ERROR",
            cause: request.error,
          }),
        );
    });

    return this.dbPromise;
  }

  private async getAll<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const items = await requestToPromise(store.getAll() as IDBRequest<T[]>);
    await transactionComplete(tx);
    return items;
  }

  private async getByKey<T>(storeName: StoreName, key: string): Promise<T | null> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const result = await requestToPromise(store.get(key) as IDBRequest<T | undefined>);
    await transactionComplete(tx);
    return result ?? null;
  }

  private async putItem<T>(storeName: StoreName, item: T): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(item);
    await transactionComplete(tx);
  }

  private async putMany<T>(storeName: StoreName, items: readonly T[]): Promise<void> {
    if (items.length === 0) {
      return;
    }
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    await transactionComplete(tx);
  }

  private async deleteKey(storeName: StoreName, key: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    await transactionComplete(tx);
  }

  private async clearStore(storeName: StoreName): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).clear();
    await transactionComplete(tx);
  }

  public readonly rules = {
    list: async (): Promise<FilterRule[]> => {
      const items = await this.getAll<FilterRule>("rules");
      return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    get: (id: string): Promise<FilterRule | null> => this.getByKey<FilterRule>("rules", id),
    save: (rule: FilterRule): Promise<void> => this.putItem("rules", rule),
    saveMany: (rules: readonly FilterRule[]): Promise<void> => this.putMany("rules", rules),
    delete: (id: string): Promise<void> => this.deleteKey("rules", id),
    clear: (): Promise<void> => this.clearStore("rules"),
  };

  public readonly feedback = {
    list: async (): Promise<FeedbackEvent[]> => {
      const items = await this.getAll<FeedbackEvent>("feedback");
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    add: (event: FeedbackEvent): Promise<void> => this.putItem("feedback", event),
    delete: (id: string): Promise<void> => this.deleteKey("feedback", id),
    prune: async (options: { olderThanIso?: string; maxItems?: number }): Promise<number> => {
      const items = await this.feedback.list();
      const idsToDelete = new Set<string>();

      if (options.olderThanIso) {
        const cutoff = Date.parse(options.olderThanIso);
        for (const item of items) {
          if (Date.parse(item.createdAt) < cutoff) {
            idsToDelete.add(item.id);
          }
        }
      }

      const remaining = items.filter((item) => !idsToDelete.has(item.id));
      if (options.maxItems !== undefined && remaining.length > options.maxItems) {
        for (const item of remaining.slice(options.maxItems)) {
          idsToDelete.add(item.id);
        }
      }

      if (idsToDelete.size === 0) {
        return 0;
      }

      const db = await this.open();
      const tx = db.transaction("feedback", "readwrite");
      const store = tx.objectStore("feedback");
      for (const id of idsToDelete) {
        store.delete(id);
      }
      await transactionComplete(tx);
      return idsToDelete.size;
    },
    clear: (): Promise<void> => this.clearStore("feedback"),
  };

  public readonly suggestions = {
    list: async (): Promise<RuleSuggestion[]> => {
      const items = await this.getAll<RuleSuggestion>("suggestions");
      return items.sort(
        (a, b) => b.confidence - a.confidence || b.createdAt.localeCompare(a.createdAt),
      );
    },
    get: (id: string): Promise<RuleSuggestion | null> =>
      this.getByKey<RuleSuggestion>("suggestions", id),
    save: (suggestion: RuleSuggestion): Promise<void> => this.putItem("suggestions", suggestion),
    saveMany: (suggestions: readonly RuleSuggestion[]): Promise<void> =>
      this.putMany("suggestions", suggestions),
    delete: (id: string): Promise<void> => this.deleteKey("suggestions", id),
    clear: (): Promise<void> => this.clearStore("suggestions"),
  };

  public readonly interests = {
    get: async (): Promise<InterestProfile> => {
      const record = await this.getByKey<SingletonRecord<InterestProfile>>(
        "interests",
        SINGLETON_KEY,
      );
      return record ? record.value : createDefaultInterestProfile();
    },
    save: (profile: InterestProfile): Promise<void> =>
      this.putItem<SingletonRecord<InterestProfile>>("interests", {
        id: SINGLETON_KEY,
        value: profile,
      }),
    clear: (): Promise<void> => this.clearStore("interests"),
  };

  public readonly settings = {
    get: async (): Promise<AppSettings> => {
      const record = await this.getByKey<SingletonRecord<AppSettings>>("settings", SINGLETON_KEY);
      return record ? record.value : createDefaultSettings();
    },
    save: (settings: AppSettings): Promise<void> =>
      this.putItem<SingletonRecord<AppSettings>>("settings", {
        id: SINGLETON_KEY,
        value: settings,
      }),
    reset: async (): Promise<AppSettings> => {
      const defaults = createDefaultSettings();
      await this.settings.save(defaults);
      return defaults;
    },
  };

  public readonly classificationCache = {
    get: async (key: string): Promise<CachedClassification | null> => {
      const entry = await this.getByKey<CachedClassification>("classification_cache", key);
      if (!entry) {
        return null;
      }
      if (Date.parse(entry.expiresAt) <= Date.now()) {
        await this.deleteKey("classification_cache", key);
        return null;
      }
      return entry;
    },
    put: (entry: CachedClassification): Promise<void> =>
      this.putItem("classification_cache", entry),
    pruneExpired: async (nowIso = new Date().toISOString()): Promise<number> => {
      const nowMs = Date.parse(nowIso);
      const entries = await this.getAll<CachedClassification>("classification_cache");
      const expired = entries.filter((entry) => Date.parse(entry.expiresAt) <= nowMs);
      if (expired.length === 0) {
        return 0;
      }
      const db = await this.open();
      const tx = db.transaction("classification_cache", "readwrite");
      const store = tx.objectStore("classification_cache");
      for (const entry of expired) {
        store.delete(entry.key);
      }
      await transactionComplete(tx);
      return expired.length;
    },
    clear: (): Promise<void> => this.clearStore("classification_cache"),
  };

  public readonly syncMetadata = {
    get: async (): Promise<SyncMetadata> => {
      const record = await this.getByKey<SingletonRecord<SyncMetadata>>(
        "sync_metadata",
        SINGLETON_KEY,
      );
      if (record) {
        return record.value;
      }
      const initial = createDefaultSyncMetadata();
      await this.syncMetadata.save(initial);
      return initial;
    },
    save: (metadata: SyncMetadata): Promise<void> =>
      this.putItem<SingletonRecord<SyncMetadata>>("sync_metadata", {
        id: SINGLETON_KEY,
        value: metadata,
      }),
  };

  public async clearAll(): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([...STORE_NAMES], "readwrite");
    for (const storeName of STORE_NAMES) {
      if (storeName !== "sync_metadata") {
        tx.objectStore(storeName).clear();
      }
    }
    await transactionComplete(tx);
  }

  public async close(): Promise<void> {
    if (!this.dbPromise) {
      return;
    }
    const db = await this.dbPromise;
    db.close();
    this.dbPromise = null;
  }
}
