export const ALL_PLATFORMS = ["reddit", "youtube", "threads"] as const;

export type Platform = (typeof ALL_PLATFORMS)[number];

export function isPlatform(value: unknown): value is Platform {
  return typeof value === "string" && (ALL_PLATFORMS as readonly string[]).includes(value);
}

export interface ContentItem {
  id: string;
  platform: Platform;
  title: string;
  description?: string;
  author?: string;
  source?: string;
  category?: string;
  url: string;
}
