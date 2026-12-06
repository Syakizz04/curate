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
  const [state, setState] = useState<DashboardState | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsInfo | null>(null);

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
      await reload();
    })();
  }, [client, reload]);

  const handleConnect = async () => {
    const status = await client.connect(extensionIdInput);
    setConnection(status);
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

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand row" style={{ gap: 10 }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width="30"
            height="30"
            fill="none"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          >
            <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="url(#dash-curate-grad)" />
            <path d="M6.5 7.5H17.5L13.5 12.2V16.8L10.5 15.3V12.2L6.5 7.5Z" fill="#ffffff" />
            <circle cx="17.2" cy="16.2" r="2.1" fill="#38bdf8" />
            <defs>
              <linearGradient
                id="dash-curate-grad"
                x1="2"
                y1="2"
                x2="22"
                y2="22"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#3b82f6" />
                <stop offset="1" stopColor="#6366f1" />
              </linearGradient>
            </defs>
          </svg>
          <div>
            <h1>Curate</h1>
            <p>Local-first feed control</p>
          </div>
        </div>

        <nav className="nav" aria-label="Dashboard sections">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={activeTab === item.key ? "active" : ""}
              onClick={() => setActiveTab(item.key)}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? <span className="badge">{item.count}</span> : null}
            </button>
          ))}
        </nav>
      </aside>

      <main className="main">
        <header className="connection-bar">
          <div>
            <span className={`badge ${connection.mode === "extension" ? "success" : "warning"}`}>
              {connection.mode === "extension" ? "Extension Connected" : "Local Fallback Mode"}
            </span>
            <p className="muted" style={{ marginTop: 4 }}>
              {connection.message}
            </p>
          </div>
          <div className="connection-form">
            <input
              type="text"
              placeholder="Chrome Extension ID"
              value={extensionIdInput}
              onChange={(e) => setExtensionIdInput(e.target.value)}
            />
            <button type="button" className="btn secondary" onClick={() => void handleConnect()}>
              Connect
            </button>
          </div>
        </header>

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
            }}
            onSkip={async () => {
              await client.updateSettings({ onboardingCompleted: true });
              await reload();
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
            }}
          />
        ) : null}

        {activeTab === "rules" ? (
          <RulesPage
            rules={state.rules}
            onUpsertRule={async (rule) => {
              await client.upsertRule(rule);
              await reload();
            }}
            onDeleteRule={async (id) => {
              await client.deleteRule(id);
              await reload();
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
            }}
            onDeleteFeedback={async (id) => {
              await client.deleteFeedback(id);
              await reload();
            }}
          />
        ) : null}

        {activeTab === "suggestions" ? (
          <SuggestionsPage
            suggestions={state.suggestions}
            onGenerate={async () => {
              await client.generateSuggestions();
              await reload();
            }}
            onApprove={async (id: string, edits?: SuggestionApprovalEdits) => {
              await client.approveSuggestion(id, edits);
              await reload();
            }}
            onReject={async (id: string) => {
              await client.rejectSuggestion(id);
              await reload();
            }}
            onRevert={async (id: string) => {
              await client.revertSuggestion(id);
              await reload();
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
            }}
            onClear={async (scope) => {
              await client.clearData(scope);
              await reload();
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
