import type {
  AppSettings,
  ContentItem,
  FeedbackEvent,
  FilterRule,
  InterestProfile,
  Platform,
  RuleSuggestion,
  SyncMetadata,
  SyncPayloadV1,
} from "@curate/domain";

export interface HiddenItemSummary {
  contentId: string;
  platform: Platform;
  title: string;
  source?: string;
  url: string;
  reason: string;
  matchedRules: string[];
  hiddenAt: string;
}

export interface TabStatusResponse {
  platform: Platform | null;
  active: boolean;
  evaluatedCount: number;
  hiddenItems: HiddenItemSummary[];
}

export interface CurateStateSnapshot {
  version: string;
  engineMode: "rule-based" | "hybrid-experimental";
  settings: AppSettings;
  rules: FilterRule[];
  interests: InterestProfile;
  feedback: FeedbackEvent[];
  suggestions: RuleSuggestion[];
  syncMetadata: SyncMetadata;
}

export interface SuggestionApprovalEdits {
  value?: string;
  type?: FilterRule["type"];
  platforms?: Platform[];
  priority?: FilterRule["priority"];
}

export type ExtensionRequest =
  | { type: "PING" }
  | { type: "GET_STATE" }
  | { type: "UPDATE_SETTINGS"; payload: Partial<AppSettings> }
  | { type: "UPSERT_RULE"; payload: FilterRule }
  | { type: "DELETE_RULE"; payload: { id: string } }
  | { type: "UPDATE_INTERESTS"; payload: InterestProfile }
  | { type: "EVALUATE_CONTENT"; payload: { item: ContentItem } }
  | { type: "EVALUATE_BATCH"; payload: { items: ContentItem[] } }
  | { type: "RECORD_FEEDBACK"; payload: FeedbackEvent }
  | { type: "DELETE_FEEDBACK"; payload: { id: string } }
  | { type: "GENERATE_SUGGESTIONS" }
  | {
      type: "APPROVE_SUGGESTION";
      payload: { id: string; edits?: SuggestionApprovalEdits };
    }
  | { type: "REJECT_SUGGESTION"; payload: { id: string } }
  | { type: "REVERT_SUGGESTION"; payload: { id: string } }
  | { type: "EXPORT_DATA" }
  | { type: "IMPORT_DATA"; payload: SyncPayloadV1 }
  | { type: "CLEAR_DATA"; payload: { scope: "feedback" | "cache" | "all" } }
  | { type: "GET_DIAGNOSTICS" };

export type ContentScriptRequest =
  | { type: "GET_TAB_STATUS" }
  | { type: "RESTORE_ITEM"; payload: { contentId: string } }
  | { type: "REFRESH_FILTERING" };

export interface DiagnosticsSnapshot {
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

export type ExtensionResponse<T = unknown> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

const ALLOWED_LOCAL_ORIGINS = [/^http:\/\/localhost(?::\d+)?$/, /^http:\/\/127\.0\.0\.1(?::\d+)?$/];

/**
 * Validates that an external dashboard message originates from an explicitly allowed origin.
 */
export function isAllowedDashboardOrigin(origin: string | undefined): boolean {
  if (!origin) {
    return false;
  }
  return ALLOWED_LOCAL_ORIGINS.some((pattern) => pattern.test(origin));
}
