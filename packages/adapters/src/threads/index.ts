import type { ContentItem } from "@curate/domain";
import {
  BaseSiteAdapter,
  cleanText,
  createStableHash,
  resolveAbsoluteUrl,
} from "../contracts/base-adapter.js";
import type { AdapterRuntimeOptions } from "../contracts/index.js";

const THREADS_POST_SELECTOR =
  'article, [data-pressable-container="true"], [data-testid="thread-post"]';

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
      if (node.closest('a[href^="/@"]')) {
        continue;
      }
      const text = cleanText(node.textContent);
      if (
        text.length >= 2 &&
        text !== rawAuthor &&
        text !== normalizedHandle &&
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
