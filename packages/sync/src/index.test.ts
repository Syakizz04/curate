import {
  SYNC_SCHEMA_VERSION,
  createDefaultInterestProfile,
  createDefaultSettings,
  type SyncPayloadV1,
} from "@curate/domain";
import { describe, expect, it } from "vitest";
import {
  LocalMemorySyncClient,
  decryptSyncPayload,
  encryptSyncPayload,
  mergeSyncPayloads,
} from "./index.js";

function makePayload(overrides: Partial<SyncPayloadV1> = {}): SyncPayloadV1 {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    version: SYNC_SCHEMA_VERSION,
    exportedAt: now,
    metadata: { deviceId: "dev-a", revision: 1, updatedAt: now },
    rules: [
      {
        id: "r1",
        type: "blocked_phrase",
        value: "celebrity gossip",
        platforms: ["reddit", "youtube"],
        enabled: true,
        origin: "manual",
        createdAt: now,
        updatedAt: now,
      },
    ],
    interests: createDefaultInterestProfile(now),
    settings: createDefaultSettings(now),
    approvedSuggestions: [],
    ...overrides,
  };
}

describe("@curate/sync E2E encryption and conflict merge", () => {
  it("encrypts and decrypts SyncPayloadV1 with AES-256-GCM and rejects wrong passphrases", async () => {
    const payload = makePayload();
    const envelope = await encryptSyncPayload(payload, "correct-horse-battery", 10_000);

    expect(envelope.algorithm).toBe("AES-GCM");
    expect(envelope.ciphertextBase64).not.toContain("celebrity gossip");

    const decrypted = await decryptSyncPayload(envelope, "correct-horse-battery");
    expect(decrypted.rules).toEqual(payload.rules);

    await expect(decryptSyncPayload(envelope, "wrong-passphrase-123")).rejects.toThrow(
      "Failed to decrypt sync payload",
    );

    // Tampered ciphertext must fail GCM authentication
    const tampered = {
      ...envelope,
      ciphertextBase64: `A${envelope.ciphertextBase64.slice(1)}`,
    };
    await expect(decryptSyncPayload(tampered, "correct-horse-battery")).rejects.toThrow();
  });

  it("merges offline payloads deterministically using LWW timestamps", async () => {
    const local = makePayload();
    const remote = makePayload({
      metadata: { deviceId: "dev-b", revision: 2, updatedAt: "2026-01-02T00:00:00.000Z" },
      rules: [
        {
          id: "r1",
          type: "blocked_phrase",
          value: "celebrity gossip",
          platforms: ["reddit", "youtube", "threads"],
          enabled: true,
          origin: "manual",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "r2",
          type: "blocked_source",
          value: "Clickbait Daily",
          platforms: ["youtube"],
          enabled: true,
          origin: "manual",
          createdAt: "2026-01-02T00:00:00.000Z",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
    });

    const merged = mergeSyncPayloads(local, remote);
    expect(merged.rules).toHaveLength(2);
    expect(merged.rules.find((r) => r.id === "r1")?.platforms).toEqual([
      "reddit",
      "youtube",
      "threads",
    ]);
    expect(merged.metadata.revision).toBe(3);

    const client = new LocalMemorySyncClient();
    const envelope = await encryptSyncPayload(merged, "strong-passphrase", 10_000);
    const pushRes = await client.push(envelope);
    expect(pushRes.revision).toBe(1);
    expect(await client.pull()).toEqual(envelope);
  });
});
