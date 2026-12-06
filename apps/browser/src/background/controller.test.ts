import type { FilterRule, SyncPayloadV1 } from "@curate/domain";
import { MemoryStorage } from "@curate/storage";
import { describe, expect, it } from "vitest";
import { isAllowedDashboardOrigin } from "../messaging/index.js";
import { BackgroundController } from "./controller.js";

const NOW = "2026-01-01T00:00:00.000Z";

function makeRule(id: string, value: string): FilterRule {
  return {
    id,
    type: "blocked_keyword",
    value,
    platforms: ["reddit", "youtube", "threads"],
    enabled: true,
    origin: "manual",
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe("apps/browser BackgroundController", () => {
  it("validates external dashboard origins strictly", async () => {
    expect(isAllowedDashboardOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedDashboardOrigin("http://127.0.0.1:4173")).toBe(true);
    expect(isAllowedDashboardOrigin("https://evil.example.com")).toBe(false);
    expect(isAllowedDashboardOrigin(undefined)).toBe(false);

    const controller = new BackgroundController({
      storage: new MemoryStorage(),
      storageBackend: "memory",
    });

    const blocked = await controller.handleExternalMessage(
      { type: "PING" },
      "https://evil.example.com",
    );
    expect(blocked.ok).toBe(false);

    const allowed = await controller.handleExternalMessage(
      { type: "PING" },
      "http://localhost:5173",
    );
    expect(allowed.ok).toBe(true);
  });

  it("evaluates content using stored rules and respects global and per-platform toggles", async () => {
    const controller = new BackgroundController({
      storage: new MemoryStorage(),
      storageBackend: "memory",
    });

    await controller.handleMessage({
      type: "UPSERT_RULE",
      payload: makeRule("r1", "gossip"),
    });

    const hidden = await controller.handleMessage({
      type: "EVALUATE_CONTENT",
      payload: {
        item: {
          id: "p1",
          platform: "reddit",
          title: "Daily celebrity gossip thread",
          url: "https://reddit.com/r/all/p1",
        },
      },
    });
    expect(hidden.ok).toBe(true);
    if (hidden.ok) {
      expect((hidden.data as { action: string }).action).toBe("hide");
    }

    await controller.handleMessage({
      type: "UPDATE_SETTINGS",
      payload: { enabled: false },
    });

    const paused = await controller.handleMessage({
      type: "EVALUATE_CONTENT",
      payload: {
        item: {
          id: "p1",
          platform: "reddit",
          title: "Daily celebrity gossip thread",
          url: "https://reddit.com/r/all/p1",
        },
      },
    });
    expect(paused.ok).toBe(true);
    if (paused.ok) {
      expect((paused.data as { action: string }).action).toBe("show");
    }
  });

  it("exports and imports versioned configuration without losing rules", async () => {
    const storageA = new MemoryStorage();
    const controllerA = new BackgroundController({
      storage: storageA,
      storageBackend: "memory",
      now: () => NOW,
    });

    await controllerA.handleMessage({
      type: "UPSERT_RULE",
      payload: makeRule("r1", "spoiler"),
    });

    const exported = await controllerA.handleMessage({ type: "EXPORT_DATA" });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const payload = exported.data as SyncPayloadV1;
    expect(payload.version).toBe(1);
    expect(payload.rules).toHaveLength(1);

    const storageB = new MemoryStorage();
    const controllerB = new BackgroundController({
      storage: storageB,
      storageBackend: "memory",
      now: () => NOW,
    });

    const imported = await controllerB.handleMessage({
      type: "IMPORT_DATA",
      payload,
    });
    expect(imported.ok).toBe(true);
    expect(await storageB.rules.list()).toHaveLength(1);
  });
});
