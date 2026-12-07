import { ALL_PLATFORMS, type Platform } from "@curate/domain";
import { useState } from "react";
import { formatPlatform } from "../lib/formatters.js";

interface OnboardingCardProps {
  onComplete: (input: {
    platforms: Platform[];
    starterInterests: string[];
    starterBlockedPhrases: string[];
  }) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function OnboardingCard({ onComplete, onSkip }: OnboardingCardProps) {
  const [platforms, setPlatforms] = useState<Platform[]>([...ALL_PLATFORMS]);
  const [interestsInput, setInterestsInput] = useState("");
  const [blockedInput, setBlockedInput] = useState("");
  const [saving, setSaving] = useState(false);

  const togglePlatform = (platform: Platform) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform],
    );
  };

  const appendChip = (setter: (fn: (prev: string) => string) => void, term: string) => {
    setter((prev) => {
      const items = prev
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.includes(term)) return prev;
      return [...items, term].join(", ");
    });
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const starterInterests = interestsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const starterBlockedPhrases = blockedInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await onComplete({ platforms, starterInterests, starterBlockedPhrases });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card notice">
      <div className="between">
        <div>
          <h2>Welcome to Curate — Choose How You Want to Start</h2>
          <p className="muted">
            Add starter rules below, or skip setup and dismiss posts directly on Reddit, YouTube, or
            Threads so Curate detects recurring topics and sources for your approval.
          </p>
        </div>
        <button
          type="button"
          className="btn secondary"
          disabled={saving}
          onClick={() => void onSkip()}
        >
          Start by Dismissing on Feeds
        </button>
      </div>

      <div>
        <strong>1. Active platforms</strong>
        <div className="row" style={{ marginTop: 8 }}>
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
      </div>

      <div className="grid-2">
        <div>
          <label>
            <strong>2. Topics you want to keep (optional)</strong>
            <input
              type="text"
              style={{ width: "100%", marginTop: 6 }}
              placeholder="e.g. machine learning, systems programming"
              value={interestsInput}
              onChange={(e) => setInterestsInput(e.target.value)}
            />
          </label>
          <div className="row" style={{ marginTop: 6, gap: 6 }}>
            {["machine learning", "systems programming", "design"].map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip-btn"
                onClick={() => appendChip(setInterestsInput, preset)}
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label>
            <strong>3. Topics to hide right away (optional)</strong>
            <input
              type="text"
              style={{ width: "100%", marginTop: 6 }}
              placeholder="e.g. celebrity gossip, crypto giveaway"
              value={blockedInput}
              onChange={(e) => setBlockedInput(e.target.value)}
            />
          </label>
          <div className="row" style={{ marginTop: 6, gap: 6 }}>
            {["celebrity gossip", "crypto giveaway", "wrong answers only"].map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip-btn"
                onClick={() => appendChip(setBlockedInput, preset)}
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <button type="button" className="btn" disabled={saving} onClick={() => void handleSubmit()}>
          {saving ? "Saving..." : "Save Starter Configuration"}
        </button>
      </div>
    </section>
  );
}
