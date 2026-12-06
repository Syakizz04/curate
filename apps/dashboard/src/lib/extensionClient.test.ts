import type { FilterRule } from "@curate/domain";
import { MemoryStorage } from "@curate/storage";
import { describe, expect, it } from "vitest";
import { ExtensionDashboardClient } from "./extensionClient.js";

describe("ExtensionDashboardClient", () => {
  it("falls back cleanly to local storage when Chrome extension is unavailable", async () => {
    const client = new ExtensionDashboardClient({
      extensionId: null,
      fallbackStorage: new MemoryStorage(),
    });

    const status = await client.connect();
    expect(status.mode).toBe("local-fallback");

    const rule: FilterRule = {
      id: "rule-1",
      type: "blocked_phrase",
      value: "celebrity gossip",
      platforms: ["reddit", "youtube"],
      enabled: true,
      origin: "manual",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    await client.upsertRule(rule);
    const state = await client.getState();
    expect(state.rules).toHaveLength(1);
    expect(state.rules[0]?.value).toBe("celebrity gossip");

    const exported = await client.exportData();
    expect(exported.version).toBe(1);
    expect(exported.rules).toHaveLength(1);

    await client.clearData("all");
    expect((await client.getState()).rules).toHaveLength(0);

    await client.importData(exported);
    expect((await client.getState()).rules).toHaveLength(1);
  });
});
