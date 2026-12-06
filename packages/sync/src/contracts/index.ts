import {
  SYNC_SCHEMA_VERSION,
  type FilterRule,
  type RuleSuggestion,
  type SyncPayloadV1,
} from "@curate/domain";

export const ENCRYPTED_ENVELOPE_VERSION = 1 as const;

export interface EncryptedSyncEnvelopeV1 {
  envelopeVersion: typeof ENCRYPTED_ENVELOPE_VERSION;
  payloadVersion: typeof SYNC_SCHEMA_VERSION;
  algorithm: "AES-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  createdAt: string;
}

export interface SyncClient {
  readonly providerName: string;
  isAvailable(): boolean;
  push(envelope: EncryptedSyncEnvelopeV1): Promise<{ revision: number; syncedAt: string }>;
  pull(): Promise<EncryptedSyncEnvelopeV1 | null>;
}

/**
 * Deterministic Last-Write-Wins (LWW) merge for two SyncPayloadV1 snapshots.
 * Uses stable item IDs and ISO `updatedAt` timestamps so offline devices converge cleanly.
 */
export function mergeSyncPayloads(local: SyncPayloadV1, remote: SyncPayloadV1): SyncPayloadV1 {
  const mergedRules = new Map<string, FilterRule>();
  for (const rule of local.rules) {
    mergedRules.set(rule.id, rule);
  }
  for (const rule of remote.rules) {
    const existing = mergedRules.get(rule.id);
    if (!existing || rule.updatedAt > existing.updatedAt) {
      mergedRules.set(rule.id, rule);
    }
  }

  const mergedApproved = new Map<string, RuleSuggestion>();
  for (const s of local.approvedSuggestions) {
    mergedApproved.set(s.id, s);
  }
  for (const s of remote.approvedSuggestions) {
    const existing = mergedApproved.get(s.id);
    const remoteTime = s.updatedAt ?? s.createdAt;
    const localTime = existing ? (existing.updatedAt ?? existing.createdAt) : "";
    if (!existing || remoteTime > localTime) {
      mergedApproved.set(s.id, s);
    }
  }

  const newerInterests =
    remote.interests.updatedAt > local.interests.updatedAt ? remote.interests : local.interests;
  const newerSettings =
    remote.settings.updatedAt > local.settings.updatedAt ? remote.settings : local.settings;

  const updatedAt =
    remote.metadata.updatedAt > local.metadata.updatedAt
      ? remote.metadata.updatedAt
      : local.metadata.updatedAt;

  return {
    version: SYNC_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    metadata: {
      deviceId: local.metadata.deviceId,
      revision: Math.max(local.metadata.revision, remote.metadata.revision) + 1,
      updatedAt,
    },
    rules: Array.from(mergedRules.values()).sort((a, b) => a.id.localeCompare(b.id)),
    interests: newerInterests,
    settings: newerSettings,
    approvedSuggestions: Array.from(mergedApproved.values()).sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  };
}
