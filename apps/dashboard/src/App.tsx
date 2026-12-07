import type { FilterRule, Platform } from "@curate/domain";
import { useCallback, useEffect, useMemo, useState } from "react";
import { OnboardingCard } from "./features/OnboardingCard.js";
import {
  ExtensionDashboardClient,
  type ConnectionStatus,
  type DashboardState,
  type DiagnosticsInfo,
  type SuggestionApprovalEdits,
} from "./lib/extensionClient.js";
import { AiExperimentsPage } from "./pages/AiExperimentsPage.js";
import { DataSyncPage } from "./pages/DataSyncPage.js";
import { FeedbackPage } from "./pages/FeedbackPage.js";
import { InterestsPage } from "./pages/InterestsPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { PlatformsPage } from "./pages/PlatformsPage.js";
import { RulesPage } from "./pages/RulesPage.js";
import { SuggestionsPage } from "./pages/SuggestionsPage.js";

type NavKey =
  "overview" | "interests" | "rules" | "platforms" | "feedback" | "suggestions" | "ai" | "data";

export interface AppProps {
  client?: ExtensionDashboardClient;
}

export function App({ client: injectedClient }: AppProps) {
  const client = useMemo(() => injectedClient ?? new ExtensionDashboardClient(), [injectedClient]);
  const [activeTab, setActiveTab] = useState<NavKey>("overview");
  const [connection, setConnection] = useState<ConnectionStatus>(() =>
    client.getConnectionStatus(),
  );
  const [extensionIdInput, setExtensionIdInput] = useState(
    () => client.getConnectionStatus().extensionId ?? "",
  );
  const [showConnectionPanel, setShowConnectionPanel] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [state, setState] = useState<DashboardState | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsInfo | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return window.localStorage.getItem("curate_dashboard_theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("curate_dashboard_theme", theme);
    } catch {
      // Ignore storage restrictions.
    }
  }, [theme]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  const reload = useCallback(async () => {
    const [nextState, nextDiag] = await Promise.all([client.getState(), client.getDiagnostics()]);
    setState(nextState);
    setDiagnostics(nextDiag);
    setConnection(client.getConnectionStatus());
  }, [client]);

  useEffect(() => {
    void (async () => {
      const status = await client.connect();
      setConnection(status);
      setShowConnectionPanel(status.mode !== "extension");
      await reload();
    })();
  }, [client, reload]);

  const handleConnect = async () => {
    const status = await client.connect(extensionIdInput);
    setConnection(status);
    if (status.mode === "extension") {
      setShowConnectionPanel(false);
      notify("Connected to Chrome extension.");
    } else {
      notify(status.message);
    }
    await reload();
  };

  if (!state) {
    return (
      <main className="main">
        <p className="muted">Loading Curate dashboard...</p>
      </main>
    );
  }

  const pendingCount = state.suggestions.filter((s) => s.status === "pending").length;

  const navItems: Array<{ key: NavKey; label: string; count?: number }> = [
    { key: "overview", label: "Overview" },
    { key: "interests", label: "Interests", count: state.interests.interests.length },
    { key: "rules", label: "Filtering Rules", count: state.rules.length },
    { key: "platforms", label: "Platforms" },
    { key: "feedback", label: "Feedback History", count: state.feedback.length },
    { key: "suggestions", label: "Suggested Rules", count: pendingCount },
    { key: "ai", label: "AI Experiments" },
    { key: "data", label: "Data & Sync" },
  ];

  const isConnected = connection.mode === "extension";

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-top">
          <button
            type="button"
            className="brand-btn"
            onClick={() => setActiveTab("overview")}
            title="Return to Overview"
          >
            <svg
              className="brand-logo"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              width="30"
              height="30"
              fill="none"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <rect x="1.4" y="1.4" width="21.2" height="21.2" rx="5.6" fill="var(--inverse-bg)" />
              <path className="shard-tl" d="M5.6 5.6H16.8L5.6 16.8V5.6Z" fill="var(--inverse-fg)" />
              <path
                className="shard-br"
                d="M18.4 18.4H7.2L18.4 7.2V18.4Z"
                fill="var(--inverse-fg)"
              />
            </svg>
            <div>
              <h1>Curate</h1>
              <p>Local-first feed control</p>
            </div>
          </button>

          <nav className="nav" aria-label="Dashboard sections">
            {navItems.map((item) => {
              const isCurrent = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={isCurrent ? "active" : ""}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => setActiveTab(item.key)}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined ? <span className="badge">{item.count}</span> : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-pill-btn"
            aria-expanded={showConnectionPanel}
            onClick={() => setShowConnectionPanel((prev) => !prev)}
          >
            <span>{isConnected ? "● Extension Connected" : "○ Local Fallback Mode"}</span>
            <span className="subtle-text">{showConnectionPanel ? "Hide" : "Pair"}</span>
          </button>

          <button
            type="button"
            className="sidebar-pill-btn"
            onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
          >
            <span>Appearance</span>
            <span className="subtle-text">{theme === "dark" ? "Obsidian" : "Alabaster"}</span>
          </button>
        </div>
      </aside>

      <main className="main">
        {showConnectionPanel ? (
          <header className="connection-panel">
            <div>
              <span className={`badge ${isConnected ? "solid" : "outlined"}`}>
                {isConnected ? "● Extension Connected" : "○ Local Fallback Mode"}
              </span>
              <p className="muted" style={{ marginTop: 5 }}>
                {connection.message}
              </p>
            </div>
            <div className="connection-form">
              <input
                type="text"
                aria-label="Chrome Extension ID"
                placeholder="Paste Chrome Extension ID"
                value={extensionIdInput}
                onChange={(e) => setExtensionIdInput(e.target.value)}
              />
              <button type="button" className="btn secondary" onClick={() => void handleConnect()}>
                Connect
              </button>
              {isConnected ? (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => setShowConnectionPanel(false)}
                >
                  Done
                </button>
              ) : null}
            </div>
          </header>
        ) : null}

        {toast ? (
          <div className="toast" role="status" aria-live="polite">
            <span>{toast}</span>
            <button
              type="button"
              style={{
                background: "transparent",
                border: "none",
                color: "inherit",
                cursor: "pointer",
                fontWeight: 600,
              }}
              onClick={() => setToast(null)}
            >
              ✕
            </button>
          </div>
        ) : null}

        {!state.settings.onboardingCompleted ? (
          <OnboardingCard
            onComplete={async ({ platforms, starterInterests, starterBlockedPhrases }) => {
              const now = new Date().toISOString();
              await client.updateSettings({
                onboardingCompleted: true,
                platforms: {
                  reddit: { enabled: platforms.includes("reddit") },
                  youtube: { enabled: platforms.includes("youtube") },
                  threads: { enabled: platforms.includes("threads") },
                },
              });
              if (starterInterests.length > 0) {
                await client.updateInterests({
                  interests: starterInterests.map((label, idx) => ({
                    id: `int-init-${idx}-${Date.now().toString(36)}`,
                    label,
                    platforms: platforms.length > 0 ? platforms : ["reddit", "youtube", "threads"],
                    weight: 1,
                    createdAt: now,
                  })),
                  updatedAt: now,
                });
              }
              for (const phrase of starterBlockedPhrases) {
                const rule: FilterRule = {
                  id: `rule-init-${Math.random().toString(36).slice(2, 8)}`,
                  type: phrase.includes(" ") ? "blocked_phrase" : "blocked_keyword",
                  value: phrase,
                  platforms: platforms.length > 0 ? platforms : ["reddit", "youtube", "threads"],
                  enabled: true,
                  origin: "manual",
                  createdAt: now,
                  updatedAt: now,
                };
                await client.upsertRule(rule);
              }
              await reload();
              notify("Starter configuration saved.");
            }}
            onSkip={async () => {
              await client.updateSettings({ onboardingCompleted: true });
              await reload();
              notify("Ready — dismiss posts on your feeds and Curate will suggest rules.");
            }}
          />
        ) : null}

        {activeTab === "overview" ? (
          <OverviewPage
            state={state}
            connection={connection}
            diagnostics={diagnostics}
            onToggleGlobal={async (enabled) => {
              await client.updateSettings({ enabled });
              await reload();
              notify(enabled ? "Filtering resumed." : "Filtering paused.");
            }}
            onNavigate={(tab) => setActiveTab(tab as NavKey)}
          />
        ) : null}

        {activeTab === "interests" ? (
          <InterestsPage
            profile={state.interests}
            onSave={async (profile) => {
              await client.updateInterests(profile);
              await reload();
              notify("Interests updated.");
            }}
          />
        ) : null}

        {activeTab === "rules" ? (
          <RulesPage
            rules={state.rules}
            onUpsertRule={async (rule) => {
              await client.upsertRule(rule);
              await reload();
              notify(`Saved rule "${rule.value}".`);
            }}
            onDeleteRule={async (id) => {
              await client.deleteRule(id);
              await reload();
              notify("Rule deleted.");
            }}
          />
        ) : null}

        {activeTab === "platforms" ? (
          <PlatformsPage
            settings={state.settings}
            rules={state.rules}
            onTogglePlatform={async (platform: Platform, enabled: boolean) => {
              await client.updateSettings({
                platforms: {
                  ...state.settings.platforms,
                  [platform]: { enabled },
                },
              });
              await reload();
            }}
          />
        ) : null}

        {activeTab === "feedback" ? (
          <FeedbackPage
            feedback={state.feedback}
            onRecordFeedback={async (event) => {
              await client.recordFeedback(event);
              await reload();
              notify("Feedback event recorded locally.");
            }}
            onDeleteFeedback={async (id) => {
              await client.deleteFeedback(id);
              await reload();
              notify("Feedback entry removed.");
            }}
          />
        ) : null}

        {activeTab === "suggestions" ? (
          <SuggestionsPage
            suggestions={state.suggestions}
            onGenerate={async () => {
              await client.generateSuggestions();
              await reload();
              notify("Analyzed local feedback for recurring patterns.");
            }}
            onApprove={async (id: string, edits?: SuggestionApprovalEdits) => {
              await client.approveSuggestion(id, edits);
              await reload();
              notify("Suggestion approved into active rules.");
            }}
            onReject={async (id: string) => {
              await client.rejectSuggestion(id);
              await reload();
              notify("Suggestion rejected.");
            }}
            onRevert={async (id: string) => {
              await client.revertSuggestion(id);
              await reload();
              notify("Approval reversed and rule removed.");
            }}
          />
        ) : null}

        {activeTab === "ai" ? (
          <AiExperimentsPage
            settings={state.settings}
            onUpdateAi={async (patch) => {
              await client.updateSettings({
                ai: { ...state.settings.ai, ...patch },
              });
              await reload();
              notify("Experimental AI settings updated.");
            }}
          />
        ) : null}

        {activeTab === "data" ? (
          <DataSyncPage
            settings={state.settings}
            syncMetadata={state.syncMetadata}
            onUpdateRetention={async (patch) => {
              await client.updateSettings({
                retention: { ...state.settings.retention, ...patch },
              });
              await reload();
            }}
            onExport={() => client.exportData()}
            onImport={async (payload) => {
              await client.importData(payload);
              await reload();
              notify("Configuration imported.");
            }}
            onClear={async (scope) => {
              await client.clearData(scope);
              await reload();
              notify(
                scope === "all"
                  ? "All local data cleared."
                  : scope === "feedback"
                    ? "Feedback history cleared."
                    : "AI cache cleared.",
              );
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
