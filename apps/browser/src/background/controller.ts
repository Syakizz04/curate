import { createFilteringEngine, normalizeRule } from "@curate/core";
import {
  SYNC_SCHEMA_VERSION,
  type AppSettings,
  type ContentItem,
  type FeedbackEvent,
  type FilterDecision,
  type FilteringEngine,
  type FilterRule,
  type RuleSuggestion,
  type SyncPayloadV1,
} from "@curate/domain";
import {
  approveSuggestion,
  extractBackgroundPatternKeys,
  generateRankedSuggestions,
  rejectSuggestion,
  revertApprovedSuggestion,
  type BackgroundTermStats,
} from "@curate/learning";
import { CurateError, noopLogger, type Logger } from "@curate/shared";
import type { CurateStorage } from "@curate/storage";
import {
  isAllowedDashboardOrigin,
  type CurateStateSnapshot,
  type DiagnosticsSnapshot,
  type ExtensionRequest,
  type ExtensionResponse,
  type SuggestionApprovalEdits,
} from "../messaging/index.js";

export interface SuggestionHooks {
  generateSuggestions(input: {
    feedback: readonly FeedbackEvent[];
    rules: readonly FilterRule[];
    existingSuggestions: readonly RuleSuggestion[];
    interests: readonly string[];
    backgroundStats?: BackgroundTermStats;
  }): RuleSuggestion[];
  approveSuggestion(
    suggestion: RuleSuggestion,
    activeRules: readonly FilterRule[],
    edits?: SuggestionApprovalEdits,
  ): { suggestion: RuleSuggestion; rule: FilterRule };
  rejectSuggestion(suggestion: RuleSuggestion): RuleSuggestion;
  revertSuggestion(
    suggestion: RuleSuggestion,
    activeRules: readonly FilterRule[],
  ): { suggestion: RuleSuggestion; removedRuleId: string | null };
}

export interface BackgroundControllerOptions {
  storage: CurateStorage;
  engine?: FilteringEngine;
  logger?: Logger;
  extensionVersion?: string;
  storageBackend?: "indexeddb" | "memory";
  suggestionHooks?: SuggestionHooks;
  now?: () => string;
}

export class BackgroundController {
  private readonly storage: CurateStorage;
  private readonly engine: FilteringEngine;
  private readonly logger: Logger;
  private readonly extensionVersion: string;
  private readonly storageBackend: "indexeddb" | "memory";
  private readonly suggestionHooks: SuggestionHooks | undefined;
  private readonly now: () => string;
  private lastError: string | null = null;
  private readonly observedContentIds = new Set<string>();
  private backgroundDocCount = 0;
  private readonly backgroundPatternCounts = new Map<string, number>();

  constructor(options: BackgroundControllerOptions) {
    this.storage = options.storage;
    this.engine = options.engine ?? createFilteringEngine();
    this.logger = options.logger ?? noopLogger;
    this.extensionVersion = options.extensionVersion ?? "0.1.0";
    this.storageBackend = options.storageBackend ?? "indexeddb";
    this.now = options.now ?? (() => new Date().toISOString());
    this.suggestionHooks = options.suggestionHooks ?? {
      generateSuggestions: (input) =>
        generateRankedSuggestions({
          feedback: input.feedback,
          rules: input.rules,
          existingSuggestions: input.existingSuggestions,
          interests: input.interests,
          ...(input.backgroundStats ? { backgroundStats: input.backgroundStats } : {}),
          now: this.now,
        }),
      approveSuggestion: (suggestion, activeRules, edits) =>
        approveSuggestion(suggestion, activeRules, edits, this.now()),
      rejectSuggestion: (suggestion) => rejectSuggestion(suggestion, this.now()),
      revertSuggestion: (suggestion, activeRules) =>
        revertApprovedSuggestion(suggestion, activeRules, this.now()),
    };
  }

  public async handleExternalMessage(
    request: ExtensionRequest,
    senderOrigin: string | undefined,
  ): Promise<ExtensionResponse> {
    if (!isAllowedDashboardOrigin(senderOrigin)) {
      this.logger.warn("Blocked external message from untrusted origin", { senderOrigin });
      return {
        ok: false,
        error: {
          code: "FORBIDDEN_ORIGIN",
          message: `Origin "${senderOrigin ?? "unknown"}" is not permitted to access Curate.`,
        },
      };
    }

    return this.handleMessage(request);
  }

  public async handleMessage(request: ExtensionRequest): Promise<ExtensionResponse> {
    try {
      switch (request.type) {
        case "PING":
          return {
            ok: true,
            data: {
              pong: true,
              version: this.extensionVersion,
              timestamp: this.now(),
            },
          };

        case "GET_STATE":
          return { ok: true, data: await this.getStateSnapshot() };

        case "UPDATE_SETTINGS": {
          const current = await this.storage.settings.get();
          const next: AppSettings = {
            ...current,
            ...request.payload,
            platforms: {
              ...current.platforms,
              ...(request.payload.platforms ?? {}),
            },
            retention: {
              ...current.retention,
              ...(request.payload.retention ?? {}),
            },
            ai: {
              ...current.ai,
              ...(request.payload.ai ?? {}),
            },
            updatedAt: this.now(),
          };
          await this.storage.settings.save(next);
          await this.bumpSyncRevision();
          return { ok: true, data: next };
        }

        case "UPSERT_RULE": {
          const normalized = normalizeRule({
            ...request.payload,
            updatedAt: this.now(),
          });
          await this.storage.rules.save(normalized);
          await this.bumpSyncRevision();
          return { ok: true, data: normalized };
        }

        case "DELETE_RULE": {
          await this.storage.rules.delete(request.payload.id);
          await this.bumpSyncRevision();
          return { ok: true, data: { deletedId: request.payload.id } };
        }

        case "UPDATE_INTERESTS": {
          const profile = {
            ...request.payload,
            updatedAt: this.now(),
          };
          await this.storage.interests.save(profile);
          await this.bumpSyncRevision();
          return { ok: true, data: profile };
        }

        case "EVALUATE_CONTENT": {
          const decision = await this.evaluateItem(request.payload.item);
          return { ok: true, data: decision };
        }

        case "EVALUATE_BATCH": {
          const decisions = await this.evaluateItems(request.payload.items);
          return { ok: true, data: decisions };
        }

        case "RECORD_FEEDBACK": {
          const sanitized: FeedbackEvent = {
            id: request.payload.id,
            contentId: request.payload.contentId,
            platform: request.payload.platform,
            action: request.payload.action,
            ...(request.payload.title !== undefined
              ? { title: request.payload.title.slice(0, 240) }
              : {}),
            ...(request.payload.description !== undefined
              ? { description: request.payload.description.slice(0, 400) }
              : {}),
            ...(request.payload.source !== undefined
              ? { source: request.payload.source.slice(0, 120) }
              : {}),
            ...(request.payload.matchedRules !== undefined
              ? { matchedRules: request.payload.matchedRules }
              : {}),
            createdAt: request.payload.createdAt || this.now(),
          };
          await this.storage.feedback.add(sanitized);

          const settings = await this.storage.settings.get();
          const nowMs = Date.parse(this.now());
          const cutoffMs = nowMs - settings.retention.feedbackRetentionDays * 24 * 60 * 60 * 1000;
          await this.storage.feedback.prune({
            olderThanIso: new Date(cutoffMs).toISOString(),
            maxItems: settings.retention.maxFeedbackItems,
          });

          // Automatically refresh pending suggestions so users can go straight to dismissing
          // on websites without setting up rules first. Active rules are never modified silently.
          await this.refreshPendingSuggestions();

          return { ok: true, data: sanitized };
        }

        case "DELETE_FEEDBACK": {
          await this.storage.feedback.delete(request.payload.id);
          await this.refreshPendingSuggestions();
          return { ok: true, data: { deletedId: request.payload.id } };
        }

        case "GENERATE_SUGGESTIONS": {
          return { ok: true, data: await this.refreshPendingSuggestions() };
        }

        case "APPROVE_SUGGESTION": {
          if (!this.suggestionHooks) {
            throw new CurateError("Suggestion approval is not configured.", {
              code: "INTERNAL_ERROR",
            });
          }
          const suggestion = await this.storage.suggestions.get(request.payload.id);
          if (!suggestion) {
            throw new CurateError(`Suggestion "${request.payload.id}" was not found.`, {
              code: "NOT_FOUND",
            });
          }
          const activeRules = await this.storage.rules.list();
          const { suggestion: approved, rule } = this.suggestionHooks.approveSuggestion(
            suggestion,
            activeRules,
            request.payload.edits,
          );
          await this.storage.rules.save(rule);
          await this.storage.suggestions.save(approved);
          await this.bumpSyncRevision();
          return { ok: true, data: { suggestion: approved, rule } };
        }

        case "REJECT_SUGGESTION": {
          if (!this.suggestionHooks) {
            throw new CurateError("Suggestion rejection is not configured.", {
              code: "INTERNAL_ERROR",
            });
          }
          const suggestion = await this.storage.suggestions.get(request.payload.id);
          if (!suggestion) {
            throw new CurateError(`Suggestion "${request.payload.id}" was not found.`, {
              code: "NOT_FOUND",
            });
          }
          const rejected = this.suggestionHooks.rejectSuggestion(suggestion);
          await this.storage.suggestions.save(rejected);
          return { ok: true, data: rejected };
        }

        case "REVERT_SUGGESTION": {
          if (!this.suggestionHooks) {
            throw new CurateError("Suggestion reversal is not configured.", {
              code: "INTERNAL_ERROR",
            });
          }
          const suggestion = await this.storage.suggestions.get(request.payload.id);
          if (!suggestion) {
            throw new CurateError(`Suggestion "${request.payload.id}" was not found.`, {
              code: "NOT_FOUND",
            });
          }
          const activeRules = await this.storage.rules.list();
          const { suggestion: reverted, removedRuleId } = this.suggestionHooks.revertSuggestion(
            suggestion,
            activeRules,
          );
          if (removedRuleId) {
            await this.storage.rules.delete(removedRuleId);
          }
          await this.storage.suggestions.save(reverted);
          await this.bumpSyncRevision();
          return { ok: true, data: { suggestion: reverted, removedRuleId } };
        }

        case "EXPORT_DATA": {
          const [rules, interests, settings, suggestions, syncMeta] = await Promise.all([
            this.storage.rules.list(),
            this.storage.interests.get(),
            this.storage.settings.get(),
            this.storage.suggestions.list(),
            this.storage.syncMetadata.get(),
          ]);

          const exportedAt = this.now();
          const payload: SyncPayloadV1 = {
            version: SYNC_SCHEMA_VERSION,
            exportedAt,
            metadata: {
              deviceId: syncMeta.deviceId,
              revision: syncMeta.revision,
              updatedAt: syncMeta.updatedAt,
            },
            rules,
            interests,
            settings,
            approvedSuggestions: suggestions.filter((s) => s.status === "approved"),
          };

          await this.storage.syncMetadata.save({
            ...syncMeta,
            lastExportedAt: exportedAt,
            updatedAt: exportedAt,
          });

          return { ok: true, data: payload };
        }

        case "IMPORT_DATA": {
          const payload = request.payload;
          if (payload.version !== SYNC_SCHEMA_VERSION) {
            throw new CurateError(`Unsupported sync payload version: ${String(payload.version)}`, {
              code: "VALIDATION_ERROR",
            });
          }

          await this.storage.rules.clear();
          await this.storage.rules.saveMany(
            payload.rules.map((rule) => normalizeRule({ ...rule })),
          );
          await this.storage.interests.save(payload.interests);
          await this.storage.settings.save({
            ...payload.settings,
            updatedAt: this.now(),
          });
          if (payload.approvedSuggestions.length > 0) {
            await this.storage.suggestions.saveMany(payload.approvedSuggestions);
          }
          await this.bumpSyncRevision();

          return { ok: true, data: await this.getStateSnapshot() };
        }

        case "CLEAR_DATA": {
          if (request.payload.scope === "feedback") {
            await this.storage.feedback.clear();
          } else if (request.payload.scope === "cache") {
            await this.storage.classificationCache.clear();
          } else {
            await this.storage.clearAll();
          }
          return { ok: true, data: { cleared: request.payload.scope } };
        }

        case "GET_DIAGNOSTICS": {
          const [rules, feedback, suggestions, settings] = await Promise.all([
            this.storage.rules.list(),
            this.storage.feedback.list(),
            this.storage.suggestions.list(),
            this.storage.settings.get(),
          ]);
          const diagnostics: DiagnosticsSnapshot = {
            extensionVersion: this.extensionVersion,
            engineMode: settings.ai.experimentalEnabled ? "hybrid-experimental" : "rule-based",
            storageBackend: this.storageBackend,
            rulesCount: rules.length,
            enabledRulesCount: rules.filter((r) => r.enabled).length,
            feedbackCount: feedback.length,
            pendingSuggestionsCount: suggestions.filter((s) => s.status === "pending").length,
            lastError: this.lastError,
            checkedAt: this.now(),
          };
          return { ok: true, data: diagnostics };
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown background error";
      const code = error instanceof CurateError ? error.code : "INTERNAL_ERROR";
      this.lastError = `${code}: ${message}`;
      this.logger.error("Background request failed", { requestType: request.type, code, message });
      return {
        ok: false,
        error: { code, message },
      };
    }
  }

  private observeItemForBackgroundStats(item: ContentItem): void {
    if (this.observedContentIds.has(item.id)) {
      return;
    }
    this.observedContentIds.add(item.id);
    if (this.observedContentIds.size > 2000) {
      const oldest = this.observedContentIds.values().next().value;
      if (oldest !== undefined) {
        this.observedContentIds.delete(oldest);
      }
    }

    this.backgroundDocCount += 1;
    const keys = extractBackgroundPatternKeys(item);
    for (const key of keys) {
      if (this.backgroundPatternCounts.size >= 3000 && !this.backgroundPatternCounts.has(key)) {
        continue;
      }
      this.backgroundPatternCounts.set(key, (this.backgroundPatternCounts.get(key) ?? 0) + 1);
    }
  }

  private getBackgroundStats(): BackgroundTermStats {
    const patternDocCounts: Record<string, number> = {};
    for (const [key, count] of this.backgroundPatternCounts.entries()) {
      patternDocCounts[key] = count;
    }
    return {
      totalDocuments: this.backgroundDocCount,
      patternDocCounts,
    };
  }

  private async evaluateItem(item: ContentItem): Promise<FilterDecision> {
    this.observeItemForBackgroundStats(item);
    const [settings, rules] = await Promise.all([
      this.storage.settings.get(),
      this.storage.rules.list(),
    ]);

    if (!settings.enabled) {
      return {
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Filtering is paused globally.",
      };
    }

    if (!settings.platforms[item.platform]?.enabled) {
      return {
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: `Filtering is disabled for ${item.platform}.`,
      };
    }

    return this.engine.evaluate(item, rules);
  }

  private async evaluateItems(items: readonly ContentItem[]): Promise<FilterDecision[]> {
    for (const item of items) {
      this.observeItemForBackgroundStats(item);
    }
    const [settings, rules] = await Promise.all([
      this.storage.settings.get(),
      this.storage.rules.list(),
    ]);

    if (!settings.enabled) {
      return items.map((item) => ({
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Filtering is paused globally.",
      }));
    }

    return items.map((item) => {
      if (!settings.platforms[item.platform]?.enabled) {
        return {
          contentId: item.id,
          action: "show",
          matchedRules: [],
          reason: `Filtering is disabled for ${item.platform}.`,
        };
      }
      return this.engine.evaluate(item, rules);
    });
  }

  private async getStateSnapshot(): Promise<CurateStateSnapshot> {
    const [settings, rules, interests, feedback, suggestions, syncMetadata] = await Promise.all([
      this.storage.settings.get(),
      this.storage.rules.list(),
      this.storage.interests.get(),
      this.storage.feedback.list(),
      this.storage.suggestions.list(),
      this.storage.syncMetadata.get(),
    ]);

    return {
      version: this.extensionVersion,
      engineMode: settings.ai.experimentalEnabled ? "hybrid-experimental" : "rule-based",
      settings,
      rules,
      interests,
      feedback,
      suggestions,
      syncMetadata,
    };
  }

  private async refreshPendingSuggestions(): Promise<RuleSuggestion[]> {
    if (!this.suggestionHooks) {
      return this.storage.suggestions.list();
    }

    const [feedback, rules, existingSuggestions, interests] = await Promise.all([
      this.storage.feedback.list(),
      this.storage.rules.list(),
      this.storage.suggestions.list(),
      this.storage.interests.get(),
    ]);

    const updatedPending = this.suggestionHooks.generateSuggestions({
      feedback,
      rules,
      existingSuggestions,
      interests: interests.interests.map((item) => item.label),
      backgroundStats: this.getBackgroundStats(),
    });

    const nextPendingIds = new Set(updatedPending.map((s) => s.id));
    for (const existing of existingSuggestions) {
      if (existing.status === "pending" && !nextPendingIds.has(existing.id)) {
        await this.storage.suggestions.delete(existing.id);
      }
    }

    if (updatedPending.length > 0) {
      await this.storage.suggestions.saveMany(updatedPending);
    }

    return this.storage.suggestions.list();
  }

  private async bumpSyncRevision(): Promise<void> {
    const current = await this.storage.syncMetadata.get();
    await this.storage.syncMetadata.save({
      ...current,
      revision: current.revision + 1,
      updatedAt: this.now(),
    });
  }
}
