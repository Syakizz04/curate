import type { ContentItem, FeedbackAction } from "@curate/domain";
import {
  BaseSiteAdapter,
  cleanText,
  createStableHash,
  resolveAbsoluteUrl,
} from "../contracts/base-adapter.js";
import type { AdapterRuntimeOptions, ControlMountPoint } from "../contracts/index.js";

const YOUTUBE_ITEM_SELECTOR = [
  "ytd-rich-item-renderer",
  "ytd-video-renderer",
  "ytd-compact-video-renderer",
  "ytd-grid-video-renderer",
  "ytd-reel-item-renderer",
].join(", ");

function extractYouTubeVideoId(urlString: string): string | null {
  try {
    const parsed = new URL(urlString);
    const v = parsed.searchParams.get("v");
    if (v) {
      return v;
    }
    const shortsMatch = parsed.pathname.match(/\/shorts\/([A-Za-z0-9_-]+)/);
    if (shortsMatch?.[1]) {
      return shortsMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

export class YouTubeAdapter extends BaseSiteAdapter {
  public readonly platform = "youtube" as const;

  constructor(options: AdapterRuntimeOptions = {}) {
    super(options);
  }

  public detect(): boolean {
    const host = (this.win.location?.hostname ?? "").toLowerCase();
    return host === "youtube.com" || host.endsWith(".youtube.com");
  }

  protected getItemSelector(): string {
    return YOUTUBE_ITEM_SELECTOR;
  }

  protected override getNavigationEvents(): readonly string[] {
    return ["popstate", "yt-navigate-finish"];
  }

  public override getControlMount(element: HTMLElement): ControlMountPoint {
    // Mount inside metadata container on horizontal flex video renderers so card alignment stays intact.
    const meta = element.querySelector("#meta, .details, #details");
    if (meta instanceof HTMLElement) {
      return { target: meta, position: "append" };
    }
    return { target: element, position: "append" };
  }

  protected override classifyNativeAction(
    label: string,
  ): { action: FeedbackAction; label: string } | null {
    const lower = label.toLowerCase().replace(/[’']/g, "'");
    if (
      lower === "not interested" ||
      lower.includes("don't recommend channel") ||
      lower.includes("dont recommend channel")
    ) {
      return { action: "not_interested", label };
    }
    if (lower === "report") {
      return { action: "report", label };
    }
    return null;
  }

  protected override isCandidateElement(element: HTMLElement): boolean {
    if (!element.matches(YOUTUBE_ITEM_SELECTOR)) {
      return false;
    }
    const parentItem = element.parentElement?.closest(YOUTUBE_ITEM_SELECTOR);
    return parentItem === null;
  }

  protected extractUnsafe(element: HTMLElement): ContentItem | null {
    const origin = this.win.location?.origin || "https://www.youtube.com";

    const titleEl = element.querySelector(
      "#video-title, #video-title-link, a#video-title, h3 a, span#video-title",
    );
    const title = cleanText(titleEl?.getAttribute("title") ?? titleEl?.textContent);
    if (!title) {
      return null;
    }

    const linkEl =
      element.querySelector("a#video-title-link, a#video-title, a#thumbnail, h3 a") ?? titleEl;
    const href = linkEl?.getAttribute("href");
    const url = resolveAbsoluteUrl(href, origin);

    const source = cleanText(
      element.querySelector(
        "ytd-channel-name a, ytd-channel-name #text, #channel-name a, #channel-name #text, .ytd-channel-name",
      )?.textContent,
    );

    const description = cleanText(
      element.querySelector("#description-text, .metadata-snippet-text, #metadata-line")
        ?.textContent,
    );

    const badgeCategory = cleanText(
      element.querySelector("ytd-badge-supported-renderer, .badge-style-type-ad")?.textContent,
    );

    const videoId = extractYouTubeVideoId(url);
    const id = videoId ? `yt:${videoId}` : `yt:${createStableHash(`${source}|${title}`)}`;

    return {
      id,
      platform: "youtube",
      title,
      ...(description ? { description } : {}),
      ...(source ? { source, author: source } : {}),
      ...(badgeCategory ? { category: badgeCategory } : {}),
      url,
    };
  }
}
