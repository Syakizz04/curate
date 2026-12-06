import { detectSiteAdapter } from "@curate/adapters";
import type { ContentItem, FeedbackEvent, FilterDecision } from "@curate/domain";
import { createLogger } from "@curate/shared";
import type {
  ContentScriptRequest,
  ExtensionRequest,
  ExtensionResponse,
  TabStatusResponse,
} from "../messaging/index.js";
import { FeedController } from "./feed-controller.js";

const logger = createLogger({ scope: "browser:content", minLevel: "info" });

function sendToBackground<T>(request: ExtensionRequest): Promise<ExtensionResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(request, (response: ExtensionResponse<T> | undefined) => {
      if (chrome.runtime.lastError || !response) {
        resolve({
          ok: false,
          error: {
            code: "MESSAGING_ERROR",
            message: chrome.runtime.lastError?.message ?? "Background unavailable.",
          },
        });
        return;
      }
      resolve(response);
    });
  });
}

const adapter = detectSiteAdapter({
  onNavigate: () => {
    void feedController?.refreshAll();
  },
});

let feedController: FeedController | null = null;

if (adapter) {
  logger.info("Curate adapter detected", { platform: adapter.platform });
  feedController = new FeedController({
    adapter,
    logger,
    evaluate: async (item: ContentItem): Promise<FilterDecision> => {
      const response = await sendToBackground<FilterDecision>({
        type: "EVALUATE_CONTENT",
        payload: { item },
      });
      if (response.ok) {
        return response.data;
      }
      return {
        contentId: item.id,
        action: "show",
        matchedRules: [],
        reason: "Shown by fallback because extension background was unreachable.",
      };
    },
    recordFeedback: async (event: FeedbackEvent): Promise<void> => {
      await sendToBackground({ type: "RECORD_FEEDBACK", payload: event });
    },
  });
  feedController.start();
}

chrome.runtime.onMessage.addListener((message: ContentScriptRequest, _sender, sendResponse) => {
  if (message.type === "GET_TAB_STATUS") {
    const status: TabStatusResponse = feedController
      ? feedController.getStatus()
      : { platform: null, active: false, evaluatedCount: 0, hiddenItems: [] };
    sendResponse({ ok: true, data: status });
    return false;
  }

  if (message.type === "RESTORE_ITEM") {
    if (!feedController) {
      sendResponse({ ok: false, error: { code: "NOT_ACTIVE", message: "No active adapter." } });
      return false;
    }
    feedController
      .restoreItem(message.payload.contentId)
      .then((restored) => sendResponse({ ok: true, data: { restored } }))
      .catch(() =>
        sendResponse({ ok: false, error: { code: "INTERNAL_ERROR", message: "Restore failed." } }),
      );
    return true;
  }

  if (message.type === "REFRESH_FILTERING") {
    if (!feedController) {
      sendResponse({ ok: true, data: { refreshed: false } });
      return false;
    }
    feedController
      .refreshAll()
      .then(() => sendResponse({ ok: true, data: { refreshed: true } }))
      .catch(() =>
        sendResponse({ ok: false, error: { code: "INTERNAL_ERROR", message: "Refresh failed." } }),
      );
    return true;
  }

  return false;
});
