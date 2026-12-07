import {
  ALL_PLATFORMS,
  type FeedbackAction,
  type FeedbackEvent,
  type Platform,
} from "@curate/domain";
import { useState } from "react";
import { formatFeedbackAction, formatPlatform } from "../lib/formatters.js";

interface FeedbackPageProps {
  feedback: FeedbackEvent[];
  onRecordFeedback: (event: FeedbackEvent) => Promise<void>;
  onDeleteFeedback: (id: string) => Promise<void>;
}

export function FeedbackPage({ feedback, onRecordFeedback, onDeleteFeedback }: FeedbackPageProps) {
  const [platform, setPlatform] = useState<Platform>("reddit");
  const [action, setAction] = useState<FeedbackAction>("hide");
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");

  const addSampleFeedback = async () => {
    if (!title.trim()) return;
    await onRecordFeedback({
      id: `fb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      contentId: `manual-${Date.now().toString(36)}`,
      platform,
      action,
      title: title.trim(),
      ...(source.trim() ? { source: source.trim() } : {}),
      createdAt: new Date().toISOString(),
    });
    setTitle("");
    setSource("");
  };

  return (
    <section className="card">
      <div>
        <h2>Feedback History</h2>
        <p className="muted">
          Stored strictly on-device. Repeated hide, dismiss, and report events feed the suggestion
          pipeline without ever changing your active rules automatically.
        </p>
      </div>

      <div className="row">
        <select
          aria-label="Feedback platform"
          value={platform}
          onChange={(e) => setPlatform(e.target.value as Platform)}
        >
          {ALL_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {formatPlatform(p)}
            </option>
          ))}
        </select>
        <select
          aria-label="Feedback action"
          value={action}
          onChange={(e) => setAction(e.target.value as FeedbackAction)}
        >
          <option value="hide">Hidden</option>
          <option value="dismiss">Dismissed</option>
          <option value="report">Reported</option>
          <option value="not_interested">Not interested</option>
          <option value="restore">Restored</option>
        </select>
        <input
          type="text"
          aria-label="Sample content title"
          placeholder="Content title (for manual test feedback)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{ flex: 1, minWidth: 200 }}
        />
        <input
          type="text"
          aria-label="Sample source"
          placeholder="Source (optional)"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <button type="button" className="btn secondary" onClick={() => void addSampleFeedback()}>
          Record Event
        </button>
      </div>

      {feedback.length === 0 ? (
        <p className="muted">
          No local feedback events recorded yet. Dismiss posts on Reddit, YouTube, or Threads to
          build your private learning history.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Platform</th>
                <th>Title / Source</th>
                <th>Timestamp</th>
                <th>Remove</th>
              </tr>
            </thead>
            <tbody>
              {feedback.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="badge">{formatFeedbackAction(item.action)}</span>
                  </td>
                  <td>{formatPlatform(item.platform)}</td>
                  <td>
                    <div>{item.title ?? "(Untitled item)"}</div>
                    {item.source ? <div className="subtle-text">{item.source}</div> : null}
                  </td>
                  <td>
                    <span className="subtle-text">{new Date(item.createdAt).toLocaleString()}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn danger"
                      onClick={() => void onDeleteFeedback(item.id)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
