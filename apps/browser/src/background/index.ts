import { createLogger } from "@curate/shared";
import { ChromeConfigStore, IndexedDbStorage } from "@curate/storage";
import type { ExtensionRequest } from "../messaging/index.js";
import { BackgroundController } from "./controller.js";

const logger = createLogger({ scope: "browser:background", minLevel: "info" });
const storage = new IndexedDbStorage();
const quickConfig = new ChromeConfigStore();
const controller = new BackgroundController({
  storage,
  logger,
  extensionVersion: chrome.runtime.getManifest().version,
  storageBackend: "indexeddb",
});

chrome.runtime.onInstalled.addListener(() => {
  logger.info("Curate extension installed or updated");
});

chrome.runtime.onMessage.addListener((message: ExtensionRequest, _sender, sendResponse) => {
  controller
    .handleMessage(message)
    .then(async (response) => {
      if (
        message.type === "UPDATE_SETTINGS" &&
        response.ok &&
        message.payload.enabled !== undefined
      ) {
        await quickConfig.save({ enabled: message.payload.enabled });
      }
      sendResponse(response);
    })
    .catch((error: unknown) => {
      logger.error("Unhandled internal message error", {
        error: error instanceof Error ? error.message : String(error),
      });
      sendResponse({
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "Unexpected extension error." },
      });
    });

  return true;
});

chrome.runtime.onMessageExternal.addListener((message: ExtensionRequest, sender, sendResponse) => {
  let origin: string | undefined;
  if (sender.origin) {
    origin = sender.origin;
  } else if (sender.url) {
    try {
      origin = new URL(sender.url).origin;
    } catch {
      origin = undefined;
    }
  }

  controller
    .handleExternalMessage(message, origin)
    .then((response) => sendResponse(response))
    .catch((error: unknown) => {
      logger.error("Unhandled external message error", {
        error: error instanceof Error ? error.message : String(error),
      });
      sendResponse({
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "Unexpected extension error." },
      });
    });

  return true;
});
