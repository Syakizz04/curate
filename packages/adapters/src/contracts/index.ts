import type { ContentItem, FilterDecision, Platform } from "@curate/domain";

export interface SiteAdapter {
  readonly platform: Platform;

  detect(): boolean;

  extract(element: HTMLElement): ContentItem | null;

  observe(callback: (element: HTMLElement) => void): () => void;

  applyDecision(element: HTMLElement, decision: FilterDecision): void;

  restore(element: HTMLElement): void;
}

export interface AdapterRuntimeOptions {
  document?: Document;
  window?: Window;
  root?: ParentNode;
  onNavigate?: (newHref: string) => void;
}
