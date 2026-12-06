import type { EncryptedSyncEnvelopeV1, SyncClient } from "../contracts/index.js";

/**
 * Offline-first local sync client stub used until an optional cloud provider is added.
 * Stores only encrypted envelopes in memory for local verification and tests.
 */
export class LocalMemorySyncClient implements SyncClient {
  public readonly providerName = "local-offline";
  private latest: EncryptedSyncEnvelopeV1 | null = null;
  private revision = 0;

  public isAvailable(): boolean {
    return true;
  }

  public async push(
    envelope: EncryptedSyncEnvelopeV1,
  ): Promise<{ revision: number; syncedAt: string }> {
    this.latest = envelope;
    this.revision += 1;
    return {
      revision: this.revision,
      syncedAt: new Date().toISOString(),
    };
  }

  public async pull(): Promise<EncryptedSyncEnvelopeV1 | null> {
    return this.latest;
  }
}
