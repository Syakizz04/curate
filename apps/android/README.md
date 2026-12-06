# Curate for Android (Future)

Native Android support is a planned future milestone and is intentionally not implemented during the initial browser-extension development cycle.

## Reuse Strategy

The repository is architected so that a future Android application can reuse or mirror the following platform-independent layers without rewriting product logic:

- `@curate/domain` — Content, rule, interest, feedback, suggestion, and versioned sync schemas.
- `@curate/core` — Deterministic rule normalisation, matching, precedence, and explainable decision logic.
- `@curate/learning` — Feedback pattern extraction and suggestion ranking algorithms.
- `@curate/sync` — Versioned, end-to-end encrypted configuration synchronisation contracts.
