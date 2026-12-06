import type { Platform } from "../content/index.js";

export interface InterestItem {
  id: string;
  label: string;
  platforms: Platform[];
  weight: number;
  createdAt: string;
}

export interface InterestProfile {
  interests: InterestItem[];
  updatedAt: string;
}

export interface PlatformSettings {
  enabled: boolean;
}

export interface DataRetentionSettings {
  feedbackRetentionDays: number;
  maxFeedbackItems: number;
}

export interface AiSettings {
  experimentalEnabled: boolean;
  modelId: string;
  hideThreshold: number;
}

export interface AppSettings {
  enabled: boolean;
  platforms: Record<Platform, PlatformSettings>;
  retention: DataRetentionSettings;
  ai: AiSettings;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export function createDefaultSettings(now = new Date().toISOString()): AppSettings {
  return {
    enabled: true,
    platforms: {
      reddit: { enabled: true },
      youtube: { enabled: true },
      threads: { enabled: true },
    },
    retention: {
      feedbackRetentionDays: 90,
      maxFeedbackItems: 2000,
    },
    ai: {
      experimentalEnabled: false,
      modelId: "intfloat/multilingual-e5-small",
      hideThreshold: 0.78,
    },
    onboardingCompleted: false,
    updatedAt: now,
  };
}

export function createDefaultInterestProfile(now = new Date().toISOString()): InterestProfile {
  return {
    interests: [],
    updatedAt: now,
  };
}
