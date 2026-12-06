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
import type { CachedClassification, CurateStorage } from "../interfaces/index.js";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function createDefaultSyncMetadata(): SyncMetadata {
  const now = new Date().toISOString();
  return {
    deviceId: `device-${Math.random().toString(36).slice(2, 10)}`,
    revision: 0,
    syncEnabled: false,
    updatedAt: now,
  };
}

export class MemoryStorage implements CurateStorage {
  private readonly rulesMap = new Map<string, FilterRule>();
  private readonly feedbackMap = new Map<string, FeedbackEvent>();
  private readonly suggestionsMap = new Map<string, RuleSuggestion>();
  private readonly cacheMap = new Map<string, CachedClassification>();
  private interestProfile: InterestProfile = createDefaultInterestProfile();
  private appSettings: AppSettings = createDefaultSettings();
  private syncMeta: SyncMetadata = createDefaultSyncMetadata();

  public readonly rules = {
    list: async (): Promise<FilterRule[]> =>
      Array.from(this.rulesMap.values())
        .map(clone)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    get: async (id: string): Promise<FilterRule | null> => {
      const rule = this.rulesMap.get(id);
      return rule ? clone(rule) : null;
    },
    save: async (rule: FilterRule): Promise<void> => {
      this.rulesMap.set(rule.id, clone(rule));
    },
    saveMany: async (rules: readonly FilterRule[]): Promise<void> => {
      for (const rule of rules) {
        this.rulesMap.set(rule.id, clone(rule));
      }
    },
    delete: async (id: string): Promise<void> => {
      this.rulesMap.delete(id);
    },
    clear: async (): Promise<void> => {
      this.rulesMap.clear();
    },
  };

  public readonly feedback = {
    list: async (): Promise<FeedbackEvent[]> =>
      Array.from(this.feedbackMap.values())
        .map(clone)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    add: async (event: FeedbackEvent): Promise<void> => {
      this.feedbackMap.set(event.id, clone(event));
    },
    delete: async (id: string): Promise<void> => {
      this.feedbackMap.delete(id);
    },
    prune: async (options: { olderThanIso?: string; maxItems?: number }): Promise<number> => {
      let removed = 0;
      if (options.olderThanIso) {
        const cutoff = Date.parse(options.olderThanIso);
        for (const [id, item] of this.feedbackMap.entries()) {
          if (Date.parse(item.createdAt) < cutoff) {
            this.feedbackMap.delete(id);
            removed++;
          }
        }
      }
      if (options.maxItems !== undefined && this.feedbackMap.size > options.maxItems) {
        const sorted = Array.from(this.feedbackMap.values()).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        );
        const toDrop = sorted.slice(options.maxItems);
        for (const item of toDrop) {
          this.feedbackMap.delete(item.id);
          removed++;
        }
      }
      return removed;
    },
    clear: async (): Promise<void> => {
      this.feedbackMap.clear();
    },
  };

  public readonly suggestions = {
    list: async (): Promise<RuleSuggestion[]> =>
      Array.from(this.suggestionsMap.values())
        .map(clone)
        .sort((a, b) => b.confidence - a.confidence || b.createdAt.localeCompare(a.createdAt)),
    get: async (id: string): Promise<RuleSuggestion | null> => {
      const suggestion = this.suggestionsMap.get(id);
      return suggestion ? clone(suggestion) : null;
    },
    save: async (suggestion: RuleSuggestion): Promise<void> => {
      this.suggestionsMap.set(suggestion.id, clone(suggestion));
    },
    saveMany: async (suggestions: readonly RuleSuggestion[]): Promise<void> => {
      for (const suggestion of suggestions) {
        this.suggestionsMap.set(suggestion.id, clone(suggestion));
      }
    },
    delete: async (id: string): Promise<void> => {
      this.suggestionsMap.delete(id);
    },
    clear: async (): Promise<void> => {
      this.suggestionsMap.clear();
    },
  };

  public readonly interests = {
    get: async (): Promise<InterestProfile> => clone(this.interestProfile),
    save: async (profile: InterestProfile): Promise<void> => {
      this.interestProfile = clone(profile);
    },
    clear: async (): Promise<void> => {
      this.interestProfile = createDefaultInterestProfile();
    },
  };

  public readonly settings = {
    get: async (): Promise<AppSettings> => clone(this.appSettings),
    save: async (settings: AppSettings): Promise<void> => {
      this.appSettings = clone(settings);
    },
    reset: async (): Promise<AppSettings> => {
      this.appSettings = createDefaultSettings();
      return clone(this.appSettings);
    },
  };

  public readonly classificationCache = {
    get: async (key: string): Promise<CachedClassification | null> => {
      const entry = this.cacheMap.get(key);
      if (!entry) {
        return null;
      }
      if (Date.parse(entry.expiresAt) <= Date.now()) {
        this.cacheMap.delete(key);
        return null;
      }
      return clone(entry);
    },
    put: async (entry: CachedClassification): Promise<void> => {
      this.cacheMap.set(entry.key, clone(entry));
    },
    pruneExpired: async (nowIso = new Date().toISOString()): Promise<number> => {
      const nowMs = Date.parse(nowIso);
      let removed = 0;
      for (const [key, entry] of this.cacheMap.entries()) {
        if (Date.parse(entry.expiresAt) <= nowMs) {
          this.cacheMap.delete(key);
          removed++;
        }
      }
      return removed;
    },
    clear: async (): Promise<void> => {
      this.cacheMap.clear();
    },
  };

  public readonly syncMetadata = {
    get: async (): Promise<SyncMetadata> => clone(this.syncMeta),
    save: async (metadata: SyncMetadata): Promise<void> => {
      this.syncMeta = clone(metadata);
    },
  };

  public async clearAll(): Promise<void> {
    this.rulesMap.clear();
    this.feedbackMap.clear();
    this.suggestionsMap.clear();
    this.cacheMap.clear();
    this.interestProfile = createDefaultInterestProfile();
    this.appSettings = createDefaultSettings();
  }

  public async close(): Promise<void> {
    // No external handles to release.
  }
}
