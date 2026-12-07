import type { ContentItem, FeedbackAction } from "@curate/domain";
import {
  BaseSiteAdapter,
  cleanText,
  createStableHash,
  resolveAbsoluteUrl,
} from "../contracts/base-adapter.js";
import type { AdapterRuntimeOptions, ControlMountPoint } from "../contracts/index.js";

const REDDIT_POST_SELECTOR = 'shreddit-post, [data-testid="post-container"], .thing.link';
const SUBREDDIT_REGEX = /\b(r\/[A-Za-z0-9_]{2,32})\b/i;

export class RedditAdapter extends BaseSiteAdapter {
  public readonly platform = "reddit" as const;

  constructor(options: AdapterRuntimeOptions = {}) {
    super(options);
  }

  public detect(): boolean {
    const host = (this.win.location?.hostname ?? "").toLowerCase();
    return host === "reddit.com" || host.endsWith(".reddit.com");
  }

  protected getItemSelector(): string {
    return REDDIT_POST_SELECTOR;
  }

  public override getControlMount(element: HTMLElement): ControlMountPoint {
    // <shreddit-post> uses named Shadow DOM slots; mounting immediately after it avoids slot hiding.
    if (element.tagName.toLowerCase() === "shreddit-post" && element.parentElement) {
      return { target: element, position: "after" };
    }
    return { target: element, position: "append" };
  }

  protected override classifyNativeAction(
    label: string,
  ): { action: FeedbackAction; label: string; extractedSource?: string } | null {
    const lower = label.toLowerCase().replace(/[’']/g, "'");
    const subMatch = label.match(SUBREDDIT_REGEX);
    const extractedSource = subMatch?.[1];

    if (lower.includes("show fewer posts like this")) {
      return {
        action: "not_interested",
        label,
        ...(extractedSource ? { extractedSource } : {}),
      };
    }

    if (
      lower.includes("don't recommend") ||
      lower.includes("dont recommend") ||
      lower.includes("do not recommend") ||
      lower.startsWith("mute r/") ||
      lower.includes("also mute") ||
      lower.includes("mute community")
    ) {
      return {
        action: "not_interested",
        label,
        ...(extractedSource ? { extractedSource } : {}),
      };
    }

    if (lower === "hide" || lower === "hide post") {
      return {
        action: "hide",
        label,
        ...(extractedSource ? { extractedSource } : {}),
      };
    }

    if (lower === "report" || lower === "report post") {
      return {
        action: "report",
        label,
        ...(extractedSource ? { extractedSource } : {}),
      };
    }

    return null;
  }

  protected override isCandidateElement(element: HTMLElement): boolean {
    if (!element.matches(REDDIT_POST_SELECTOR)) {
      return false;
    }
    // Avoid double-matching nested containers inside shreddit-post.
    const parentPost = element.parentElement?.closest(REDDIT_POST_SELECTOR);
    return parentPost === null;
  }

  protected extractUnsafe(element: HTMLElement): ContentItem | null {
    const origin = this.win.location?.origin || "https://www.reddit.com";

    const title = cleanText(
      element.getAttribute("post-title") ??
        element.querySelector('[slot="title"]')?.textContent ??
        element.querySelector('h3, a[data-click-id="body"], a.title')?.textContent,
    );

    if (!title) {
      return null;
    }

    const description = cleanText(
      element.querySelector('[slot="text-body"], [data-click-id="text"], .md')?.textContent,
    );

    const rawSource = cleanText(
      element.getAttribute("subreddit-prefixed-name") ??
        element.getAttribute("data-subreddit-prefixed") ??
        element.querySelector('a[data-testid="subreddit-name"], a.subreddit, a[href^="/r/"]')
          ?.textContent,
    );

    const rawAuthor = cleanText(
      element.getAttribute("author") ??
        element.getAttribute("data-author") ??
        element.querySelector('a[href*="/user/"], a.author')?.textContent,
    );

    const category = cleanText(
      element.querySelector("shreddit-post-flair, .linkflairlabel, [data-testid='post-flair']")
        ?.textContent,
    );

    const permalink =
      element.getAttribute("permalink") ??
      element.getAttribute("content-href") ??
      element
        .querySelector('a[slot="full-post-link"], a[data-click-id="body"], a.title')
        ?.getAttribute("href");

    const url = resolveAbsoluteUrl(permalink, origin);

    const rawId =
      element.getAttribute("id") ??
      element.getAttribute("data-fullname") ??
      element.getAttribute("thing-id") ??
      permalink ??
      `reddit-${createStableHash(`${rawSource}|${title}`)}`;

    return {
      id: cleanText(rawId),
      platform: "reddit",
      title,
      ...(description ? { description } : {}),
      ...(rawAuthor ? { author: rawAuthor } : {}),
      ...(rawSource ? { source: rawSource } : {}),
      ...(category ? { category } : {}),
      url,
    };
  }
}
