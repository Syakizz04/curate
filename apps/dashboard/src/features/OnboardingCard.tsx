import { ALL_PLATFORMS, type Platform } from "@curate/domain";
import { useState } from "react";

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
  const [interestsInput, setInterestsInput] = useState("machine learning, systems programming");
  const [blockedInput, setBlockedInput] = useState("celebrity gossip, crypto giveaway");

  const togglePlatform = (platform: Platform) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform],
    );
  };

  const handleSubmit = async () => {
    const starterInterests = interestsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const starterBlockedPhrases = blockedInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await onComplete({ platforms, starterInterests, starterBlockedPhrases });
  };

  return (
    <section className="card notice">
      <div className="between">
        <div>
          <h2>Welcome to Curate — Choose How You Want to Start</h2>
          <p className="muted">
            Configure starter rules below, or skip setup and go straight to dismissing posts on
            Reddit, YouTube, or Threads so Curate automatically detects recurring keywords, topics,
            and sources for your approval.
          </p>
        </div>
        <button type="button" className="btn secondary" onClick={() => void onSkip()}>
          Start by Dismissing on Feeds
        </button>
      </div>

      <div>
        <strong>1. Select active platforms</strong>
        <div className="row" style={{ marginTop: 6 }}>
          {ALL_PLATFORMS.map((platform) => (
            <label key={platform} className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={platforms.includes(platform)}
                onChange={() => togglePlatform(platform)}
              />
              <span style={{ textTransform: "capitalize" }}>{platform}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid-2">
        <label>
          <strong>2. Starter interests (comma-separated)</strong>
          <input
            type="text"
            style={{ width: "100%", marginTop: 6 }}
            value={interestsInput}
            onChange={(e) => setInterestsInput(e.target.value)}
          />
        </label>
        <label>
          <strong>3. Starter topics to hide (comma-separated)</strong>
          <input
            type="text"
            style={{ width: "100%", marginTop: 6 }}
            value={blockedInput}
            onChange={(e) => setBlockedInput(e.target.value)}
          />
        </label>
      </div>

      <div>
        <button type="button" className="btn" onClick={() => void handleSubmit()}>
          Save Starter Configuration
        </button>
      </div>
    </section>
  );
}
