# Curate Architecture

## Overview

Curate is structured as a pnpm TypeScript monorepo designed around a strict separation between platform-independent business logic and platform-specific runtime adapters.

This guarantees that the same filtering rules, decision precedence, learning pipeline, and synchronisation contracts can power:

1. The initial Chrome Manifest V3 browser extension.
2. The separate web dashboard.
3. Automated tests without browser dependencies.
4. A future native Android application without rewriting core product logic.

## Target Package Boundaries

Packages are created incrementally as each milestone requires them rather than as empty upfront stubs.

### Platform-Independent Layer (Zero DOM / Browser / UI Dependencies)

- `@curate/shared` — Common error types, structured logging, and validation helpers.
- `@curate/domain` _(Milestone 1)_ — Core data models (`ContentItem`, `FilterRule`, `FilterDecision`, `FeedbackEvent`, `RuleSuggestion`, interest profiles, and versioned sync DTOs).
- `@curate/core` _(Milestone 1)_ — Deterministic rule-based filtering engine: text normalisation, token-aware keyword matching, phrase matching, source matching, precedence policies, and explainable decision output.
- `@curate/learning` _(Milestone 5)_ — Local feedback analysis, candidate keyword/phrase/source extraction, aggregation, and suggestion ranking. Never mutates active rules without explicit user approval.
- `@curate/sync` _(Deferred)_ — Versioned sync contracts, end-to-end encryption primitives, and offline-first conflict metadata. Local export/import is built before any cloud sync provider.
- `@curate/ai` _(Milestone 6 — Experimental)_ — Local inference abstractions (`ContentClassifier`) and offline evaluation harness. Decoupled from the core rule engine so AI unavailability always falls back cleanly to rule-based filtering.

### Browser & Platform Layer

- `@curate/adapters` _(Milestone 3)_ — Common `SiteAdapter` contract plus dedicated per-platform adapters for Reddit, YouTube, and Threads. Handles feed detection, content extraction, `MutationObserver` dynamic loading, deduplication, element hiding, and restoration.
- `@curate/storage` _(Milestone 2+)_ — Repository interfaces with IndexedDB (and small Chrome Storage config) implementations, retention policies, and deletion controls.
- `apps/browser` _(Milestone 2+)_ — Chrome Manifest V3 extension: background service worker, content scripts, popup UI, and typed extension messaging.
- `apps/dashboard` _(Milestone 4+)_ — Separate React web application communicating with the extension over an explicit, origin-validated messaging bridge, with clear handling when the extension is absent or disconnected.
- `apps/android` _(Future)_ — Reserved for a future native Android application reusing domain models, rule schemas, filtering logic, and sync contracts.

## Core Design Invariants

1. **Local-first execution**: Content extraction, classification, and filtering happen strictly on-device. No content is ever sent to a cloud AI API.
2. **Deterministic baseline**: Rule-based filtering works completely offline and without any ML model.
3. **Explainability**: Every `FilterDecision` identifies the action (`show` or `hide`), matched rule IDs, and a human-readable reason.
4. **Hard blocks override allows**: Decision precedence evaluates hard-block rules before explicit allow rules, followed by other blocking rules, defaulting to `show`.
5. **Assisted learning only**: User feedback produces ranked suggestions with supporting evidence; only explicitly approved suggestions become active rules.
6. **Repository isolation**: Business logic depends on storage repository interfaces rather than calling IndexedDB or Chrome Storage directly.
7. **Graceful degradation**: Website layout changes or local AI failures must never crash the extension or freeze host feeds.
