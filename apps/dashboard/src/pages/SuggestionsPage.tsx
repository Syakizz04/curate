import { ALL_PLATFORMS, type Platform, type RuleSuggestion } from "@curate/domain";
import { useState } from "react";
import type { SuggestionApprovalEdits } from "../lib/extensionClient.js";

interface SuggestionsPageProps {
  suggestions: RuleSuggestion[];
  onGenerate: () => Promise<void>;
  onApprove: (id: string, edits?: SuggestionApprovalEdits) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onRevert: (id: string) => Promise<void>;
}

export function SuggestionsPage({
  suggestions,
  onGenerate,
  onApprove,
  onReject,
  onRevert,
}: SuggestionsPageProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editPlatforms, setEditPlatforms] = useState<Platform[]>([]);

  const startEdit = (suggestion: RuleSuggestion) => {
    setEditingId(suggestion.id);
    setEditValue(suggestion.value);
    setEditPlatforms([...suggestion.platforms]);
  };

  const togglePlatform = (platform: Platform) => {
    setEditPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform],
    );
  };

  const pending = suggestions.filter((s) => s.status === "pending");
  const reviewed = suggestions.filter((s) => s.status !== "pending");

  return (
    <>
      <section className="card">
        <div className="between">
          <div>
            <h2>Suggested Rules (Assisted Learning)</h2>
            <p className="muted">
              Generated locally from recurring hidden, dismissed, or reported posts. Suggestions
              never activate until you explicitly approve them.
            </p>
          </div>
          <button type="button" className="btn" onClick={() => void onGenerate()}>
            Analyze Feedback Now
          </button>
        </div>

        {pending.length === 0 ? (
          <p className="muted">
            No pending suggestions. Hide or dismiss recurring unwanted posts, then click "Analyze
            Feedback Now".
          </p>
        ) : (
          pending.map((suggestion) => {
            const isEditing = editingId === suggestion.id;
            return (
              <div key={suggestion.id} className="card" style={{ background: "var(--surface-2)" }}>
                <div className="between">
                  <div className="row">
                    <span className="badge">{suggestion.type}</span>
                    <strong>{suggestion.value}</strong>
                    <span className="badge warning">
                      Confidence: {Math.round(suggestion.confidence * 100)}%
                    </span>
                  </div>
                  <span className="muted">
                    {suggestion.distinctContentCount} posts · {suggestion.platforms.join(", ")}
                  </span>
                </div>

                <p className="muted">{suggestion.reason}</p>

                {suggestion.examples && suggestion.examples.length > 0 ? (
                  <div>
                    <small className="muted">Supporting examples:</small>
                    <ul style={{ margin: "4px 0 0 18px", color: "var(--muted)" }}>
                      {suggestion.examples.slice(0, 3).map((ex) => (
                        <li key={ex.feedbackId}>
                          [{ex.platform}] {ex.title ?? ex.source ?? ex.contentId}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {isEditing ? (
                  <div className="card" style={{ background: "var(--surface)" }}>
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                    />
                    <div className="row">
                      {ALL_PLATFORMS.map((p) => (
                        <label key={p} className="row" style={{ gap: 6 }}>
                          <input
                            type="checkbox"
                            checked={editPlatforms.includes(p)}
                            onChange={() => togglePlatform(p)}
                          />
                          <span>{p}</span>
                        </label>
                      ))}
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn success"
                        onClick={async () => {
                          await onApprove(suggestion.id, {
                            value: editValue.trim() || suggestion.value,
                            platforms:
                              editPlatforms.length > 0 ? editPlatforms : suggestion.platforms,
                          });
                          setEditingId(null);
                        }}
                      >
                        Save &amp; Approve Rule
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="row">
                    <button
                      type="button"
                      className="btn success"
                      onClick={() => void onApprove(suggestion.id)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => startEdit(suggestion)}
                    >
                      Edit Before Approving
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      onClick={() => void onReject(suggestion.id)}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {reviewed.length > 0 ? (
        <section className="card">
          <h3>Reviewed Suggestions</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Rule</th>
                <th>Platforms</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {reviewed.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className={`badge ${s.status === "approved" ? "success" : "danger"}`}>
                      {s.status}
                    </span>
                  </td>
                  <td>
                    {s.type}: <strong>{s.value}</strong>
                  </td>
                  <td>{s.platforms.join(", ")}</td>
                  <td>
                    {s.status === "approved" ? (
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => void onRevert(s.id)}
                      >
                        Reverse Approval
                      </button>
                    ) : (
                      <span className="muted">Suppressed until new evidence</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
