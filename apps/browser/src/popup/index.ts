import type {
  ContentScriptRequest,
  CurateStateSnapshot,
  ExtensionRequest,
  ExtensionResponse,
  HiddenItemSummary,
  TabStatusResponse,
} from "../messaging/index.js";

const DEFAULT_DASHBOARD_URL = "http://localhost:5173";

function sendBackgroundMessage<T>(request: ExtensionRequest): Promise<ExtensionResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(request, (response: ExtensionResponse<T> | undefined) => {
      if (chrome.runtime.lastError || !response) {
        resolve({
          ok: false,
          error: {
            code: "MESSAGING_ERROR",
            message: chrome.runtime.lastError?.message ?? "Background worker did not respond.",
          },
        });
        return;
      }
      resolve(response);
    });
  });
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] ?? null;
}

async function sendTabMessage<T>(
  tabId: number,
  request: ContentScriptRequest,
): Promise<ExtensionResponse<T>> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, request, (response: ExtensionResponse<T> | undefined) => {
      if (chrome.runtime.lastError || !response) {
        resolve({
          ok: false,
          error: {
            code: "TAB_UNAVAILABLE",
            message: "Not on a supported Curate feed.",
          },
        });
        return;
      }
      resolve(response);
    });
  });
}

function renderHiddenItems(
  listEl: HTMLUListElement,
  items: readonly HiddenItemSummary[],
  onRestore: (contentId: string) => void,
): void {
  listEl.innerHTML = "";

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No hidden content on this page.";
    listEl.appendChild(empty);
    return;
  }

  for (const item of items.slice(0, 10)) {
    const li = document.createElement("li");
    li.className = "hidden-item";

    const title = document.createElement("div");
    title.className = "hidden-title";
    title.textContent = item.title || "(Untitled item)";
    title.title = item.title;

    const reason = document.createElement("div");
    reason.className = "hidden-reason";
    reason.textContent = item.reason;

    const actions = document.createElement("div");
    actions.className = "hidden-actions";

    const restoreBtn = document.createElement("button");
    restoreBtn.type = "button";
    restoreBtn.className = "restore-btn";
    restoreBtn.textContent = "Restore";
    restoreBtn.addEventListener("click", () => onRestore(item.contentId));

    actions.appendChild(restoreBtn);
    li.appendChild(title);
    li.appendChild(reason);
    li.appendChild(actions);
    listEl.appendChild(li);
  }
}

async function initPopup(): Promise<void> {
  const toggleEl = document.getElementById("global-toggle") as HTMLInputElement | null;
  const platformEl = document.getElementById("platform-status");
  const engineEl = document.getElementById("engine-status");
  const rulesCountEl = document.getElementById("rules-count");
  const hiddenCountEl = document.getElementById("hidden-count");
  const hiddenListEl = document.getElementById("hidden-list") as HTMLUListElement | null;
  const refreshBtn = document.getElementById("refresh-btn");
  const dashboardBtn = document.getElementById("open-dashboard-btn");
  const statusMessageEl = document.getElementById("status-message");

  if (!toggleEl || !platformEl || !engineEl || !rulesCountEl || !hiddenCountEl || !hiddenListEl) {
    return;
  }

  const setStatus = (text: string) => {
    if (statusMessageEl) {
      statusMessageEl.textContent = text;
    }
  };

  let activeTabId: number | null = null;

  const loadState = async () => {
    const stateResp = await sendBackgroundMessage<CurateStateSnapshot>({ type: "GET_STATE" });
    if (stateResp.ok) {
      toggleEl.checked = stateResp.data.settings.enabled;
      const enabledRules = stateResp.data.rules.filter((r) => r.enabled).length;
      rulesCountEl.textContent = String(enabledRules);
      engineEl.textContent =
        stateResp.data.engineMode === "rule-based" ? "Rule-based" : "Hybrid (Exp)";
    } else {
      setStatus(stateResp.error.message);
    }

    const tab = await getActiveTab();
    activeTabId = tab?.id ?? null;

    if (activeTabId !== null) {
      const tabResp = await sendTabMessage<TabStatusResponse>(activeTabId, {
        type: "GET_TAB_STATUS",
      });
      if (tabResp.ok && tabResp.data.platform) {
        platformEl.textContent = tabResp.data.platform;
        hiddenCountEl.textContent = String(tabResp.data.hiddenItems.length);
        renderHiddenItems(hiddenListEl, tabResp.data.hiddenItems, async (contentId) => {
          if (activeTabId === null) return;
          await sendTabMessage(activeTabId, { type: "RESTORE_ITEM", payload: { contentId } });
          setStatus("Restored item and recorded restore feedback.");
          await loadState();
        });
      } else {
        platformEl.textContent = "Unsupported";
        hiddenCountEl.textContent = "0";
        renderHiddenItems(hiddenListEl, [], () => {});
      }
    }
  };

  toggleEl.addEventListener("change", async () => {
    const resp = await sendBackgroundMessage({
      type: "UPDATE_SETTINGS",
      payload: { enabled: toggleEl.checked },
    });
    if (resp.ok) {
      setStatus(toggleEl.checked ? "Filtering enabled." : "Filtering paused.");
      if (activeTabId !== null) {
        await sendTabMessage(activeTabId, { type: "REFRESH_FILTERING" });
      }
    } else {
      setStatus(resp.error.message);
    }
  });

  refreshBtn?.addEventListener("click", async () => {
    if (activeTabId !== null) {
      await sendTabMessage(activeTabId, { type: "REFRESH_FILTERING" });
      setStatus("Re-scanned feed.");
      await loadState();
    }
  });

  dashboardBtn?.addEventListener("click", () => {
    const extensionId = chrome.runtime.id;
    const url = `${DEFAULT_DASHBOARD_URL}?extensionId=${encodeURIComponent(extensionId)}`;
    void chrome.tabs.create({ url });
  });

  await loadState();
}

void initPopup();
