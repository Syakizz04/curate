import {
  ALL_PLATFORMS,
  type FeedbackAction,
  type FeedbackEvent,
  type Platform,
} from "@curate/domain";
import { useState } from "react";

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
        <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
          {ALL_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select value={action} onChange={(e) => setAction(e.target.value as FeedbackAction)}>
          <option value="hide">hide</option>
          <option value="dismiss">dismiss</option>
          <option value="report">report</option>
          <option value="not_interested">not_interested</option>
          <option value="restore">restore</option>
        </select>
        <input
          type="text"
          placeholder="Content title (for manual test feedback)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{ flex: 1, minWidth: 200 }}
        />
        <input
          type="text"
          placeholder="Source (optional)"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <button type="button" className="btn secondary" onClick={() => void addSampleFeedback()}>
          Record Event
        </button>
      </div>

      {feedback.length === 0 ? (
        <p className="muted">No local feedback events recorded yet.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Action</th>
              <th>Platform</th>
              <th>Title / Source</th>
              <th>Timestamp</th>
              <th>Delete</th>
            </tr>
          </thead>
          <tbody>
            {feedback.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="badge">{item.action}</span>
                </td>
                <td>{item.platform}</td>
                <td>
                  <div>{item.title ?? "(no title)"}</div>
                  {item.source ? <small className="muted">{item.source}</small> : null}
                </td>
                <td>
                  <small className="muted">{new Date(item.createdAt).toLocaleString()}</small>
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
      )}
    </section>
  );
}
