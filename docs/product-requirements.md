# Curate Product Requirements

## Product Vision

Curate is a local-first, AI-assisted digital content filtering product that helps users control what they see on social media feeds by removing irrelevant, distracting, and unwanted content based on personal preferences.

## Product Philosophy

1. Users control what content they consume.
2. Filtering decisions are predictable and explainable.
3. User feedback improves future filtering through transparent suggestions.
4. AI is introduced only when evaluation proves measurable filtering quality gains.
5. Personal content and preferences remain private on-device.
6. Filtering prioritises user-defined interests rather than engagement optimisation.

## Fixed Product Decisions

| Decision                 | Approved Approach                                                       |
| ------------------------ | ----------------------------------------------------------------------- |
| Initial platforms        | Reddit, YouTube, and Threads                                            |
| Initial filtering engine | Deterministic rule-based engine                                         |
| AI integration           | Experimental, evaluated against the rule-based baseline                 |
| AI unavailable           | Continue using rule-based filtering                                     |
| Filter presentation      | Completely remove matching content from the feed                        |
| Feedback learning        | Assisted learning; user must approve suggested rules                    |
| Dashboard                | Separate web application                                                |
| Processing               | Local-first (no cloud AI API)                                           |
| Cloud synchronisation    | Designed for optional end-to-end encrypted sync of minimal config/rules |
| Future application       | Native Android (not implemented in initial release cycle)               |
| Initial browser          | Chrome, Manifest V3                                                     |
| Backend                  | Not required for core filtering                                         |

## Development Stages

1. **Stage 1 — Rule-based filtering**: Deterministic keyword, phrase, and source rules with platform scopes and explainable decisions.
2. **Stage 2 — Feedback-driven learning**: Record local feedback actions, extract recurring patterns, rank suggestions with evidence, and require explicit approval/rejection.
3. **Stage 3 — AI evaluation**: Benchmark local embedding/classification models on a manually labelled dataset against rule-based and hybrid baselines before deciding whether to enable AI by default.
4. **Stage 4 — Product hardening**: Performance, reliability, diagnostics, persistence, offline operation, and real-world feed verification.
5. **Stage 5 — Android preparation**: Maintain clean shared contracts and platform-independent core packages ready for future native Android reuse.

## Privacy & Data Handling

- Content extraction and filtering run locally in the browser.
- Only minimal content fields necessary for local feedback learning are stored, with user-controlled retention and deletion.
- No raw browsing history, full post contents, or detailed feedback logs are synchronised by default.
- No external AI service or backend is required for core operation.
