import {
  ALL_PLATFORMS,
  type InterestItem,
  type InterestProfile,
  type Platform,
} from "@curate/domain";
import { useState } from "react";
import { formatPlatform, formatPlatforms } from "../lib/formatters.js";

interface InterestsPageProps {
  profile: InterestProfile;
  onSave: (profile: InterestProfile) => Promise<void>;
}

export function InterestsPage({ profile, onSave }: InterestsPageProps) {
  const [label, setLabel] = useState("");
  const [weight, setWeight] = useState(1);
  const [platforms, setPlatforms] = useState<Platform[]>([...ALL_PLATFORMS]);

  const togglePlatform = (platform: Platform) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform],
    );
  };

  const addInterest = async () => {
    const trimmed = label.trim();
    if (!trimmed || platforms.length === 0) return;

    const item: InterestItem = {
      id: `int-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: trimmed,
      platforms,
      weight,
      createdAt: new Date().toISOString(),
    };

    await onSave({
      interests: [...profile.interests, item],
      updatedAt: new Date().toISOString(),
    });
    setLabel("");
  };

  const removeInterest = async (id: string) => {
    await onSave({
      interests: profile.interests.filter((i) => i.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <section className="card">
      <div>
        <h2>Interest Profile</h2>
        <p className="muted">
          Define topics you care about. Curate uses your interests to avoid suggesting rules that
          would accidentally hide desirable content and for future experimental AI scoring.
        </p>
      </div>

      <div className="row">
        <input
          type="text"
          placeholder="e.g. machine learning, rust, urban design"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          style={{ flex: 1, minWidth: 220 }}
        />
        <select value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
          <option value={1}>Normal priority</option>
          <option value={2}>High priority</option>
        </select>
        <button type="button" className="btn" onClick={() => void addInterest()}>
          Add Interest
        </button>
      </div>

      <div className="row">
        {ALL_PLATFORMS.map((platform) => (
          <label key={platform} className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={platforms.includes(platform)}
              onChange={() => togglePlatform(platform)}
            />
            <span>{formatPlatform(platform)}</span>
          </label>
        ))}
      </div>

      {profile.interests.length === 0 ? (
        <p className="muted">No interests configured yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Topic</th>
                <th>Platforms</th>
                <th>Priority</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {profile.interests.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.label}</strong>
                  </td>
                  <td>{formatPlatforms(item.platforms)}</td>
                  <td>{item.weight >= 2 ? "High" : "Normal"}</td>
                  <td>
                    <button
                      type="button"
                      className="btn danger"
                      onClick={() => void removeInterest(item.id)}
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
