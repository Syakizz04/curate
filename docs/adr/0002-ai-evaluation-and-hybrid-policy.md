# ADR 0002: Local AI Evaluation Harness and Hybrid Filtering Policy

- **Status**: Accepted
- **Date**: 2026-12-06

## Context

Curate's product philosophy requires that deterministic rule-based filtering work completely offline without any ML model, and that local AI only become the default engine if evaluation demonstrates a meaningful filtering improvement without unacceptable false positives (hiding content the user actually wants). No cloud AI APIs are permitted.

## Evaluation Setup

We built a manually labelled 20-item multi-platform dataset (`tests/fixtures/evaluation-dataset.json`) spanning Reddit, YouTube, and Threads, including exact rule matches, hard-source overrides, allow-rule overrides, substring traps, semantic paraphrases, and multilingual (Spanish) unwanted posts.

We compared three strategies using `pnpm evaluate:ai` (`scripts/evaluate-ai.mjs`) with the zero-weight deterministic local embedding baseline (`LocalHashNgramEmbedder`, 256 dims):

| Strategy                    | Precision | Recall |     F1 | False-Positive Rate | Init Time | Avg Latency |
| --------------------------- | --------: | -----: | -----: | ------------------: | --------: | ----------: |
| `rule-based`                |    1.0000 | 0.5556 | 0.7143 |              0.0000 |      0 ms |     0.15 ms |
| `local-ai` (standalone)     |    1.0000 | 0.5556 | 0.7143 |              0.0000 |      1 ms |     0.15 ms |
| `hybrid` (rules + local AI) |    1.0000 | 1.0000 | 1.0000 |              0.0000 |      1 ms |     0.20 ms |

Measured heap delta during evaluation: `200.5 KB`.

## Decision

1. **Keep deterministic rule-based filtering as the default engine** (`settings.ai.experimentalEnabled = false`).
2. **Retain hybrid mode as opt-in experimental**: While hybrid filtering closed the recall gap on paraphrased and multilingual posts in our 20-item synthetic benchmark, a 20-item fixture is too small to guarantee low real-world false-positive rates across diverse feeds.
3. **Preserve strict fallback & local-only execution**: `HybridFilteringEngine` always runs deterministic hard-blocks and explicit allow rules first, and catches any local model initialization or inference error to fall back seamlessly to rule-based filtering.
4. **Target local neural models**: `LocalOnnxEmbedder` defines the local runtime interface for `intfloat/multilingual-e5-small` and `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (weights stored locally under `models/`), ready for larger real-world dataset benchmarking before promoting hybrid mode to default.

## Consequences

- MVP ships with zero mandatory model downloads, instant startup, and predictable explainable decisions.
- Users and developers can benchmark new local models reproducibly with `pnpm evaluate:ai`.
