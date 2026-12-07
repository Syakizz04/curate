import type { ContentItem, FeedbackAction, FilterDecision, Platform } from "@curate/domain";
import type {
  AdapterRuntimeOptions,
  ControlMountPoint,
  NativeFeedbackSignal,
  SiteAdapter,
} from "../contracts/index.js";

export const CURATE_ATTR_HIDDEN = "data-curate-hidden";
export const CURATE_ATTR_PREV_DISPLAY = "data-curate-prev-display";
export const CURATE_ATTR_CONTENT_ID = "data-curate-content-id";
export const CURATE_ATTR_REASON = "data-curate-reason";
export const CURATE_ATTR_RESTORED = "data-curate-restored";

export function cleanText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function resolveAbsoluteUrl(href: string | null | undefined, baseOrigin: string): string {
  if (!href) {
    return baseOrigin;
  }
  try {
    return new URL(href, baseOrigin).toString();
  } catch {
    return baseOrigin;
  }
}

export function createStableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Tracks processed DOM elements by content signature so that:
 * - Unchanged elements are not processed repeatedly.
 * - Recycled SPA DOM nodes whose content changed are re-processed cleanly.
 */
export class ElementSignatureTracker {
  private readonly seen = new WeakMap<HTMLElement, string>();

  public shouldProcess(element: HTMLElement, signature: string): boolean {
    if (!element.isConnected) {
      return false;
    }
    const previous = this.seen.get(element);
    if (previous === signature) {
      return false;
    }
    this.seen.set(element, signature);
    return true;
  }

  public clear(element: HTMLElement): void {
    this.seen.delete(element);
  }
}

function isHtmlElement(value: unknown): value is HTMLElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodeType" in value &&
    (value as { nodeType: unknown }).nodeType === 1 &&
    "style" in value &&
    "matches" in value
  );
}

export abstract class BaseSiteAdapter implements SiteAdapter {
  public abstract readonly platform: Platform;
  protected readonly doc: Document;
  protected readonly win: Window;
  protected readonly root: ParentNode;
  protected readonly onNavigate: ((newHref: string) => void) | undefined;
  private readonly tracker = new ElementSignatureTracker();

  constructor(options: AdapterRuntimeOptions = {}) {
    this.doc = options.document ?? globalThis.document;
    this.win = options.window ?? globalThis.window;
    this.root = options.root ?? this.doc;
    this.onNavigate = options.onNavigate;
  }

  public abstract detect(): boolean;

  protected abstract getItemSelector(): string;

  protected abstract extractUnsafe(element: HTMLElement): ContentItem | null;

  protected getNavigationEvents(): readonly string[] {
    return ["popstate"];
  }

  public getControlMount(element: HTMLElement): ControlMountPoint {
    return { target: element, position: "append" };
  }

  /**
   * Override in platform adapters to classify clicks on native site controls
   * (e.g., Reddit "Show fewer posts like this" / "Don't recommend ...", YouTube "Not interested").
   */
  protected classifyNativeAction(
    _label: string,
    _target: HTMLElement,
  ): { action: FeedbackAction; label: string; extractedSource?: string } | null {
    return null;
  }

  /**
   * Observes native platform feedback actions (Hide, Show fewer posts like this,
   * Don't recommend, Mute, Report) including controls inside open Shadow DOM or portaled menus.
   */
  public observeNativeFeedback(callback: (signal: NativeFeedbackSignal) => void): () => void {
    const INTERACTION_TTL_MS = 60_000;
    let lastInteracted: { item: ContentItem; element: HTMLElement; timestamp: number } | null =
      null;

    const findPostInPath = (path: EventTarget[]): HTMLElement | null => {
      const selector = this.getItemSelector();
      for (const node of path) {
        if (!isHtmlElement(node)) continue;
        if (this.isCandidateElement(node)) {
          return node;
        }
        const closest = node.closest(selector);
        if (isHtmlElement(closest) && this.isCandidateElement(closest)) {
          return closest;
        }
      }
      return null;
    };

    const findInteractiveLabel = (
      path: EventTarget[],
    ): { el: HTMLElement; label: string } | null => {
      for (const node of path) {
        if (!isHtmlElement(node)) continue;
        // Ignore Curate's own inline controls so they aren't double-counted as native actions
        if (node.closest('[data-curate-controls="true"]')) {
          return null;
        }
        const tag = node.tagName.toLowerCase();
        const role = (node.getAttribute("role") ?? "").toLowerCase();
        const isInteractive =
          tag === "button" ||
          tag === "a" ||
          tag === "li" ||
          tag === "faceplate-tracker" ||
          tag === "tp-yt-paper-item" ||
          tag === "ytd-menu-service-item-renderer" ||
          role === "menuitem" ||
          role === "button" ||
          role === "option" ||
          node.getAttribute("tabindex") === "0";

        if (!isInteractive) continue;

        const text = cleanText(
          node.getAttribute("aria-label") || node.getAttribute("title") || node.textContent,
        );
        if (text.length > 0 && text.length <= 160) {
          return { el: node, label: text };
        }
      }
      return null;
    };

    const handleClick = (event: Event) => {
      try {
        const path = typeof event.composedPath === "function" ? event.composedPath() : [];
        const fallbackTarget = event.target ? [event.target] : [];
        const fullPath = path.length > 0 ? path : fallbackTarget;

        // Track which feed post the user is currently interacting with (even before a portaled menu opens)
        const postEl = findPostInPath(fullPath);
        if (postEl) {
          const extracted = this.extract(postEl);
          if (extracted) {
            lastInteracted = {
              item: extracted,
              element: postEl,
              timestamp: Date.now(),
            };
          }
        }

        const interactive = findInteractiveLabel(fullPath);
        if (!interactive) {
          return;
        }

        const classified = this.classifyNativeAction(interactive.label, interactive.el);
        if (!classified) {
          return;
        }

        let resolvedElement: HTMLElement | null = postEl;
        let resolvedItem: ContentItem | null = postEl ? this.extract(postEl) : null;

        if (
          !resolvedItem &&
          lastInteracted &&
          Date.now() - lastInteracted.timestamp <= INTERACTION_TTL_MS
        ) {
          resolvedItem = lastInteracted.item;
          resolvedElement = lastInteracted.element;
        }

        if (!resolvedItem && classified.extractedSource) {
          resolvedItem = {
            id: `${this.platform}:source:${createStableHash(classified.extractedSource)}`,
            platform: this.platform,
            title: classified.label,
            source: classified.extractedSource,
            url: this.win.location?.href || "",
          };
          resolvedElement = interactive.el;
        }

        if (!resolvedItem || !resolvedElement) {
          return;
        }

        const enrichedItem: ContentItem =
          classified.extractedSource && !resolvedItem.source
            ? { ...resolvedItem, source: classified.extractedSource }
            : classified.extractedSource
              ? { ...resolvedItem, source: classified.extractedSource }
              : resolvedItem;

        // Refresh timestamp so follow-up clicks (e.g. "Show fewer posts" -> "Don't recommend r/x") stay linked
        lastInteracted = {
          item: enrichedItem,
          element: resolvedElement,
          timestamp: Date.now(),
        };

        callback({
          item: enrichedItem,
          element: resolvedElement,
          action: classified.action,
          label: classified.label,
        });
      } catch {
        // Never allow native feedback observation to interfere with page interactions.
      }
    };

    this.doc.addEventListener("click", handleClick, true);
    return () => {
      this.doc.removeEventListener("click", handleClick, true);
    };
  }

  protected isCandidateElement(element: HTMLElement): boolean {
    return element.matches(this.getItemSelector());
  }

  public extract(element: HTMLElement): ContentItem | null {
    if (!element.isConnected) {
      return null;
    }
    try {
      return this.extractUnsafe(element);
    } catch {
      return null;
    }
  }

  public observe(callback: (element: HTMLElement) => void): () => void {
    const selector = this.getItemSelector();
    let lastHref = this.win.location?.href ?? "";

    const emitIfFresh = (element: HTMLElement) => {
      if (!element.isConnected) {
        return;
      }
      const item = this.extract(element);
      if (!item) {
        return;
      }
      const signature = `${item.id}|${item.title}|${item.source ?? ""}`;
      if (!this.tracker.shouldProcess(element, signature)) {
        return;
      }
      try {
        callback(element);
      } catch {
        // Never allow a callback error to break MutationObserver handling.
      }
    };

    const scanContainer = (container: ParentNode) => {
      try {
        if (isHtmlElement(container) && this.isCandidateElement(container)) {
          emitIfFresh(container);
        }
        const nodes = container.querySelectorAll(selector);
        for (const node of nodes) {
          if (isHtmlElement(node) && this.isCandidateElement(node)) {
            emitIfFresh(node);
          }
        }
      } catch {
        // Fail gracefully if DOM structure or selectors change unexpectedly.
      }
    };

    scanContainer(this.root);

    const observeTarget =
      this.root === this.doc ? (this.doc.body ?? this.doc.documentElement) : this.root;

    const winWithGlobals = this.win as Window & typeof globalThis;
    const ObserverCtor = winWithGlobals.MutationObserver ?? globalThis.MutationObserver;
    let observer: MutationObserver | null = null;

    if (observeTarget && ObserverCtor) {
      observer = new ObserverCtor((mutations: MutationRecord[]) => {
        const currentHref = this.win.location?.href ?? "";
        if (currentHref !== lastHref) {
          lastHref = currentHref;
          this.onNavigate?.(currentHref);
        }

        for (const mutation of mutations) {
          if (mutation.type === "childList") {
            for (const added of mutation.addedNodes) {
              if (isHtmlElement(added)) {
                scanContainer(added);
              }
            }
          } else if (mutation.type === "attributes" && isHtmlElement(mutation.target)) {
            const candidate = mutation.target.closest(selector);
            if (isHtmlElement(candidate) && this.isCandidateElement(candidate)) {
              emitIfFresh(candidate);
            }
          }
        }
      });

      observer.observe(observeTarget, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["href", "post-title", "id"],
      });
    }

    const handleNavigation = () => {
      const currentHref = this.win.location?.href ?? "";
      if (currentHref !== lastHref) {
        lastHref = currentHref;
        this.onNavigate?.(currentHref);
      }
      scanContainer(this.root);
    };

    const navEvents = this.getNavigationEvents();
    for (const eventName of navEvents) {
      this.win.addEventListener(eventName, handleNavigation);
    }

    return () => {
      observer?.disconnect();
      for (const eventName of navEvents) {
        this.win.removeEventListener(eventName, handleNavigation);
      }
    };
  }

  public applyDecision(element: HTMLElement, decision: FilterDecision): void {
    if (!element.isConnected) {
      return;
    }

    if (element.getAttribute(CURATE_ATTR_RESTORED) === "true") {
      return;
    }

    if (decision.action === "hide") {
      if (element.getAttribute(CURATE_ATTR_HIDDEN) !== "true") {
        element.setAttribute(CURATE_ATTR_PREV_DISPLAY, element.style.display || "");
      }
      element.style.setProperty("display", "none", "important");
      element.setAttribute(CURATE_ATTR_HIDDEN, "true");
      element.setAttribute(CURATE_ATTR_CONTENT_ID, decision.contentId);
      element.setAttribute(CURATE_ATTR_REASON, decision.reason);
    } else if (element.getAttribute(CURATE_ATTR_HIDDEN) === "true") {
      this.unhideElement(element);
    }
  }

  public restore(element: HTMLElement): void {
    if (!element.isConnected) {
      return;
    }
    this.unhideElement(element);
    element.setAttribute(CURATE_ATTR_RESTORED, "true");
    this.tracker.clear(element);
  }

  private unhideElement(element: HTMLElement): void {
    const previousDisplay = element.getAttribute(CURATE_ATTR_PREV_DISPLAY) ?? "";
    if (previousDisplay) {
      element.style.display = previousDisplay;
    } else {
      element.style.removeProperty("display");
    }
    element.removeAttribute(CURATE_ATTR_HIDDEN);
    element.removeAttribute(CURATE_ATTR_PREV_DISPLAY);
    element.removeAttribute(CURATE_ATTR_REASON);
  }
}
