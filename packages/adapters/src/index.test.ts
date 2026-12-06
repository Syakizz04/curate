// @vitest-environment jsdom
import { createFilteringEngine } from "@curate/core";
import type { FilterRule } from "@curate/domain";
import { describe, expect, it, vi } from "vitest";
import {
  CURATE_ATTR_HIDDEN,
  RedditAdapter,
  ThreadsAdapter,
  YouTubeAdapter,
  detectSiteAdapter,
} from "./index.js";

const NOW = "2026-01-01T00:00:00.000Z";

function makeRule(
  id: string,
  type: FilterRule["type"],
  value: string,
  platforms: FilterRule["platforms"] = ["reddit", "youtube", "threads"],
): FilterRule {
  return {
    id,
    type,
    value,
    platforms,
    enabled: true,
    origin: "manual",
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function setUrl(url: string): void {
  window.history.replaceState({}, "", "/");
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new URL(url),
  });
}

describe("@curate/adapters RedditAdapter", () => {
  it("extracts posts, filters via shared engine, hides, and restores cleanly", () => {
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = `
      <main id="feed">
        <shreddit-post
          id="t3_ml001"
          post-title="Understanding transformer attention"
          author="researcher"
          subreddit-prefixed-name="r/MachineLearning"
          permalink="/r/MachineLearning/comments/ml001/test"
        >
          <div slot="text-body">Deep dive into attention.</div>
          <shreddit-post-flair>Research</shreddit-post-flair>
        </shreddit-post>
        <shreddit-post
          id="t3_cg002"
          post-title="Huge Crypto Giveaway now"
          author="spammer"
          subreddit-prefixed-name="r/CryptoMoonShots"
          permalink="/r/CryptoMoonShots/comments/cg002/spam"
        ></shreddit-post>
      </main>
    `;

    const adapter = new RedditAdapter();
    expect(adapter.detect()).toBe(true);
    expect(detectSiteAdapter()?.platform).toBe("reddit");

    const engine = createFilteringEngine();
    const rules = [makeRule("r1", "blocked_phrase", "crypto giveaway", ["reddit"])];

    const seen: HTMLElement[] = [];
    const disconnect = adapter.observe((el) => {
      seen.push(el);
      const item = adapter.extract(el);
      if (item) {
        adapter.applyDecision(el, engine.evaluate(item, rules));
      }
    });

    expect(seen).toHaveLength(2);
    const keepEl = document.getElementById("t3_ml001")!;
    const hideEl = document.getElementById("t3_cg002")!;
    expect(keepEl.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    expect(hideEl.getAttribute(CURATE_ATTR_HIDDEN)).toBe("true");
    expect(hideEl.style.display).toBe("none");

    // Manual restoration unhides and prevents re-hiding
    adapter.restore(hideEl);
    expect(hideEl.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    expect(hideEl.style.display).not.toBe("none");

    const extracted = adapter.extract(keepEl);
    expect(extracted).toMatchObject({
      id: "t3_ml001",
      platform: "reddit",
      source: "r/MachineLearning",
      author: "researcher",
      category: "Research",
    });

    disconnect();
  });

  it("handles dynamic content loading via MutationObserver without duplicate processing", async () => {
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = `<main id="feed"></main>`;
    const feed = document.getElementById("feed")!;

    const adapter = new RedditAdapter();
    const callback = vi.fn();
    const disconnect = adapter.observe(callback);

    const post = document.createElement("shreddit-post");
    post.setAttribute("id", "t3_dyn1");
    post.setAttribute("post-title", "Dynamic post");
    feed.appendChild(post);

    await Promise.resolve();
    expect(callback).toHaveBeenCalledTimes(1);

    // Triggering unrelated DOM mutation must not reprocess the identical post
    const badge = document.createElement("span");
    badge.textContent = "updated";
    post.appendChild(badge);
    await Promise.resolve();
    expect(callback).toHaveBeenCalledTimes(1);

    // Removing the element before extraction fails gracefully
    post.remove();
    expect(adapter.extract(post)).toBeNull();

    disconnect();
  });
});

describe("@curate/adapters YouTubeAdapter", () => {
  it("extracts recommendations, filters by channel/title, and handles yt-navigate-finish", () => {
    setUrl("https://www.youtube.com/");
    document.body.innerHTML = `
      <div id="contents">
        <ytd-rich-item-renderer id="v1">
          <a id="video-title-link" href="/watch?v=abc123" title="TypeScript Deep Dive">TypeScript Deep Dive</a>
          <ytd-channel-name><a href="/@tsdev">TS Dev</a></ytd-channel-name>
        </ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="v2">
          <a id="video-title-link" href="/watch?v=bad999" title="Daily Drama">Daily Drama</a>
          <ytd-channel-name><a href="/@clickbait">Clickbait Daily</a></ytd-channel-name>
        </ytd-rich-item-renderer>
      </div>
    `;

    const onNavigate = vi.fn();
    const adapter = new YouTubeAdapter({ onNavigate });
    expect(adapter.detect()).toBe(true);

    const engine = createFilteringEngine();
    const rules = [makeRule("yt1", "blocked_source", "Clickbait Daily", ["youtube"])];

    const disconnect = adapter.observe((el) => {
      const item = adapter.extract(el);
      if (item) {
        adapter.applyDecision(el, engine.evaluate(item, rules));
      }
    });

    const v1 = document.getElementById("v1")!;
    const v2 = document.getElementById("v2")!;
    expect(adapter.extract(v1)?.id).toBe("yt:abc123");
    expect(v1.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    expect(v2.getAttribute(CURATE_ATTR_HIDDEN)).toBe("true");

    // Simulate YouTube SPA navigation
    setUrl("https://www.youtube.com/watch?v=abc123");
    window.dispatchEvent(new Event("yt-navigate-finish"));
    expect(onNavigate).toHaveBeenCalledWith("https://www.youtube.com/watch?v=abc123");

    disconnect();
  });
});

describe("@curate/adapters ThreadsAdapter", () => {
  it("extracts posts from threads.net and threads.com and tolerates malformed elements", () => {
    setUrl("https://www.threads.net/");
    document.body.innerHTML = `
      <section>
        <article id="th1">
          <a href="/@tech_builder">tech_builder</a>
          <div dir="auto">Building clean local-first tools in TypeScript</div>
          <a href="/@tech_builder/post/P100">1h</a>
        </article>
        <article id="th2">
          <a href="/@drama_alerts">drama_alerts</a>
          <div dir="auto">Celebrity gossip update</div>
          <a href="/@drama_alerts/post/P200">2h</a>
        </article>
        <article id="th-malformed"></article>
      </section>
    `;

    const adapter = new ThreadsAdapter();
    expect(adapter.detect()).toBe(true);

    const engine = createFilteringEngine();
    const rules = [makeRule("th-r1", "blocked_source", "@drama_alerts", ["threads"])];

    const disconnect = adapter.observe((el) => {
      const item = adapter.extract(el);
      if (item) {
        adapter.applyDecision(el, engine.evaluate(item, rules));
      }
    });

    const th1 = document.getElementById("th1")!;
    const th2 = document.getElementById("th2")!;
    const malformed = document.getElementById("th-malformed")!;

    expect(adapter.extract(th1)).toMatchObject({
      id: "threads:P100",
      platform: "threads",
      author: "@tech_builder",
      source: "@tech_builder",
    });
    expect(adapter.extract(malformed)).toBeNull();
    expect(th1.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    expect(th2.getAttribute(CURATE_ATTR_HIDDEN)).toBe("true");

    disconnect();
  });

  it("strips Threads UI chrome like Translate, Follow, timestamps, and buttons from extracted text", () => {
    setUrl("https://www.threads.net/");
    document.body.innerHTML = `
      <section>
        <article id="th-ui">
          <a href="/@my_user">my_user</a>
          <div dir="auto">2h</div>
          <div dir="auto">Actual post body about Rust async runtimes</div>
          <div dir="auto">Translate</div>
          <button type="button"><span dir="auto">Follow</span></button>
          <div role="button"><span dir="auto">Reply</span></div>
          <div dir="auto">142</div>
          <a href="/@my_user/post/P300">2h</a>
        </article>
      </section>
    `;

    const adapter = new ThreadsAdapter();
    const extracted = adapter.extract(document.getElementById("th-ui")!);
    expect(extracted?.title).toBe("Actual post body about Rust async runtimes");
    expect(extracted?.description).toBeUndefined();
  });
});
