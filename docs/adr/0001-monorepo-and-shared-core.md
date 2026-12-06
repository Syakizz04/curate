# ADR 0001: pnpm Monorepo and Platform-Independent Shared Core

- **Status**: Accepted
- **Date**: 2026-12-06

## Context

Curate must ship first as a Chrome Manifest V3 extension paired with a separate web dashboard, while preserving a clean path toward a future native Android application and optional encrypted cloud synchronisation. At the same time, the repository starts greenfield and should avoid premature empty abstractions.

## Decision

1. **pnpm Workspaces with TypeScript**: Use a pnpm monorepo (`apps/*`, `packages/*`) with a shared `tsconfig.base.json` using strict TypeScript settings (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) and `NodeNext` ES module resolution.
2. **Enforced Platform Independence**: Exclude DOM types from `tsconfig.base.json` (`lib: ["ES2022"]`) and enforce ESLint `no-restricted-globals` and `no-restricted-imports` rules across `packages/shared`, `packages/domain`, `packages/core`, and `packages/learning` so browser, DOM, React, and Chrome extension APIs cannot leak into shared business logic.
3. **Incremental Package Creation**: Only create packages when a milestone introduces a concrete consumer. Start Milestone 0 with `@curate/shared` to validate workspace resolution, builds, linting, formatting, and Vitest execution.
4. **Minimal Tooling Footprint**: Use `tsc` directly for library builds, Vitest for unit testing, ESLint v9 flat config with `typescript-eslint`, and Prettier for formatting, avoiding unnecessary build wrappers for pure TypeScript packages.

## Consequences

- Shared packages can be compiled, tested, and reused in Node.js, browser bundlers, and future mobile targets without polyfills or DOM shims.
- Browser-specific packages (`@curate/adapters`, `apps/browser`, `apps/dashboard`) must explicitly opt into DOM libs in their own `tsconfig.json`.
- Relative TypeScript imports inside packages use explicit `.js` extensions required by `NodeNext` ESM resolution.
