# Curate

Curate is a local-first, AI-assisted digital content filtering product built to give users predictable, explainable control over their social media feeds—without cloud AI APIs or engagement optimization.

Supported platforms:

- **Reddit** (`reddit.com`)
- **YouTube** (`youtube.com`)
- **Threads** (`threads.net`, `threads.com`)

## Key Capabilities

- **Deterministic rule-based filtering (`@curate/core`)**: Token-aware keyword matching, multiword phrase matching, source/channel/subreddit/handle matching, category matching, Unicode & diacritic normalisation, platform-specific scopes, and explainable decisions (`hard-block > explicit allow > standard block > show`).
- **Dedicated website adapters (`@curate/adapters`)**: Per-platform DOM extraction, `MutationObserver` dynamic feed handling, duplicate-processing prevention, SPA navigation awareness, complete removal of matching items, and manual restoration.
- **Assisted feedback learning (`@curate/learning`)**: Local feedback capture (`hide`, `dismiss`, `report`, `not_interested`, `restore`), pattern extraction (keywords, phrases, hashtags, sources), ranked suggestions with supporting evidence, inline editing before approval, rejection suppression, and approval reversal. Learning never silently mutates active rules.
- **Chrome Manifest V3 Extension (`apps/browser`)**: Background service worker, content scripts, inline feed controls, popup with toggle/status/why-hidden inspection & restore, and origin-validated external messaging.
- **Separate Web Dashboard (`apps/dashboard`)**: React + Vite application covering Overview, Onboarding, Interests, Filtering Rules + Live Decision Inspector, Platform Config, Feedback History, Suggested Rules review queue, AI Experiments, and Data & Sync management.
- **Local AI evaluation harness (`@curate/ai`)**: Decoupled `ContentClassifier` & `HybridFilteringEngine` with guaranteed rule-based fallback and a reproducible benchmark suite (`pnpm evaluate:ai`). Rule-based remains default (see [ADR 0002](docs/adr/0002-ai-evaluation-and-hybrid-policy.md)).
- **Encrypted portable sync contracts (`@curate/sync`)**: Offline-first versioned `SyncPayloadV1`, deterministic LWW merge, and Web Crypto `PBKDF2-SHA256` + `AES-256-GCM` end-to-end encryption.
- **Android-ready shared architecture**: Platform-independent packages (`@curate/shared`, `@curate/domain`, `@curate/core`, `@curate/learning`, `@curate/ai`) are strictly isolated from DOM, Chrome, and React APIs via TypeScript and ESLint boundary rules.

## Repository Structure

```text
curate/
├── apps/
│   ├── browser/        # Chrome Manifest V3 extension (bundles to apps/browser/dist)
│   ├── dashboard/      # Separate React + Vite configuration dashboard
│   └── android/        # Future native Android reuse notes
├── packages/
│   ├── shared/         # @curate/shared: errors, logging, validation
│   ├── domain/         # @curate/domain: content, rules, interests, feedback, suggestions, sync DTOs
│   ├── core/           # @curate/core: normalisation, matchers, precedence, explainable engine
│   ├── learning/       # @curate/learning: feedback analysis, extraction, ranking, approval lifecycle
│   ├── ai/             # @curate/ai: local classifier/embedder interfaces, hybrid fallback, evaluation
│   ├── adapters/       # @curate/adapters: Reddit, YouTube, Threads SiteAdapter implementations
│   ├── storage/        # @curate/storage: repository interfaces, IndexedDB, memory, Chrome config
│   └── sync/           # @curate/sync: encrypted sync envelopes, AES-256-GCM crypto, LWW merge
├── tests/
│   ├── fixtures/       # DOM fixtures (reddit/youtube/threads) + labelled AI evaluation dataset
│   ├── integration/    # End-to-end multi-package pipeline tests
│   └── e2e/            # Playwright dashboard E2E suite
├── scripts/
│   └── evaluate-ai.mjs # Rule-based vs local-AI vs hybrid benchmark runner
└── docs/
    ├── architecture.md
    ├── product-requirements.md
    ├── acceptance-criteria.md
    └── adr/
```

## Quick Start

### Prerequisites

- Node.js `>= 20`
- pnpm `>= 9`

### Install & Build

```bash
pnpm install
pnpm build
```

### Load the Chrome Extension (Manifest V3)

1. Run `pnpm build` so `apps/browser/dist/` is generated.
2. Open `chrome://extensions` in Google Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/browser/dist`.
4. Navigate to Reddit, YouTube, or Threads and click the **Curate** toolbar icon.

### Run the Dashboard

```bash
pnpm --filter @curate/dashboard dev
```

Open `http://localhost:5173`, or click **Open Dashboard** inside the extension popup to automatically pass your extension ID (`?extensionId=<id>`). If the extension isn't installed yet, the dashboard enters a clear local preview mode backed by browser IndexedDB.

## Scripts & Verification

```bash
pnpm build          # Compile all packages, bundle MV3 extension, and build dashboard
pnpm typecheck      # Strict TypeScript checking across all workspaces
pnpm lint           # ESLint including platform-independence boundary enforcement
pnpm format:check   # Prettier style verification
pnpm test           # Run all Vitest unit and integration tests
pnpm evaluate:ai    # Benchmark rule-based vs local-AI vs hybrid on evaluation dataset
pnpm test:e2e       # Run Playwright dashboard E2E tests (requires Playwright browsers installed)
```

## Note on Live Platform Verification

Automated tests verify all three adapters against captured/synthetic DOM fixtures (`tests/fixtures/dom/`). Because Reddit, YouTube, and Threads evolve their live DOM markup frequently, verify real-world selectors directly in Chrome on live feeds after loading `apps/browser/dist` and update per-platform selectors in `packages/adapters/src/` if a site changes its markup.

## Documentation

- [Architecture](docs/architecture.md)
- [Product Requirements](docs/product-requirements.md)
- [Acceptance Criteria](docs/acceptance-criteria.md)
- [ADR 0001: Monorepo and Shared Core](docs/adr/0001-monorepo-and-shared-core.md)
- [ADR 0002: AI Evaluation and Hybrid Policy](docs/adr/0002-ai-evaluation-and-hybrid-policy.md)
- [ADR 0003: Extension–Dashboard Messaging and Sync](docs/adr/0003-extension-dashboard-messaging-and-sync.md)
