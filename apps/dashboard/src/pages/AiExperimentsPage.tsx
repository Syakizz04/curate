import type { AppSettings } from "@curate/domain";

interface AiExperimentsPageProps {
  settings: AppSettings;
  onUpdateAi: (patch: Partial<AppSettings["ai"]>) => Promise<void>;
}

export function AiExperimentsPage({ settings, onUpdateAi }: AiExperimentsPageProps) {
  return (
    <section className="card">
      <div>
        <h2>AI Experiments (Local-Only)</h2>
        <p className="muted">
          AI classification is experimental and disabled by default. Curate never sends content to
          cloud AI APIs and automatically falls back to deterministic rule-based filtering if any
          local model is unavailable.
        </p>
      </div>

      <div className="notice warn">
        <strong>Policy:</strong> Deterministic rule-based filtering remains the default baseline
        until local evaluation demonstrates a meaningful quality improvement with low false-positive
        rates.
      </div>

      <label className="row">
        <input
          type="checkbox"
          checked={settings.ai.experimentalEnabled}
          onChange={(e) => void onUpdateAi({ experimentalEnabled: e.target.checked })}
        />
        <strong>Enable experimental local hybrid classification</strong>
      </label>

      <div className="grid-2">
        <label>
          Candidate Local Embedding Model
          <select
            style={{ width: "100%", marginTop: 6 }}
            value={settings.ai.modelId}
            onChange={(e) => void onUpdateAi({ modelId: e.target.value })}
          >
            <option value="intfloat/multilingual-e5-small">intfloat/multilingual-e5-small</option>
            <option value="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2">
              sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
            </option>
          </select>
        </label>

        <label>
          Conservative Hide Threshold ({settings.ai.hideThreshold.toFixed(2)})
          <input
            type="number"
            min={0.5}
            max={0.98}
            step={0.02}
            style={{ width: "100%", marginTop: 6 }}
            value={settings.ai.hideThreshold}
            onChange={(e) => void onUpdateAi({ hideThreshold: Number(e.target.value) })}
          />
        </label>
      </div>
    </section>
  );
}
