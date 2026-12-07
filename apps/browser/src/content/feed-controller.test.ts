// @vitest-environment jsdom
import { RedditAdapter, ThreadsAdapter } from "@curate/adapters";
import type { FeedbackEvent, FilterDecision } from "@curate/domain";
import { describe, expect, it } from "vitest";
import { FeedController } from "./feed-controller.js";

function setUrl(url: string): void {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new URL(url),
  });
}

describe("FeedController native Reddit feedback tracking", () => {
  it("tracks 'Show fewer posts like this' and follow-up 'Don't recommend r/...' in Recently Hidden and local feedback", async () => {
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = `
      <main id="feed">
        <shreddit-post
          id="t3_nat01"
          post-title="Random meme from a suggested community"
          author="some_user"
          subreddit-prefixed-name="r/CryptoMoonShots"
          permalink="/r/CryptoMoonShots/comments/nat01/random_meme"
        >
          <button id="overflow-btn" type="button" aria-label="More options">...</button>
        </shreddit-post>
      </main>
      <div id="portal-root"></div>
    `;

    const recorded: FeedbackEvent[] = [];
    const controller = new FeedController({
      adapter: new RedditAdapter(),
      evaluate: async (item): Promise<FilterDecision> => ({
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Shown because no blocking rules matched.",
      }),
      recordFeedback: async (event) => {
        recorded.push(event);
      },
      now: () => "2026-12-06T15:30:00.000Z",
    });

    controller.start();
    await new Promise((r) => setTimeout(r, 15));

    // Step 1: User opens native overflow menu on the post
    const overflowBtn = document.getElementById("overflow-btn")!;
    overflowBtn.click();

    // Reddit renders overflow menu in a portal (outside the <shreddit-post> subtree)
    const portal = document.getElementById("portal-root")!;
    const showFewerBtn = document.createElement("button");
    showFewerBtn.setAttribute("role", "menuitem");
    showFewerBtn.textContent = "Show fewer posts like this";
    portal.appendChild(showFewerBtn);

    // Step 2: User clicks "Show fewer posts like this"
    showFewerBtn.click();
    await Promise.resolve();

    let status = controller.getStatus();
    expect(status.hiddenItems).toHaveLength(1);
    expect(status.hiddenItems[0]?.contentId).toBe("t3_nat01");
    expect(status.hiddenItems[0]?.reason).toContain("Show fewer posts like this");

    // Step 3: Reddit replaces the post card with a follow-up prompt ("Don't recommend r/CryptoMoonShots")
    document.getElementById("t3_nat01")?.remove();
    const banner = document.createElement("div");
    const dontRecommendBtn = document.createElement("button");
    dontRecommendBtn.textContent = "Don't recommend r/CryptoMoonShots";
    banner.appendChild(dontRecommendBtn);
    document.getElementById("feed")!.appendChild(banner);

    dontRecommendBtn.click();
    await Promise.resolve();

    status = controller.getStatus();
    // Deduplicated in Recently Hidden, with combined reason showing both steps
    expect(status.hiddenItems).toHaveLength(1);
    expect(status.hiddenItems[0]?.source).toBe("r/CryptoMoonShots");
    expect(status.hiddenItems[0]?.reason).toContain("Show fewer posts like this");
    expect(status.hiddenItems[0]?.reason).toContain("Don't recommend r/CryptoMoonShots");

    // Feedback events recorded locally for learning
    expect(recorded).toHaveLength(2);
    expect(recorded[0]?.action).toBe("not_interested");
    expect(recorded[1]?.action).toBe("not_interested");
    expect(recorded[1]?.source).toBe("r/CryptoMoonShots");

    controller.stop();
  });

  it("captures native Reddit menu clicks inside open Shadow DOM", async () => {
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = `
      <main id="feed">
        <shreddit-post
          id="t3_shadow01"
          post-title="Shadow DOM test post"
          subreddit-prefixed-name="r/funny"
          permalink="/r/funny/comments/shadow01/test"
        ></shreddit-post>
      </main>
    `;

    const post = document.getElementById("t3_shadow01")!;
    const shadow = post.attachShadow({ mode: "open" });
    const shadowBtn = document.createElement("button");
    shadowBtn.textContent = "Show fewer posts like this";
    shadow.appendChild(shadowBtn);

    const recorded: FeedbackEvent[] = [];
    const controller = new FeedController({
      adapter: new RedditAdapter(),
      evaluate: async (item) => ({
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Shown.",
      }),
      recordFeedback: async (event) => {
        recorded.push(event);
      },
      now: () => "2026-12-06T15:30:00.000Z",
    });

    controller.start();
    await new Promise((r) => setTimeout(r, 15));

    shadowBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    await Promise.resolve();

    expect(controller.getStatus().hiddenItems).toHaveLength(1);
    expect(controller.getStatus().hiddenItems[0]?.contentId).toBe("t3_shadow01");
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.action).toBe("not_interested");

    controller.stop();
  });
});

describe("FeedController native Threads feedback tracking", () => {
  it("tracks Mute, Restrict, Not interested, Block, and Report on Threads in Recently Hidden and feedback", async () => {
    setUrl("https://www.threads.net/");
    document.body.innerHTML = `
      <section id="threads-feed">
        <div data-pressable-container="true" id="post-1">
          <a href="/@spam_acc_1">spam_acc_1</a>
          <div dir="auto">Unwanted post 1</div>
          <a href="/@spam_acc_1/post/T1">1h</a>
          <div role="button" id="menu-1">More</div>
        </div>
        <div data-pressable-container="true" id="post-2">
          <a href="/@spam_acc_2">spam_acc_2</a>
          <div dir="auto">Unwanted post 2</div>
          <a href="/@spam_acc_2/post/T2">1h</a>
          <div role="button" id="menu-2">More</div>
        </div>
        <div data-pressable-container="true" id="post-3">
          <a href="/@spam_acc_3">spam_acc_3</a>
          <div dir="auto">Unwanted post 3</div>
          <a href="/@spam_acc_3/post/T3">1h</a>
          <div role="button" id="menu-3">More</div>
        </div>
        <div data-pressable-container="true" id="post-4">
          <a href="/@spam_acc_4">spam_acc_4</a>
          <div dir="auto">Unwanted post 4</div>
          <a href="/@spam_acc_4/post/T4">1h</a>
          <div role="button" id="menu-4">More</div>
        </div>
        <div data-pressable-container="true" id="post-5">
          <a href="/@spam_acc_5">spam_acc_5</a>
          <div dir="auto">Unwanted post 5</div>
          <a href="/@spam_acc_5/post/T5">1h</a>
          <div role="button" id="menu-5">More</div>
        </div>
      </section>
      <div id="threads-menu-portal"></div>
    `;

    const recorded: FeedbackEvent[] = [];
    const controller = new FeedController({
      adapter: new ThreadsAdapter(),
      evaluate: async (item) => ({
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Shown.",
      }),
      recordFeedback: async (event) => {
        recorded.push(event);
      },
      now: () => "2026-12-06T15:40:00.000Z",
    });

    controller.start();
    await new Promise((r) => setTimeout(r, 15));

    const portal = document.getElementById("threads-menu-portal")!;
    const cases: Array<{ menuId: string; label: string; expectedAction: FeedbackEvent["action"] }> =
      [
        { menuId: "menu-1", label: "Mute", expectedAction: "hide" },
        { menuId: "menu-2", label: "Restrict", expectedAction: "hide" },
        { menuId: "menu-3", label: "Not interested", expectedAction: "not_interested" },
        { menuId: "menu-4", label: "Block @spam_acc_4", expectedAction: "hide" },
        { menuId: "menu-5", label: "Report", expectedAction: "report" },
      ];

    for (const c of cases) {
      document.getElementById(c.menuId)!.click();
      portal.innerHTML = "";
      const menuItem = document.createElement("div");
      menuItem.setAttribute("tabindex", "0");
      menuItem.textContent = c.label;
      portal.appendChild(menuItem);
      menuItem.click();
      await Promise.resolve();
    }

    const status = controller.getStatus();
    expect(status.hiddenItems).toHaveLength(5);
    expect(recorded.map((r) => r.action)).toEqual([
      "hide",
      "hide",
      "not_interested",
      "hide",
      "report",
    ]);
    expect(recorded[3]?.source).toBe("@spam_acc_4");

    // Ensure unmute / unblock / unrestrict do NOT falsely trigger
    portal.innerHTML = "";
    const unmuteBtn = document.createElement("div");
    unmuteBtn.setAttribute("role", "button");
    unmuteBtn.textContent = "Unmute";
    portal.appendChild(unmuteBtn);
    unmuteBtn.click();
    await Promise.resolve();
    expect(recorded).toHaveLength(5);

    controller.stop();
  });

  it("renders a single Shadow DOM isolated Curate Dismiss pill and supports 1-click inline Undo", async () => {
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = `
      <main id="feed">
        <shreddit-post
          id="t3_clean01"
          post-title="Another clickbait topic"
          subreddit-prefixed-name="r/all"
          permalink="/r/all/comments/clean01/topic"
        ></shreddit-post>
      </main>
    `;

    const recorded: FeedbackEvent[] = [];
    const controller = new FeedController({
      adapter: new RedditAdapter(),
      evaluate: async (item) => ({
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Shown.",
      }),
      recordFeedback: async (event) => {
        recorded.push(event);
      },
      undoTimeoutMs: 5000,
      now: () => "2026-12-06T15:45:00.000Z",
    });

    controller.start();
    await new Promise((r) => setTimeout(r, 15));

    // Mounted immediately after <shreddit-post> inside an isolated Shadow DOM host
    const hosts = document.querySelectorAll('[data-curate-controls="true"]');
    expect(hosts).toHaveLength(1);
    const shadow = hosts[0]?.shadowRoot;
    expect(shadow).not.toBeNull();

    const btn = shadow!.querySelector('[data-curate-dismiss="true"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.textContent).toBe("Dismiss");
    expect(btn.querySelector("svg")).not.toBeNull();

    btn.click();
    await Promise.resolve();

    expect(controller.getStatus().hiddenItems).toHaveLength(1);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.action).toBe("dismiss");

    // Inline Undo pill appears in place of the dismissed post
    const undoBtn = shadow!.querySelector('[data-curate-undo="true"]') as HTMLButtonElement;
    expect(undoBtn).not.toBeNull();
    undoBtn.click();
    await Promise.resolve();

    expect(controller.getStatus().hiddenItems).toHaveLength(0);
    expect(recorded).toHaveLength(2);
    expect(recorded[1]?.action).toBe("restore");

    controller.stop();
  });
});
