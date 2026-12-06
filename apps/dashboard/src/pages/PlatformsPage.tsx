import { ALL_PLATFORMS, type AppSettings, type FilterRule, type Platform } from "@curate/domain";

interface PlatformsPageProps {
  settings: AppSettings;
  rules: FilterRule[];
  onTogglePlatform: (platform: Platform, enabled: boolean) => Promise<void>;
}

const PLATFORM_META: Record<Platform, { title: string; domains: string; notes: string }> = {
  reddit: {
    title: "Reddit",
    domains: "reddit.com, *.reddit.com",
    notes:
      "Supports Shreddit (`shreddit-post`) and legacy post containers with subreddit & flair matching.",
  },
  youtube: {
    title: "YouTube",
    domains: "youtube.com, *.youtube.com",
    notes: "Supports home feed, search, sidebar recommendations, Shorts, and SPA navigation.",
  },
  threads: {
    title: "Threads",
    domains: "threads.net, threads.com",
    notes:
      "Supports dynamic feed posts with @handle source matching and graceful selector fallback.",
  },
};

export function PlatformsPage({ settings, rules, onTogglePlatform }: PlatformsPageProps) {
  return (
    <section className="card">
      <div>
        <h2>Platform Configuration</h2>
        <p className="muted">
          Enable or pause filtering per platform. All platforms run through the same shared rule
          engine.
        </p>
      </div>

      <div className="grid-2">
        {ALL_PLATFORMS.map((platform) => {
          const meta = PLATFORM_META[platform];
          const enabled = settings.platforms[platform].enabled;
          const ruleCount = rules.filter((r) => r.enabled && r.platforms.includes(platform)).length;

          return (
            <div key={platform} className="card" style={{ background: "var(--surface-2)" }}>
              <div className="between">
                <h3>{meta.title}</h3>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => void onTogglePlatform(platform, e.target.checked)}
                  />
                  <span>{enabled ? "Enabled" : "Paused"}</span>
                </label>
              </div>
              <p className="muted">
                <strong>Domains:</strong> {meta.domains}
              </p>
              <p className="muted">{meta.notes}</p>
              <span className="badge" style={{ width: "fit-content" }}>
                {ruleCount} active rules scoped to {meta.title}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
