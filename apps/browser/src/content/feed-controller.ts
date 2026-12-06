import type { NativeFeedbackSignal, SiteAdapter } from "@curate/adapters";
import type { ContentItem, FeedbackAction, FeedbackEvent, FilterDecision } from "@curate/domain";
import { noopLogger, type Logger } from "@curate/shared";
import type { HiddenItemSummary, TabStatusResponse } from "../messaging/index.js";
import { createCurateLogoElement } from "../shared/logo.js";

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
  private stopNativeFeedback: (() => void) | null = null;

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
    if (this.adapter.observeNativeFeedback) {
      this.stopNativeFeedback = this.adapter.observeNativeFeedback((signal) => {
        void this.handleNativeFeedback(signal);
      });
    }
  }

  public stop(): void {
    this.stopObserving?.();
    this.stopObserving = null;
    this.stopNativeFeedback?.();
    this.stopNativeFeedback = null;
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
      hiddenItems: Array.from(this.hiddenById.values())
        .map((entry) => entry.summary)
        .reverse(),
    };
  }

  private async handleNativeFeedback(signal: NativeFeedbackSignal): Promise<void> {
    const existing = this.hiddenById.get(signal.item.id);
    const reason = existing
      ? existing.summary.reason.includes(signal.label)
        ? existing.summary.reason
        : `${existing.summary.reason.replace(/\.$/, "")} → "${signal.label}".`
      : `Hidden via ${signal.item.platform} ("${signal.label}").`;

    const mergedItem: ContentItem = {
      ...(existing?.item ?? signal.item),
      ...(signal.item.source ? { source: signal.item.source } : {}),
    };

    // Re-insert so the most recently hidden item moves to the top of Recently Hidden
    this.hiddenById.delete(signal.item.id);
    this.hiddenById.set(signal.item.id, {
      element: signal.element,
      item: mergedItem,
      summary: {
        contentId: mergedItem.id,
        platform: mergedItem.platform,
        title: mergedItem.title,
        ...(mergedItem.source ? { source: mergedItem.source } : {}),
        url: mergedItem.url,
        reason,
        matchedRules: existing?.summary.matchedRules ?? [],
        hiddenAt: this.now(),
      },
    });

    await this.emitFeedback(mergedItem, signal.action);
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
    bar.style.alignItems = "center";
    bar.style.margin = "6px 0 2px";

    const btn = doc.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-curate-dismiss", "true");
    btn.setAttribute("aria-label", "Dismiss this post with Curate");
    btn.title = "Dismiss with Curate and help learn what to filter";
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    btn.style.gap = "6px";
    btn.style.cursor = "pointer";
    btn.style.border = "1px solid rgba(148, 163, 184, 0.35)";
    btn.style.borderRadius = "999px";
    btn.style.background = "rgba(15, 23, 42, 0.06)";
    btn.style.color = "inherit";
    btn.style.padding = "3px 10px 3px 5px";
    btn.style.fontSize = "12px";
    btn.style.fontWeight = "500";
    btn.style.lineHeight = "1.2";
    btn.style.opacity = "0.82";
    btn.style.transition = "opacity 0.15s ease, border-color 0.15s ease";

    btn.addEventListener("mouseenter", () => {
      btn.style.opacity = "1";
      btn.style.borderColor = "rgba(59, 130, 246, 0.7)";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.opacity = "0.82";
      btn.style.borderColor = "rgba(148, 163, 184, 0.35)";
    });

    const logo = createCurateLogoElement(doc, 16);
    const label = doc.createElement("span");
    label.textContent = "Dismiss";

    btn.appendChild(logo);
    btn.appendChild(label);

    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void this.handleManualAction(element, item, "dismiss");
    });

    bar.appendChild(btn);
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
