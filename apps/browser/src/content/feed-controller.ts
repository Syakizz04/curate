import type { SiteAdapter } from "@curate/adapters";
import type { ContentItem, FeedbackAction, FeedbackEvent, FilterDecision } from "@curate/domain";
import { noopLogger, type Logger } from "@curate/shared";
import type { HiddenItemSummary, TabStatusResponse } from "../messaging/index.js";

const CURATE_CONTROLS_ATTR = "data-curate-controls";

export interface FeedControllerDeps {
  adapter: SiteAdapter;
  evaluate: (item: ContentItem) => Promise<FilterDecision>;
  recordFeedback: (event: FeedbackEvent) => Promise<void>;
  logger?: Logger;
  enableInlineControls?: boolean;
  now?: () => string;
}

interface TrackedHiddenEntry {
  element: HTMLElement;
  item: ContentItem;
  summary: HiddenItemSummary;
}

export class FeedController {
  private readonly adapter: SiteAdapter;
  private readonly evaluate: (item: ContentItem) => Promise<FilterDecision>;
  private readonly recordFeedback: (event: FeedbackEvent) => Promise<void>;
  private readonly logger: Logger;
  private readonly enableInlineControls: boolean;
  private readonly now: () => string;
  private readonly hiddenById = new Map<string, TrackedHiddenEntry>();
  private readonly knownElements = new Set<HTMLElement>();
  private evaluatedCount = 0;
  private stopObserving: (() => void) | null = null;

  constructor(deps: FeedControllerDeps) {
    this.adapter = deps.adapter;
    this.evaluate = deps.evaluate;
    this.recordFeedback = deps.recordFeedback;
    this.logger = deps.logger ?? noopLogger;
    this.enableInlineControls = deps.enableInlineControls ?? true;
    this.now = deps.now ?? (() => new Date().toISOString());
  }

  public start(): void {
    if (this.stopObserving) {
      return;
    }
    this.stopObserving = this.adapter.observe((element) => {
      this.knownElements.add(element);
      void this.processElement(element);
    });
  }

  public stop(): void {
    this.stopObserving?.();
    this.stopObserving = null;
  }

  public async refreshAll(): Promise<void> {
    for (const element of Array.from(this.knownElements)) {
      if (!element.isConnected) {
        this.knownElements.delete(element);
        continue;
      }
      await this.processElement(element);
    }
  }

  public async restoreItem(contentId: string): Promise<boolean> {
    const entry = this.hiddenById.get(contentId);
    if (!entry) {
      return false;
    }

    this.adapter.restore(entry.element);
    this.hiddenById.delete(contentId);

    await this.emitFeedback(entry.item, "restore", entry.summary.matchedRules);
    return true;
  }

  public getStatus(): TabStatusResponse {
    return {
      platform: this.adapter.platform,
      active: true,
      evaluatedCount: this.evaluatedCount,
      hiddenItems: Array.from(this.hiddenById.values()).map((entry) => entry.summary),
    };
  }

  private async processElement(element: HTMLElement): Promise<void> {
    const item = this.adapter.extract(element);
    if (!item) {
      return;
    }

    try {
      const decision = await this.evaluate(item);
      this.evaluatedCount++;
      this.adapter.applyDecision(element, decision);

      if (decision.action === "hide") {
        this.hiddenById.set(item.id, {
          element,
          item,
          summary: {
            contentId: item.id,
            platform: item.platform,
            title: item.title,
            ...(item.source ? { source: item.source } : {}),
            url: item.url,
            reason: decision.reason,
            matchedRules: decision.matchedRules,
            hiddenAt: this.now(),
          },
        });
      } else {
        this.hiddenById.delete(item.id);
        if (this.enableInlineControls) {
          this.attachInlineControls(element, item);
        }
      }
    } catch (error) {
      this.logger.warn("Failed to process feed element", {
        contentId: item.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private attachInlineControls(element: HTMLElement, item: ContentItem): void {
    if (element.querySelector(`[${CURATE_CONTROLS_ATTR}="true"]`)) {
      return;
    }

    const doc = element.ownerDocument;
    if (!doc) {
      return;
    }

    const bar = doc.createElement("div");
    bar.setAttribute(CURATE_CONTROLS_ATTR, "true");
    bar.style.display = "inline-flex";
    bar.style.gap = "6px";
    bar.style.margin = "4px 0";
    bar.style.fontSize = "11px";
    bar.style.opacity = "0.75";

    const actions: Array<{ label: string; action: FeedbackAction }> = [
      { label: "Curate: Hide", action: "hide" },
      { label: "Dismiss", action: "dismiss" },
      { label: "Report", action: "report" },
    ];

    for (const cfg of actions) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.textContent = cfg.label;
      btn.style.cursor = "pointer";
      btn.style.border = "1px solid rgba(148, 163, 184, 0.5)";
      btn.style.borderRadius = "4px";
      btn.style.background = "transparent";
      btn.style.color = "inherit";
      btn.style.padding = "1px 6px";
      btn.style.fontSize = "11px";

      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void this.handleManualAction(element, item, cfg.action);
      });

      bar.appendChild(btn);
    }

    element.appendChild(bar);
  }

  private async handleManualAction(
    element: HTMLElement,
    item: ContentItem,
    action: FeedbackAction,
  ): Promise<void> {
    const manualDecision: FilterDecision = {
      contentId: item.id,
      action: "hide",
      matchedRules: [],
      reason: `Manually hidden via Curate (${action}).`,
    };
    this.adapter.applyDecision(element, manualDecision);
    this.hiddenById.set(item.id, {
      element,
      item,
      summary: {
        contentId: item.id,
        platform: item.platform,
        title: item.title,
        ...(item.source ? { source: item.source } : {}),
        url: item.url,
        reason: manualDecision.reason,
        matchedRules: [],
        hiddenAt: this.now(),
      },
    });
    await this.emitFeedback(item, action);
  }

  private async emitFeedback(
    item: ContentItem,
    action: FeedbackAction,
    matchedRules?: string[],
  ): Promise<void> {
    const event: FeedbackEvent = {
      id: `fb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      contentId: item.id,
      platform: item.platform,
      action,
      title: item.title,
      ...(item.description ? { description: item.description } : {}),
      ...(item.source ? { source: item.source } : {}),
      ...(matchedRules && matchedRules.length > 0 ? { matchedRules } : {}),
      createdAt: this.now(),
    };
    await this.recordFeedback(event);
  }
}
