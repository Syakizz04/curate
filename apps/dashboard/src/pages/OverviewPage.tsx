import type { AppSettings, Platform } from "@curate/domain";
import type { ConnectionStatus, DashboardState, DiagnosticsInfo } from "../lib/extensionClient.js";

interface OverviewPageProps {
  state: DashboardState;
  connection: ConnectionStatus;
  diagnostics: DiagnosticsInfo | null;
  onToggleGlobal: (enabled: boolean) => Promise<void>;
  onNavigate: (tab: string) => void;
}

export function OverviewPage({
  state,
  connection,
  diagnostics,
  onToggleGlobal,
  onNavigate,
}: OverviewPageProps) {
  const activeRules = state.rules.filter((r) => r.enabled).length;
  const pendingSuggestions = state.suggestions.filter((s) => s.status === "pending").length;
  const enabledPlatforms = (Object.keys(state.settings.platforms) as Platform[]).filter(
    (p) => state.settings.platforms[p].enabled,
  );

  const settings: AppSettings = state.settings;

  return (
    <>
      <section className="card">
        <div className="between">
          <div>
            <h2>Overview</h2>
            <p className="muted">
              Local-first, deterministic content filtering across Reddit, YouTube, and Threads.
            </p>
          </div>
          <label className="row">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => void onToggleGlobal(e.target.checked)}
            />
            <strong>{settings.enabled ? "Filtering Active" : "Filtering Paused"}</strong>
          </label>
        </div>

        <div className="grid-4">
          <div className="kpi">
            <div className="label">Active Rules</div>
            <div className="value">{activeRules}</div>
          </div>
          <div className="kpi">
            <div className="label">Interests</div>
            <div className="value">{state.interests.interests.length}</div>
          </div>
          <div className="kpi">
            <div className="label">Feedback Events</div>
            <div className="value">{state.feedback.length}</div>
          </div>
          <div className="kpi">
            <div className="label">Pending Suggestions</div>
            <div className="value">{pendingSuggestions}</div>
          </div>
        </div>
      </section>

      <section className="grid-2">
        <div className="card">
          <h3>Runtime Status</h3>
          <p className="muted">
            <strong>Mode:</strong>{" "}
            {connection.mode === "extension" ? "Connected to Chrome Extension" : "Local Preview"}
          </p>
          <p className="muted">
            <strong>Engine:</strong>{" "}
            {state.engineMode === "rule-based"
              ? "Rule-based (Deterministic)"
              : "Hybrid (Experimental)"}
          </p>
          <p className="muted">
            <strong>Enabled Platforms:</strong>{" "}
            {enabledPlatforms.length > 0 ? enabledPlatforms.join(", ") : "None"}
          </p>
          <p className="muted">
            <strong>Storage Backend:</strong> {diagnostics?.storageBackend ?? "indexeddb"}
          </p>
          {diagnostics?.lastError ? (
            <p className="badge danger">Last error: {diagnostics.lastError}</p>
          ) : (
            <span className="badge success" style={{ width: "fit-content" }}>
              Healthy — offline-ready, no cloud AI calls
            </span>
          )}
        </div>

        <div className="card">
          <h3>Quick Actions</h3>
          <p className="muted">
            Curate never silently mutates active filtering rules from feedback. Review suggestions
            before activating them.
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => onNavigate("rules")}>
              Manage Rules
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => onNavigate("suggestions")}
            >
              Review Suggestions ({pendingSuggestions})
            </button>
            <button type="button" className="btn secondary" onClick={() => onNavigate("data")}>
              Export / Backup
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
