import type { AppSettings, InterestProfile } from "../interests/index.js";
import type { FilterRule } from "../rules/index.js";
import type { RuleSuggestion } from "../suggestions/index.js";

export const SYNC_SCHEMA_VERSION = 1 as const;

export interface SyncConflictMetadata {
  deviceId: string;
  revision: number;
  updatedAt: string;
}

export interface SyncPayloadV1 {
  version: typeof SYNC_SCHEMA_VERSION;
  exportedAt: string;
  metadata: SyncConflictMetadata;
  rules: FilterRule[];
  interests: InterestProfile;
  settings: AppSettings;
  approvedSuggestions: RuleSuggestion[];
}

export interface SyncMetadata {
  deviceId: string;
  revision: number;
  syncEnabled: boolean;
  lastSyncedAt?: string;
  lastExportedAt?: string;
  updatedAt: string;
}
