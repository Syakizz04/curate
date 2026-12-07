import type { AppSettings, SyncMetadata, SyncPayloadV1 } from "@curate/domain";
import { decryptSyncPayload, encryptSyncPayload, type EncryptedSyncEnvelopeV1 } from "@curate/sync";
import { useState } from "react";

interface DataSyncPageProps {
  settings: AppSettings;
  syncMetadata: SyncMetadata;
  onUpdateRetention: (patch: Partial<AppSettings["retention"]>) => Promise<void>;
  onExport: () => Promise<SyncPayloadV1>;
  onImport: (payload: SyncPayloadV1) => Promise<void>;
  onClear: (scope: "feedback" | "cache" | "all") => Promise<void>;
}

export function DataSyncPage({
  settings,
  syncMetadata,
  onUpdateRetention,
  onExport,
  onImport,
  onClear,
}: DataSyncPageProps) {
  const [jsonBuffer, setJsonBuffer] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [status, setStatus] = useState("");
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const handleExport = async () => {
    const payload = await onExport();
    setJsonBuffer(JSON.stringify(payload, null, 2));
    setStatus(
      `Exported versioned sync bundle v${payload.version} (${payload.rules.length} rules). Raw browsing history and feedback logs are excluded.`,
    );
  };

  const handleEncryptedExport = async () => {
    try {
      const payload = await onExport();
      const envelope = await encryptSyncPayload(payload, passphrase);
      setJsonBuffer(JSON.stringify(envelope, null, 2));
      setStatus(
        `Exported AES-256-GCM encrypted sync envelope (${payload.rules.length} rules). Safe for untrusted backup storage.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Encrypted export failed.");
    }
  };

  const handleImport = async () => {
    try {
      const parsed = JSON.parse(jsonBuffer) as SyncPayloadV1 | EncryptedSyncEnvelopeV1;
      const payload =
        "envelopeVersion" in parsed ? await decryptSyncPayload(parsed, passphrase) : parsed;
      await onImport(payload);
      setStatus(`Imported ${payload.rules.length} rules and settings cleanly.`);
    } catch (error) {
      setStatus(
        `Import failed: ${error instanceof Error ? error.message : "Invalid JSON payload."}`,
      );
    }
  };

  return (
    <>
      <section className="card">
        <div>
          <h2>Data Management &amp; Retention</h2>
          <p className="muted">
            Control how long local feedback records are kept and delete stored data at any time.
          </p>
        </div>

        <div className="grid-2">
          <label>
            Feedback retention (days)
            <input
              type="number"
              min={1}
              max={365}
              style={{ width: "100%", marginTop: 4 }}
              value={settings.retention.feedbackRetentionDays}
              onChange={(e) =>
                void onUpdateRetention({ feedbackRetentionDays: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Maximum stored feedback events
            <input
              type="number"
              min={50}
              max={10000}
              style={{ width: "100%", marginTop: 4 }}
              value={settings.retention.maxFeedbackItems}
              onChange={(e) => void onUpdateRetention({ maxFeedbackItems: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="row">
          <button type="button" className="btn secondary" onClick={() => void onClear("feedback")}>
            Clear Feedback History
          </button>
          <button type="button" className="btn secondary" onClick={() => void onClear("cache")}>
            Clear AI Cache
          </button>
          {confirmResetAll ? (
            <>
              <button
                type="button"
                className="btn danger confirming"
                onClick={async () => {
                  await onClear("all");
                  setConfirmResetAll(false);
                }}
              >
                ✕ Confirm Reset All Local Data
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setConfirmResetAll(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn danger" onClick={() => setConfirmResetAll(true)}>
              Reset All Local Data
            </button>
          )}
        </div>
      </section>

      <section className="card">
        <div>
          <h2>Sync &amp; Portable Configuration</h2>
          <p className="muted">
            Cloud synchronisation is optional and not yet connected to a remote provider. Only
            versioned interests, active rules, approved suggestions, and preferences are included in
            sync payloads—never raw browsing history.
          </p>
        </div>

        <div className="row">
          <span className="badge">Device ID: {syncMetadata.deviceId}</span>
          <span className="badge">Revision: {syncMetadata.revision}</span>
          <span className="badge">Cloud Sync: Offline-first (Local Export/Import)</span>
        </div>

        <div className="row">
          <input
            type="password"
            aria-label="Sync encryption passphrase"
            placeholder="Passphrase (min 8 chars for E2E encrypted export/import)"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            style={{ flex: 1, minWidth: 240 }}
          />
          <button type="button" className="btn" onClick={() => void handleEncryptedExport()}>
            Export Encrypted (AES-256-GCM)
          </button>
          <button type="button" className="btn secondary" onClick={() => void handleExport()}>
            Export Plain JSON
          </button>
          <button type="button" className="btn secondary" onClick={() => void handleImport()}>
            Import Below
          </button>
        </div>

        <textarea
          rows={10}
          aria-label="Configuration JSON payload"
          placeholder="Exported versioned configuration JSON appears here, or paste JSON to import..."
          value={jsonBuffer}
          onChange={(e) => setJsonBuffer(e.target.value)}
        />
        {status ? <p className="muted">{status}</p> : null}
      </section>
    </>
  );
}
