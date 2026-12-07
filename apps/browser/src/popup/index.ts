import type { Platform, RuleSuggestion } from "@curate/domain";
import type {
  ContentScriptRequest,
  CurateStateSnapshot,
  ExtensionRequest,
  ExtensionResponse,
  HiddenItemSummary,
  TabStatusResponse,
} from "../messaging/index.js";

const DEFAULT_DASHBOARD_URL = "http://localhost:5173";

const PLATFORM_DISPLAY: Record<Platform, string> = {
  reddit: "Reddit",
  youtube: "YouTube",
  threads: "Threads",
};

function formatPlatformLabel(platform: Platform | null): string {
  return platform ? PLATFORM_DISPLAY[platform] : "Unsupported";
}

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

  if (items.length > 10) {
    const more = document.createElement("li");
    more.className = "more-hint";
    more.textContent = `+${items.length - 10} more hidden items on this tab`;
    listEl.appendChild(more);
  }
}

function renderSuggestions(
  sectionEl: HTMLElement,
  countEl: HTMLElement,
  listEl: HTMLUListElement,
  suggestions: readonly RuleSuggestion[],
  onApprove: (id: string) => void,
  onReject: (id: string) => void,
): void {
  const pending = suggestions.filter((s) => s.status === "pending");
  countEl.textContent = String(pending.length);
  listEl.innerHTML = "";

  if (pending.length === 0) {
    sectionEl.hidden = true;
    return;
  }

  sectionEl.hidden = false;
  for (const s of pending.slice(0, 3)) {
    const li = document.createElement("li");
    li.className = "hidden-item";

    const title = document.createElement("div");
    title.className = "hidden-title";
    const kind = s.type.replace("blocked_", "");
    title.textContent = `Block "${s.value}" (${kind})`;

    const reason = document.createElement("div");
    reason.className = "hidden-reason";
    const platformsText = s.platforms.map((p) => PLATFORM_DISPLAY[p]).join(", ");
    reason.textContent = `Seen in ${s.distinctContentCount} dismissed posts (${platformsText})`;

    const actions = document.createElement("div");
    actions.className = "hidden-actions";

    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.className = "approve-btn";
    approveBtn.textContent = "✓ Approve";
    approveBtn.addEventListener("click", () => onApprove(s.id));

    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "reject-btn";
    rejectBtn.textContent = "Reject";
    rejectBtn.addEventListener("click", () => onReject(s.id));

    actions.appendChild(approveBtn);
    actions.appendChild(rejectBtn);
    li.appendChild(title);
    li.appendChild(reason);
    li.appendChild(actions);
    listEl.appendChild(li);
  }

  if (pending.length > 3) {
    const more = document.createElement("li");
    more.className = "more-hint";
    more.textContent = `+${pending.length - 3} more in Dashboard`;
    listEl.appendChild(more);
  }
}

async function initPopup(): Promise<void> {
  const rootEl = document.getElementById("popup-root");
  const toggleEl = document.getElementById("global-toggle") as HTMLInputElement | null;
  const platformEl = document.getElementById("platform-status");
  const filteringStatusEl = document.getElementById("filtering-status");
  const rulesCountEl = document.getElementById("rules-count");
  const hiddenCountEl = document.getElementById("hidden-count");
  const hiddenListEl = document.getElementById("hidden-list") as HTMLUListElement | null;
  const suggestionsSectionEl = document.getElementById("suggestions-section");
  const suggestionsCountEl = document.getElementById("suggestions-count");
  const suggestionsListEl = document.getElementById("suggestions-list") as HTMLUListElement | null;
  const refreshBtn = document.getElementById("refresh-btn") as HTMLButtonElement | null;
  const dashboardBtn = document.getElementById("open-dashboard-btn");
  const statusMessageEl = document.getElementById("status-message");

  if (
    !toggleEl ||
    !platformEl ||
    !filteringStatusEl ||
    !rulesCountEl ||
    !hiddenCountEl ||
    !hiddenListEl
  ) {
    return;
  }

  const setStatus = (text: string) => {
    if (statusMessageEl) {
      statusMessageEl.textContent = text;
    }
  };

  let activeTabId: number | null = null;
  let tabSupported = false;

  const loadState = async () => {
    const stateResp = await sendBackgroundMessage<CurateStateSnapshot>({ type: "GET_STATE" });
    if (stateResp.ok) {
      const enabled = stateResp.data.settings.enabled;
      toggleEl.checked = enabled;
      if (rootEl) {
        rootEl.dataset.paused = enabled ? "false" : "true";
      }
      filteringStatusEl.textContent = enabled ? "● Active" : "○ Paused";
      const enabledRules = stateResp.data.rules.filter((r) => r.enabled).length;
      rulesCountEl.textContent = String(enabledRules);

      if (suggestionsSectionEl && suggestionsCountEl && suggestionsListEl) {
        renderSuggestions(
          suggestionsSectionEl,
          suggestionsCountEl,
          suggestionsListEl,
          stateResp.data.suggestions,
          async (id) => {
            const resp = await sendBackgroundMessage({
              type: "APPROVE_SUGGESTION",
              payload: { id },
            });
            if (resp.ok) {
              setStatus("Approved rule.");
              if (activeTabId !== null && tabSupported) {
                await sendTabMessage(activeTabId, { type: "REFRESH_FILTERING" });
              }
            } else {
              setStatus(resp.error.message);
            }
            await loadState();
          },
          async (id) => {
            const resp = await sendBackgroundMessage({
              type: "REJECT_SUGGESTION",
              payload: { id },
            });
            setStatus(resp.ok ? "Rejected suggestion." : resp.error.message);
            await loadState();
          },
        );
      }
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
        tabSupported = true;
        platformEl.textContent = formatPlatformLabel(tabResp.data.platform);
        hiddenCountEl.textContent = String(tabResp.data.hiddenItems.length);
        if (refreshBtn) refreshBtn.disabled = false;
        renderHiddenItems(hiddenListEl, tabResp.data.hiddenItems, async (contentId) => {
          if (activeTabId === null) return;
          const restoreResp = await sendTabMessage(activeTabId, {
            type: "RESTORE_ITEM",
            payload: { contentId },
          });
          setStatus(
            restoreResp.ok
              ? "Restored item and recorded feedback."
              : "Could not restore item on this tab.",
          );
          await loadState();
        });
      } else {
        tabSupported = false;
        platformEl.textContent = "Unsupported";
        hiddenCountEl.textContent = "0";
        if (refreshBtn) refreshBtn.disabled = true;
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
      if (rootEl) {
        rootEl.dataset.paused = toggleEl.checked ? "false" : "true";
      }
      filteringStatusEl.textContent = toggleEl.checked ? "● Active" : "○ Paused";
      setStatus(toggleEl.checked ? "Filtering resumed." : "Filtering paused.");
      if (activeTabId !== null && tabSupported) {
        await sendTabMessage(activeTabId, { type: "REFRESH_FILTERING" });
      }
    } else {
      setStatus(resp.error.message);
    }
  });

  refreshBtn?.addEventListener("click", async () => {
    if (activeTabId === null || !tabSupported) {
      setStatus("Open Reddit, YouTube, or Threads to scan a feed.");
      return;
    }
    const resp = await sendTabMessage(activeTabId, { type: "REFRESH_FILTERING" });
    setStatus(resp.ok ? "Re-scanned feed." : resp.error.message);
    await loadState();
  });

  dashboardBtn?.addEventListener("click", () => {
    const extensionId = chrome.runtime.id;
    const url = `${DEFAULT_DASHBOARD_URL}?extensionId=${encodeURIComponent(extensionId)}`;
    void chrome.tabs.create({ url });
  });

  await loadState();
}

void initPopup();
