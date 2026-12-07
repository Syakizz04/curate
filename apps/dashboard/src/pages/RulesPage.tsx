import { createFilteringEngine } from "@curate/core";
import {
  ALL_PLATFORMS,
  ALL_RULE_TYPES,
  type FilterRule,
  type Platform,
  type RulePriority,
  type RuleType,
} from "@curate/domain";
import { useMemo, useState } from "react";
import { formatPlatform, formatPlatforms, formatRuleType } from "../lib/formatters.js";

interface RulesPageProps {
  rules: FilterRule[];
  onUpsertRule: (rule: FilterRule) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
}

export function RulesPage({ rules, onUpsertRule, onDeleteRule }: RulesPageProps) {
  const [type, setType] = useState<RuleType>("blocked_phrase");
  const [value, setValue] = useState("");
  const [priority, setPriority] = useState<RulePriority>("normal");
  const [platforms, setPlatforms] = useState<Platform[]>([...ALL_PLATFORMS]);
  const [filterPlatform, setFilterPlatform] = useState<Platform | "all">("all");

  // Live Decision Inspector state
  const [testPlatform, setTestPlatform] = useState<Platform>("reddit");
  const [testTitle, setTestTitle] = useState("Breaking celebrity gossip roundup");
  const [testSource, setTestSource] = useState("r/entertainment");
  const [testDescription, setTestDescription] = useState("");

  const engine = useMemo(() => createFilteringEngine(), []);
  const previewDecision = useMemo(
    () =>
      engine.evaluate(
        {
          id: "inspector-sample",
          platform: testPlatform,
          title: testTitle,
          ...(testDescription ? { description: testDescription } : {}),
          ...(testSource ? { source: testSource } : {}),
          url: "https://example.com/sample",
        },
        rules,
      ),
    [engine, rules, testPlatform, testTitle, testDescription, testSource],
  );

  const togglePlatform = (platform: Platform) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform],
    );
  };

  const handleAddRule = async () => {
    const trimmed = value.trim();
    if (!trimmed || platforms.length === 0) return;

    const now = new Date().toISOString();
    const rule: FilterRule = {
      id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      value: trimmed,
      platforms,
      enabled: true,
      origin: "manual",
      priority: type === "blocked_source" ? "hard" : priority,
      createdAt: now,
      updatedAt: now,
    };
    await onUpsertRule(rule);
    setValue("");
  };

  const visibleRules =
    filterPlatform === "all" ? rules : rules.filter((r) => r.platforms.includes(filterPlatform));

  return (
    <>
      <section className="card">
        <div>
          <h2>Filtering Rules</h2>
          <p className="muted">
            Precedence: Hard blocks override allow rules; allow rules override standard blocks;
            unmatched content is shown.
          </p>
        </div>

        <div className="row">
          <select
            aria-label="Rule type"
            value={type}
            onChange={(e) => setType(e.target.value as RuleType)}
          >
            {ALL_RULE_TYPES.map((rt) => (
              <option key={rt} value={rt}>
                {formatRuleType(rt)}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Rule value"
            placeholder="Keyword, phrase, source (r/sub, @handle, channel), or category"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            style={{ flex: 1, minWidth: 240 }}
          />

          <select
            aria-label="Rule priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as RulePriority)}
            disabled={type.startsWith("allowed_")}
          >
            <option value="normal">Standard priority</option>
            <option value="hard">Hard block (overrides allow)</option>
          </select>

          <button type="button" className="btn" onClick={() => void handleAddRule()}>
            Add Rule
          </button>
        </div>

        <div className="between">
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

          <div className="row">
            <span className="subtle-text">Filter list:</span>
            <select
              aria-label="Filter rules by platform"
              value={filterPlatform}
              onChange={(e) => setFilterPlatform(e.target.value as Platform | "all")}
            >
              <option value="all">All platforms</option>
              {ALL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {formatPlatform(p)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {visibleRules.length === 0 ? (
          <p className="muted">
            No filtering rules configured yet. Add one above or dismiss posts directly on your feeds
            to get suggested rules.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Enabled</th>
                  <th>Type</th>
                  <th>Value</th>
                  <th>Platforms</th>
                  <th>Origin</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRules.map((rule) => (
                  <tr key={rule.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Enable rule ${rule.value}`}
                        checked={rule.enabled}
                        onChange={(e) => void onUpsertRule({ ...rule, enabled: e.target.checked })}
                      />
                    </td>
                    <td>
                      <span className="badge">{formatRuleType(rule.type)}</span>
                      {rule.priority === "hard" ? (
                        <span className="badge outlined" style={{ marginLeft: 6 }}>
                          ▲ Hard
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <strong>{rule.value}</strong>
                    </td>
                    <td>{formatPlatforms(rule.platforms)}</td>
                    <td style={{ textTransform: "capitalize" }}>{rule.origin}</td>
                    <td>
                      <button
                        type="button"
                        className="btn danger"
                        onClick={() => void onDeleteRule(rule.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div>
          <h3>Decision Inspector (Live Rule Tester)</h3>
          <p className="muted">
            Test any sample post against your active rules using Curate's deterministic filtering
            engine.
          </p>
        </div>

        <div className="grid-2">
          <label>
            Platform
            <select
              style={{ width: "100%", marginTop: 4 }}
              value={testPlatform}
              onChange={(e) => setTestPlatform(e.target.value as Platform)}
            >
              {ALL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {formatPlatform(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Source / Author (subreddit, channel, @handle)
            <input
              type="text"
              style={{ width: "100%", marginTop: 4 }}
              value={testSource}
              onChange={(e) => setTestSource(e.target.value)}
            />
          </label>
        </div>

        <label>
          Post Title / Body
          <input
            type="text"
            style={{ width: "100%", marginTop: 4 }}
            value={testTitle}
            onChange={(e) => setTestTitle(e.target.value)}
          />
        </label>

        <label>
          Description (optional)
          <input
            type="text"
            style={{ width: "100%", marginTop: 4 }}
            value={testDescription}
            onChange={(e) => setTestDescription(e.target.value)}
          />
        </label>

        <div className={`decision-box ${previewDecision.action === "hide" ? "is-hide" : ""}`}>
          <div className="between">
            <span className={`badge ${previewDecision.action === "hide" ? "solid" : "outlined"}`}>
              {previewDecision.action === "hide" ? "✕ HIDE" : "✓ SHOW"}
            </span>
            <span className="badge">Matched rules: {previewDecision.matchedRules.length}</span>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            {previewDecision.reason}
          </p>
        </div>
      </section>
    </>
  );
}
