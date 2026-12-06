import type { FeedbackEvent, FilterRule } from "@curate/domain";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { ChromeConfigStore, IndexedDbStorage, MemoryStorage, type CurateStorage } from "./index.js";

function makeRule(id: string, value: string): FilterRule {
  return {
    id,
    type: "blocked_keyword",
    value,
    platforms: ["reddit"],
    enabled: true,
    origin: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeFeedback(id: string, createdAt: string): FeedbackEvent {
  return {
    id,
    contentId: `c-${id}`,
    platform: "reddit",
    action: "hide",
    title: `Post ${id}`,
    createdAt,
  };
}

function runStorageSuite(name: string, factory: () => CurateStorage) {
  describe(name, () => {
    it("persists and deletes rules, settings, interests, and suggestions", async () => {
      const storage = factory();
      try {
        await storage.rules.save(makeRule("r1", "gossip"));
        await storage.rules.save(makeRule("r2", "crypto"));
        expect((await storage.rules.list()).map((r) => r.id)).toEqual(["r1", "r2"]);

        await storage.rules.delete("r1");
        expect(await storage.rules.get("r1")).toBeNull();
        expect((await storage.rules.list()).map((r) => r.id)).toEqual(["r2"]);

        const settings = await storage.settings.get();
        await storage.settings.save({ ...settings, enabled: false });
        expect((await storage.settings.get()).enabled).toBe(false);

        await storage.interests.save({
          interests: [
            {
              id: "i1",
              label: "machine learning",
              platforms: ["reddit", "youtube"],
              weight: 1,
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          updatedAt: "2026-01-01T00:00:00.000Z",
        });
        expect((await storage.interests.get()).interests).toHaveLength(1);

        await storage.clearAll();
        expect(await storage.rules.list()).toEqual([]);
        expect((await storage.settings.get()).enabled).toBe(true);
      } finally {
        await storage.close();
      }
    });

    it("prunes old and excess feedback entries", async () => {
      const storage = factory();
      try {
        await storage.feedback.add(makeFeedback("f1", "2025-01-01T00:00:00.000Z"));
        await storage.feedback.add(makeFeedback("f2", "2026-01-01T00:00:00.000Z"));
        await storage.feedback.add(makeFeedback("f3", "2026-06-01T00:00:00.000Z"));

        const removedByDate = await storage.feedback.prune({
          olderThanIso: "2025-12-01T00:00:00.000Z",
        });
        expect(removedByDate).toBe(1);

        const removedByMax = await storage.feedback.prune({ maxItems: 1 });
        expect(removedByMax).toBe(1);
        expect((await storage.feedback.list()).map((f) => f.id)).toEqual(["f3"]);
      } finally {
        await storage.close();
      }
    });

    it("expires stale classification cache entries", async () => {
      const storage = factory();
      try {
        await storage.classificationCache.put({
          key: "expired",
          contentId: "c1",
          modelId: "m1",
          label: "unwanted",
          score: 0.9,
          createdAt: "2020-01-01T00:00:00.000Z",
          expiresAt: "2020-01-02T00:00:00.000Z",
        });
        await storage.classificationCache.put({
          key: "valid",
          contentId: "c2",
          modelId: "m1",
          label: "wanted",
          score: 0.9,
          createdAt: "2026-01-01T00:00:00.000Z",
          expiresAt: "2099-01-01T00:00:00.000Z",
        });

        expect(await storage.classificationCache.get("expired")).toBeNull();
        expect((await storage.classificationCache.get("valid"))?.label).toBe("wanted");
      } finally {
        await storage.close();
      }
    });
  });
}

runStorageSuite("MemoryStorage", () => new MemoryStorage());
runStorageSuite(
  "IndexedDbStorage",
  () =>
    new IndexedDbStorage({
      dbName: `curate_test_${Math.random().toString(36).slice(2)}`,
      indexedDbFactory: new IDBFactory(),
    }),
);

describe("ChromeConfigStore fallback", () => {
  it("falls back cleanly when chrome.storage is unavailable", async () => {
    const store = new ChromeConfigStore();
    expect((await store.get()).enabled).toBe(true);
    await store.save({ enabled: false, dashboardUrl: "http://localhost:4173" });
    expect(await store.get()).toEqual({
      enabled: false,
      dashboardUrl: "http://localhost:4173",
    });
  });
});
