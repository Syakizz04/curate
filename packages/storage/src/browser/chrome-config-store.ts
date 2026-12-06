export interface QuickExtensionConfig {
  enabled: boolean;
  dashboardUrl: string;
}

const DEFAULT_QUICK_CONFIG: QuickExtensionConfig = {
  enabled: true,
  dashboardUrl: "http://localhost:5173",
};

interface ChromeStorageAreaLike {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const CONFIG_KEY = "curate_quick_config";

export class ChromeConfigStore {
  private fallback: QuickExtensionConfig = { ...DEFAULT_QUICK_CONFIG };

  private getChromeArea(): ChromeStorageAreaLike | null {
    const maybeChrome = (globalThis as { chrome?: { storage?: { local?: ChromeStorageAreaLike } } })
      .chrome;
    return maybeChrome?.storage?.local ?? null;
  }

  public async get(): Promise<QuickExtensionConfig> {
    const area = this.getChromeArea();
    if (!area) {
      return { ...this.fallback };
    }
    const raw = await area.get([CONFIG_KEY]);
    const stored = raw[CONFIG_KEY] as Partial<QuickExtensionConfig> | undefined;
    return {
      ...DEFAULT_QUICK_CONFIG,
      ...stored,
    };
  }

  public async save(patch: Partial<QuickExtensionConfig>): Promise<QuickExtensionConfig> {
    const current = await this.get();
    const next: QuickExtensionConfig = { ...current, ...patch };
    const area = this.getChromeArea();
    if (!area) {
      this.fallback = next;
      return { ...next };
    }
    await area.set({ [CONFIG_KEY]: next });
    return next;
  }
}
