export * from "./contracts/index.js";
export * from "./contracts/base-adapter.js";
export * from "./reddit/index.js";
export * from "./youtube/index.js";
export * from "./threads/index.js";

import type { AdapterRuntimeOptions, SiteAdapter } from "./contracts/index.js";
import { RedditAdapter } from "./reddit/index.js";
import { ThreadsAdapter } from "./threads/index.js";
import { YouTubeAdapter } from "./youtube/index.js";

export function createAllAdapters(options: AdapterRuntimeOptions = {}): SiteAdapter[] {
  return [new RedditAdapter(options), new YouTubeAdapter(options), new ThreadsAdapter(options)];
}

export function detectSiteAdapter(options: AdapterRuntimeOptions = {}): SiteAdapter | null {
  for (const adapter of createAllAdapters(options)) {
    if (adapter.detect()) {
      return adapter;
    }
  }
  return null;
}
