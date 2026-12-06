import { createFilteringEngine, normalizeRule } from "@curate/core";
import {
  SYNC_SCHEMA_VERSION,
  type AppSettings,
  type FeedbackEvent,
  type FilterRule,
  type InterestProfile,
  type Platform,
  type RuleSuggestion,
  type SyncMetadata,
  type SyncPayloadV1,
} from "@curate/domain";
import {
  approveSuggestion,
  generateRankedSuggestions,
  rejectSuggestion,
  revertApprovedSuggestion,
} from "@curate/learning";
import { IndexedDbStorage, MemoryStorage, type CurateStorage } from "@curate/storage";

export type ConnectionMode = "extension" | "local-fallback";

export interface DashboardState {
  version: string;
  engineMode: "rule-based" | "hybrid-experimental";
  settings: AppSettings;
  rules: FilterRule[];
  interests: InterestProfile;
  feedback: FeedbackEvent[];
  suggestions: RuleSuggestion[];
  syncMetadata: SyncMetadata;
}

export interface DiagnosticsInfo {
  extensionVersion: string;
  engineMode: "rule-based" | "hybrid-experimental";
  storageBackend: "indexeddb" | "memory";
  rulesCount: number;
  enabledRulesCount: number;
  feedbackCount: number;
  pendingSuggestionsCount: number;
  lastError: string | null;
  checkedAt: string;
}

export interface SuggestionApprovalEdits {
  value?: string;
  type?: FilterRule["type"];
  platforms?: Platform[];
  priority?: FilterRule["priority"];
}

export interface ConnectionStatus {
  mode: ConnectionMode;
  extensionId: string | null;
  message: string;
}

interface ExtensionResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface ChromeRuntimeLike {
  sendMessage?: (
    extensionId: string,
    message: unknown,
    callback: (response?: ExtensionResponse) => void,
  ) => void;
  lastError?: { message?: string };
}

const EXTENSION_ID_STORAGE_KEY = "curate_dashboard_extension_id";

function getChromeRuntime(): ChromeRuntimeLike | null {
  const maybeChrome = (globalThis as { chrome?: { runtime?: ChromeRuntimeLike } }).chrome;
  return maybeChrome?.runtime?.sendMessage ? maybeChrome.runtime : null;
}

export function resolveInitialExtensionId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("extensionId")?.trim();
  if (fromUrl) {
    try {
      window.localStorage.setItem(EXTENSION_ID_STORAGE_KEY, fromUrl);
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
    return fromUrl;
  }
  try {
    return window.localStorage.getItem(EXTENSION_ID_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistExtensionId(extensionId: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (extensionId && extensionId.trim()) {
      window.localStorage.setItem(EXTENSION_ID_STORAGE_KEY, extensionId.trim());
    } else {
      window.localStorage.removeItem(EXTENSION_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors.
  }
}

export interface LocalSuggestionProcessor {
  generate(input: {
    feedback: readonly FeedbackEvent[];
    rules: readonly FilterRule[];
    existingSuggestions: readonly RuleSuggestion[];
    interests: readonly string[];
  }): RuleSuggestion[];
  approve(
    suggestion: RuleSuggestion,
    activeRules: readonly FilterRule[],
    edits?: SuggestionApprovalEdits,
  ): { suggestion: RuleSuggestion; rule: FilterRule };
  reject(suggestion: RuleSuggestion): RuleSuggestion;
  revert(
    suggestion: RuleSuggestion,
    activeRules: readonly FilterRule[],
  ): { suggestion: RuleSuggestion; removedRuleId: string | null };
}

export class ExtensionDashboardClient {
  private extensionId: string | null;
  private mode: ConnectionMode = "local-fallback";
  private statusMessage = "Not connected to extension (running in local dashboard storage mode).";
  private readonly fallbackStorage: CurateStorage;
  private readonly suggestionProcessor: LocalSuggestionProcessor | undefined;
  public readonly engine = createFilteringEngine();

  constructor(
    options: {
      extensionId?: string | null;
      fallbackStorage?: CurateStorage;
      suggestionProcessor?: LocalSuggestionProcessor;
    } = {},
  ) {
    this.extensionId =
      options.extensionId !== undefined ? options.extensionId : resolveInitialExtensionId();
    this.suggestionProcessor = options.suggestionProcessor ?? {
      generate: (input) =>
        generateRankedSuggestions({
          feedback: input.feedback,
          rules: input.rules,
          existingSuggestions: input.existingSuggestions,
          interests: input.interests,
        }),
      approve: (suggestion, activeRules, edits) =>
        approveSuggestion(suggestion, activeRules, edits),
      reject: (suggestion) => rejectSuggestion(suggestion),
      revert: (suggestion, activeRules) => revertApprovedSuggestion(suggestion, activeRules),
    };

    if (options.fallbackStorage) {
      this.fallbackStorage = options.fallbackStorage;
    } else if (typeof globalThis.indexedDB !== "undefined") {
      this.fallbackStorage = new IndexedDbStorage({ dbName: "curate_dashboard_local" });
    } else {
      this.fallbackStorage = new MemoryStorage();
    }
  }

  public getConnectionStatus(): ConnectionStatus {
    return {
      mode: this.mode,
      extensionId: this.extensionId,
      message: this.statusMessage,
    };
  }

  public async connect(extensionId?: string | null): Promise<ConnectionStatus> {
    if (extensionId !== undefined) {
      this.extensionId = extensionId?.trim() || null;
      persistExtensionId(this.extensionId);
    }

    if (!this.extensionId) {
      this.mode = "local-fallback";
      this.statusMessage =
        "No extension ID configured. Using local browser storage until connected to Curate.";
      return this.getConnectionStatus();
    }

    const runtime = getChromeRuntime();
    if (!runtime?.sendMessage) {
      this.mode = "local-fallback";
      this.statusMessage =
        "Chrome extension messaging API unavailable in this browser. Running in local storage mode.";
      return this.getConnectionStatus();
    }

    const response = await this.sendExternal<{ pong: boolean; version: string }>({ type: "PING" });
    if (response.ok) {
      this.mode = "extension";
      this.statusMessage = `Connected to Curate extension v${response.data?.version ?? "0.1.0"}.`;
    } else {
      this.mode = "local-fallback";
      this.statusMessage = `Extension unreachable (${response.error?.message ?? "not installed"}). Running in local storage mode.`;
    }
    return this.getConnectionStatus();
  }

  public async getState(): Promise<DashboardState> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<DashboardState>({ type: "GET_STATE" });
      if (resp.ok && resp.data) {
        return resp.data;
      }
      this.mode = "local-fallback";
      this.statusMessage = "Lost connection to extension; switched to local storage mode.";
    }

    const [settings, rules, interests, feedback, suggestions, syncMetadata] = await Promise.all([
      this.fallbackStorage.settings.get(),
      this.fallbackStorage.rules.list(),
      this.fallbackStorage.interests.get(),
      this.fallbackStorage.feedback.list(),
      this.fallbackStorage.suggestions.list(),
      this.fallbackStorage.syncMetadata.get(),
    ]);

    return {
      version: "0.1.0",
      engineMode: settings.ai.experimentalEnabled ? "hybrid-experimental" : "rule-based",
      settings,
      rules,
      interests,
      feedback,
      suggestions,
      syncMetadata,
    };
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<AppSettings>({
        type: "UPDATE_SETTINGS",
        payload: patch,
      });
      if (resp.ok && resp.data) return resp.data;
    }

    const current = await this.fallbackStorage.settings.get();
    const next: AppSettings = {
      ...current,
      ...patch,
      platforms: { ...current.platforms, ...(patch.platforms ?? {}) },
      retention: { ...current.retention, ...(patch.retention ?? {}) },
      ai: { ...current.ai, ...(patch.ai ?? {}) },
      updatedAt: new Date().toISOString(),
    };
    await this.fallbackStorage.settings.save(next);
    return next;
  }

  public async upsertRule(rule: FilterRule): Promise<FilterRule> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<FilterRule>({ type: "UPSERT_RULE", payload: rule });
      if (resp.ok && resp.data) return resp.data;
    }
    const normalized = normalizeRule({ ...rule, updatedAt: new Date().toISOString() });
    await this.fallbackStorage.rules.save(normalized);
    return normalized;
  }

  public async deleteRule(id: string): Promise<void> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal({ type: "DELETE_RULE", payload: { id } });
      if (resp.ok) return;
    }
    await this.fallbackStorage.rules.delete(id);
  }

  public async updateInterests(profile: InterestProfile): Promise<InterestProfile> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<InterestProfile>({
        type: "UPDATE_INTERESTS",
        payload: profile,
      });
      if (resp.ok && resp.data) return resp.data;
    }
    const next = { ...profile, updatedAt: new Date().toISOString() };
    await this.fallbackStorage.interests.save(next);
    return next;
  }

  public async recordFeedback(event: FeedbackEvent): Promise<FeedbackEvent> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<FeedbackEvent>({
        type: "RECORD_FEEDBACK",
        payload: event,
      });
      if (resp.ok && resp.data) return resp.data;
    }
    await this.fallbackStorage.feedback.add(event);
    return event;
  }

  public async deleteFeedback(id: string): Promise<void> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal({ type: "DELETE_FEEDBACK", payload: { id } });
      if (resp.ok) return;
    }
    await this.fallbackStorage.feedback.delete(id);
  }

  public async generateSuggestions(): Promise<RuleSuggestion[]> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<RuleSuggestion[]>({ type: "GENERATE_SUGGESTIONS" });
      if (resp.ok && resp.data) return resp.data;
    }
    if (!this.suggestionProcessor) {
      return this.fallbackStorage.suggestions.list();
    }
    const [feedback, rules, existingSuggestions, interests] = await Promise.all([
      this.fallbackStorage.feedback.list(),
      this.fallbackStorage.rules.list(),
      this.fallbackStorage.suggestions.list(),
      this.fallbackStorage.interests.get(),
    ]);
    const generated = this.suggestionProcessor.generate({
      feedback,
      rules,
      existingSuggestions,
      interests: interests.interests.map((i) => i.label),
    });
    await this.fallbackStorage.suggestions.saveMany(generated);
    return this.fallbackStorage.suggestions.list();
  }

  public async approveSuggestion(
    id: string,
    edits?: SuggestionApprovalEdits,
  ): Promise<{ suggestion: RuleSuggestion; rule: FilterRule } | null> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<{ suggestion: RuleSuggestion; rule: FilterRule }>({
        type: "APPROVE_SUGGESTION",
        payload: { id, ...(edits ? { edits } : {}) },
      });
      if (resp.ok && resp.data) return resp.data;
    }
    if (!this.suggestionProcessor) {
      return null;
    }
    const suggestion = await this.fallbackStorage.suggestions.get(id);
    if (!suggestion) return null;
    const rules = await this.fallbackStorage.rules.list();
    const result = this.suggestionProcessor.approve(suggestion, rules, edits);
    await this.fallbackStorage.rules.save(result.rule);
    await this.fallbackStorage.suggestions.save(result.suggestion);
    return result;
  }

  public async rejectSuggestion(id: string): Promise<RuleSuggestion | null> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<RuleSuggestion>({
        type: "REJECT_SUGGESTION",
        payload: { id },
      });
      if (resp.ok && resp.data) return resp.data;
    }
    if (!this.suggestionProcessor) {
      return null;
    }
    const suggestion = await this.fallbackStorage.suggestions.get(id);
    if (!suggestion) return null;
    const rejected = this.suggestionProcessor.reject(suggestion);
    await this.fallbackStorage.suggestions.save(rejected);
    return rejected;
  }

  public async revertSuggestion(id: string): Promise<void> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal({ type: "REVERT_SUGGESTION", payload: { id } });
      if (resp.ok) return;
    }
    if (!this.suggestionProcessor) {
      return;
    }
    const suggestion = await this.fallbackStorage.suggestions.get(id);
    if (!suggestion) return;
    const rules = await this.fallbackStorage.rules.list();
    const { suggestion: reverted, removedRuleId } = this.suggestionProcessor.revert(
      suggestion,
      rules,
    );
    if (removedRuleId) {
      await this.fallbackStorage.rules.delete(removedRuleId);
    }
    await this.fallbackStorage.suggestions.save(reverted);
  }

  public async exportData(): Promise<SyncPayloadV1> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<SyncPayloadV1>({ type: "EXPORT_DATA" });
      if (resp.ok && resp.data) return resp.data;
    }
    const state = await this.getState();
    const exportedAt = new Date().toISOString();
    return {
      version: SYNC_SCHEMA_VERSION,
      exportedAt,
      metadata: {
        deviceId: state.syncMetadata.deviceId,
        revision: state.syncMetadata.revision,
        updatedAt: state.syncMetadata.updatedAt,
      },
      rules: state.rules,
      interests: state.interests,
      settings: state.settings,
      approvedSuggestions: state.suggestions.filter((s) => s.status === "approved"),
    };
  }

  public async importData(payload: SyncPayloadV1): Promise<DashboardState> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<DashboardState>({
        type: "IMPORT_DATA",
        payload,
      });
      if (resp.ok && resp.data) return resp.data;
    }
    await this.fallbackStorage.rules.clear();
    await this.fallbackStorage.rules.saveMany(payload.rules.map((r) => normalizeRule({ ...r })));
    await this.fallbackStorage.interests.save(payload.interests);
    await this.fallbackStorage.settings.save(payload.settings);
    if (payload.approvedSuggestions.length > 0) {
      await this.fallbackStorage.suggestions.saveMany(payload.approvedSuggestions);
    }
    return this.getState();
  }

  public async clearData(scope: "feedback" | "cache" | "all"): Promise<void> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal({ type: "CLEAR_DATA", payload: { scope } });
      if (resp.ok) return;
    }
    if (scope === "feedback") {
      await this.fallbackStorage.feedback.clear();
    } else if (scope === "cache") {
      await this.fallbackStorage.classificationCache.clear();
    } else {
      await this.fallbackStorage.clearAll();
    }
  }

  public async getDiagnostics(): Promise<DiagnosticsInfo> {
    if (this.mode === "extension") {
      const resp = await this.sendExternal<DiagnosticsInfo>({ type: "GET_DIAGNOSTICS" });
      if (resp.ok && resp.data) return resp.data;
    }
    const state = await this.getState();
    return {
      extensionVersion: state.version,
      engineMode: state.engineMode,
      storageBackend: typeof globalThis.indexedDB !== "undefined" ? "indexeddb" : "memory",
      rulesCount: state.rules.length,
      enabledRulesCount: state.rules.filter((r) => r.enabled).length,
      feedbackCount: state.feedback.length,
      pendingSuggestionsCount: state.suggestions.filter((s) => s.status === "pending").length,
      lastError: null,
      checkedAt: new Date().toISOString(),
    };
  }

  private sendExternal<T>(message: unknown): Promise<ExtensionResponse<T>> {
    const runtime = getChromeRuntime();
    if (!runtime?.sendMessage || !this.extensionId) {
      return Promise.resolve({
        ok: false,
        error: { code: "NO_EXTENSION", message: "Extension messaging unavailable." },
      });
    }

    return new Promise((resolve) => {
      runtime.sendMessage!(this.extensionId!, message, (response) => {
        if (runtime.lastError || !response) {
          resolve({
            ok: false,
            error: {
              code: "EXTENSION_UNREACHABLE",
              message: runtime.lastError?.message ?? "No response from extension.",
            },
          });
          return;
        }
        resolve(response as ExtensionResponse<T>);
      });
    });
  }
}
