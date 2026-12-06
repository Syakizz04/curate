# ADR 0003: Extension–Dashboard Messaging Bridge and E2E Encrypted Sync Contracts

- **Status**: Accepted
- **Date**: 2026-12-06

## Context

Curate separates its Chrome Manifest V3 browser extension (`apps/browser`) from its React configuration web dashboard (`apps/dashboard`), and plans for optional encrypted cross-device synchronisation (including a future native Android application) without introducing a backend dependency for core filtering.

## Decision

1. **Explicit, Origin-Validated Extension Messaging**:
   - The extension declares `externally_connectable` in `apps/browser/manifest.json` restricted to localhost development origins (`http://localhost:*/*`, `http://127.0.0.1:*/*`).
   - `BackgroundController.handleExternalMessage` enforces `isAllowedDashboardOrigin(senderOrigin)` before processing any request, rejecting untrusted origins with `FORBIDDEN_ORIGIN`.
   - The popup opens the dashboard with `?extensionId=<chrome.runtime.id>` so the dashboard can pair automatically, while also allowing manual Extension ID entry.
   - When the extension is absent or unreachable, `ExtensionDashboardClient` degrades cleanly into an explicit local IndexedDB fallback mode rather than crashing.
2. **Offline-First, Versioned, E2E-Encrypted Sync (`@curate/sync`)**:
   - Sync payloads (`SyncPayloadV1`) include only user interests, active rules, approved suggestions, and settings—never raw browsing history, full post contents, or detailed feedback logs.
   - `@curate/sync` implements `PBKDF2-SHA256` (150,000 iterations, random 16-byte salt) + `AES-256-GCM` (random 12-byte IV) via the standard Web Crypto API, plus deterministic Last-Write-Wins conflict merging (`mergeSyncPayloads`) keyed by stable IDs and ISO timestamps.
   - No cloud backend is created prematurely; users can export/import both plain JSON and AES-256-GCM encrypted bundles locally today.

## Consequences

- Core filtering works 100% offline with zero external requests.
- Future cloud providers (S3/R2/self-hosted sync server) or Android clients can implement `SyncClient` over `EncryptedSyncEnvelopeV1` without ever seeing plaintext user preferences.
