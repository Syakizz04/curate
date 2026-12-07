import type { NativeFeedbackSignal, SiteAdapter } from "@curate/adapters";
import type { ContentItem, FeedbackAction, FeedbackEvent, FilterDecision } from "@curate/domain";
import { noopLogger, type Logger } from "@curate/shared";
import type { HiddenItemSummary, TabStatusResponse } from "../messaging/index.js";
import { createIsolatedDismissControl, type IsolatedDismissControl } from "../shared/logo.js";

const DEFAULT_UNDO_TIMEOUT_MS = 4000;

export interface FeedControllerDeps {
  adapter: SiteAdapter;
  evaluate: (item: ContentItem) => Promise<FilterDecision>;
  recordFeedback: (event: FeedbackEvent) => Promise<void>;
  logger?: Logger;
  enableInlineControls?: boolean;
  undoTimeoutMs?: number;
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
  private readonly undoTimeoutMs: number;
  private readonly now: () => string;
  private readonly hiddenById = new Map<string, TrackedHiddenEntry>();
  private readonly knownElements = new Set<HTMLElement>();
  private readonly controlsByElement = new WeakMap<HTMLElement, IsolatedDismissControl>();
  private readonly undoTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private evaluatedCount = 0;
  private stopObserving: (() => void) | null = null;
  private stopNativeFeedback: (() => void) | null = null;

  constructor(deps: FeedControllerDeps) {
    this.adapter = deps.adapter;
    this.evaluate = deps.evaluate;
    this.recordFeedback = deps.recordFeedback;
    this.logger = deps.logger ?? noopLogger;
    this.enableInlineControls = deps.enableInlineControls ?? true;
    this.undoTimeoutMs = deps.undoTimeoutMs ?? DEFAULT_UNDO_TIMEOUT_MS;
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
    for (const timer of this.undoTimers.values()) {
      clearTimeout(timer);
    }
    this.undoTimers.clear();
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

    const pendingTimer = this.undoTimers.get(contentId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.undoTimers.delete(contentId);
    }

    this.controlsByElement.get(entry.element)?.destroy();
    this.controlsByElement.delete(entry.element);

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
        this.controlsByElement.get(element)?.destroy();
        this.controlsByElement.delete(element);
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
    if (this.controlsByElement.has(element)) {
      return;
    }

    const doc = element.ownerDocument;
    if (!doc) {
      return;
    }

    const mount = this.adapter.getControlMount
      ? this.adapter.getControlMount(element)
      : { target: element, position: "append" as const };

    const control = createIsolatedDismissControl(doc, () => {
      void this.handleManualAction(element, item, "dismiss", control);
    });

    if (mount.position === "after" && mount.target.parentNode) {
      mount.target.insertAdjacentElement("afterend", control.host);
    } else {
      mount.target.appendChild(control.host);
    }

    this.controlsByElement.set(element, control);
  }

  private async handleManualAction(
    element: HTMLElement,
    item: ContentItem,
    action: FeedbackAction,
    control?: IsolatedDismissControl,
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
    // Show compact 4-second inline Undo pill immediately (zero async lag) right where the post was
    if (control) {
      if (element.contains(control.host) && element.parentNode) {
        element.insertAdjacentElement("afterend", control.host);
      }
      control.showUndoState(() => {
        void this.restoreItem(item.id);
      });
      const timer = setTimeout(() => {
        this.undoTimers.delete(item.id);
        control.destroy();
        this.controlsByElement.delete(element);
      }, this.undoTimeoutMs);
      this.undoTimers.set(item.id, timer);
    }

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
