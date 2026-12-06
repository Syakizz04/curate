import type {
  AppSettings,
  FeedbackEvent,
  FilterRule,
  InterestProfile,
  RuleSuggestion,
  SyncMetadata,
} from "@curate/domain";

export const STORE_NAMES = [
  "rules",
  "feedback",
  "suggestions",
  "interests",
  "settings",
  "classification_cache",
  "sync_metadata",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export interface CachedClassification {
  key: string;
  contentId: string;
  modelId: string;
  label: "wanted" | "unwanted" | "neutral";
  score: number;
  createdAt: string;
  expiresAt: string;
}

export interface RulesRepository {
  list(): Promise<FilterRule[]>;
  get(id: string): Promise<FilterRule | null>;
  save(rule: FilterRule): Promise<void>;
  saveMany(rules: readonly FilterRule[]): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface FeedbackRepository {
  list(): Promise<FeedbackEvent[]>;
  add(event: FeedbackEvent): Promise<void>;
  delete(id: string): Promise<void>;
  prune(options: { olderThanIso?: string; maxItems?: number }): Promise<number>;
  clear(): Promise<void>;
}

export interface SuggestionsRepository {
  list(): Promise<RuleSuggestion[]>;
  get(id: string): Promise<RuleSuggestion | null>;
  save(suggestion: RuleSuggestion): Promise<void>;
  saveMany(suggestions: readonly RuleSuggestion[]): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface InterestsRepository {
  get(): Promise<InterestProfile>;
  save(profile: InterestProfile): Promise<void>;
  clear(): Promise<void>;
}

export interface SettingsRepository {
  get(): Promise<AppSettings>;
  save(settings: AppSettings): Promise<void>;
  reset(): Promise<AppSettings>;
}

export interface ClassificationCacheRepository {
  get(key: string): Promise<CachedClassification | null>;
  put(entry: CachedClassification): Promise<void>;
  pruneExpired(nowIso?: string): Promise<number>;
  clear(): Promise<void>;
}

export interface SyncMetadataRepository {
  get(): Promise<SyncMetadata>;
  save(metadata: SyncMetadata): Promise<void>;
}

export interface CurateStorage {
  rules: RulesRepository;
  feedback: FeedbackRepository;
  suggestions: SuggestionsRepository;
  interests: InterestsRepository;
  settings: SettingsRepository;
  classificationCache: ClassificationCacheRepository;
  syncMetadata: SyncMetadataRepository;
  clearAll(): Promise<void>;
  close(): Promise<void>;
}
