import type { ContentItem, FeedbackAction } from "@curate/domain";
import {
  BaseSiteAdapter,
  cleanText,
  createStableHash,
  resolveAbsoluteUrl,
} from "../contracts/base-adapter.js";
import type { AdapterRuntimeOptions, ControlMountPoint } from "../contracts/index.js";

const THREADS_POST_SELECTOR =
  'article, [role="article"], [data-pressable-container="true"], [data-testid="thread-post"]';
const THREADS_HANDLE_REGEX = /(@[A-Za-z0-9._]{1,32})/;

const THREADS_UI_CHROME_EXACT = new Set([
  "translate",
  "see translation",
  "see original",
  "translated",
  "follow",
  "following",
  "followed",
  "reply",
  "replies",
  "repost",
  "reposted",
  "like",
  "likes",
  "share",
  "more",
  "sponsored",
  "verified",
  "edited",
  "pinned",
  "author",
  "dismiss",
  "mute",
  "restrict",
  "block",
  "report",
  "hide",
  "not interested",
  "just now",
  "now",
]);

const RELATIVE_TIME_REGEX = /^\d+\s*(?:s|sec|m|min|h|hr|d|w|mo|y)$/i;
const PURE_COUNTER_REGEX = /^\d+(?:[.,]\d+)?\s*[kmb]?$/i;

function isThreadsUiChromeText(text: string): boolean {
  const lower = text.toLowerCase().trim();
  if (lower.length < 2) {
    return true;
  }
  if (THREADS_UI_CHROME_EXACT.has(lower)) {
    return true;
  }
  if (RELATIVE_TIME_REGEX.test(lower) || PURE_COUNTER_REGEX.test(lower)) {
    return true;
  }
  if (lower.startsWith("reposted by ") || lower.startsWith("replying to ")) {
    return true;
  }
  return false;
}

function extractThreadsPostId(urlString: string): string | null {
  try {
    const parsed = new URL(urlString);
    const match = parsed.pathname.match(/\/post\/([A-Za-z0-9_-]+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function extractHandleFromHref(href: string | null | undefined): string {
  if (!href) {
    return "";
  }
  const match = href.match(/\/(@[^/?#]+)/);
  return match?.[1] ?? "";
}

export class ThreadsAdapter extends BaseSiteAdapter {
  public readonly platform = "threads" as const;

  constructor(options: AdapterRuntimeOptions = {}) {
    super(options);
  }

  public detect(): boolean {
    const host = (this.win.location?.hostname ?? "").toLowerCase();
    return (
      host === "threads.net" ||
      host.endsWith(".threads.net") ||
      host === "threads.com" ||
      host.endsWith(".threads.com")
    );
  }

  protected getItemSelector(): string {
    return THREADS_POST_SELECTOR;
  }

  public override getControlMount(element: HTMLElement): ControlMountPoint {
    // Mount outside pressable wrappers when possible so clicking Dismiss never triggers post navigation.
    if (element.getAttribute("data-pressable-container") === "true" && element.parentElement) {
      return { target: element, position: "after" };
    }
    return { target: element, position: "append" };
  }

  protected override classifyNativeAction(
    label: string,
  ): { action: FeedbackAction; label: string; extractedSource?: string } | null {
    const lower = label.toLowerCase().replace(/[’']/g, "'");
    const handleMatch = label.match(THREADS_HANDLE_REGEX);
    const extractedSource = handleMatch?.[1];
    const extra = extractedSource ? { extractedSource } : {};

    if (
      lower === "not interested" ||
      lower.includes("not interested") ||
      lower.includes("show less")
    ) {
      return { action: "not_interested", label, ...extra };
    }

    if (lower === "mute" || lower.startsWith("mute ")) {
      return { action: "hide", label, ...extra };
    }

    if (lower === "restrict" || lower.startsWith("restrict ")) {
      return { action: "hide", label, ...extra };
    }

    if (lower === "block" || lower.startsWith("block ")) {
      return { action: "hide", label, ...extra };
    }

    if (lower === "hide" || lower === "hide post") {
      return { action: "hide", label, ...extra };
    }

    if (lower === "report" || lower.startsWith("report ")) {
      return { action: "report", label, ...extra };
    }

    return null;
  }

  protected override isCandidateElement(element: HTMLElement): boolean {
    if (!element.matches(THREADS_POST_SELECTOR)) {
      return false;
    }
    const parentPost = element.parentElement?.closest(THREADS_POST_SELECTOR);
    return parentPost === null;
  }

  protected extractUnsafe(element: HTMLElement): ContentItem | null {
    const origin = this.win.location?.origin || "https://www.threads.net";

    const authorLink = element.querySelector('a[href^="/@"], [data-testid="post-author"]');
    const handleFromHref = extractHandleFromHref(authorLink?.getAttribute("href"));
    const rawAuthor = cleanText(handleFromHref || authorLink?.textContent);
    const normalizedHandle = rawAuthor && !rawAuthor.startsWith("@") ? `@${rawAuthor}` : rawAuthor;

    const textCandidates: string[] = [];
    const bodyNodes = element.querySelectorAll('[data-testid="post-text"], [dir="auto"], p');
    for (const node of bodyNodes) {
      if (
        node.closest(
          'a[href^="/@"], button, [role="button"], [role="menuitem"], time, [data-curate-controls="true"]',
        )
      ) {
        continue;
      }
      const text = cleanText(node.textContent);
      if (
        text.length >= 2 &&
        text !== rawAuthor &&
        text !== normalizedHandle &&
        !isThreadsUiChromeText(text) &&
        !textCandidates.includes(text)
      ) {
        textCandidates.push(text);
      }
    }

    const title = textCandidates[0] ?? "";
    if (!title) {
      return null;
    }

    const description = textCandidates.slice(1).join(" ");

    const postLink = element.querySelector('a[href*="/post/"]');
    const url = resolveAbsoluteUrl(postLink?.getAttribute("href"), origin);

    const postId = extractThreadsPostId(url);
    const id = postId
      ? `threads:${postId}`
      : `threads:${createStableHash(`${normalizedHandle}|${title}`)}`;

    return {
      id,
      platform: "threads",
      title,
      ...(description ? { description } : {}),
      ...(normalizedHandle ? { author: normalizedHandle, source: normalizedHandle } : {}),
      url,
    };
  }
}
