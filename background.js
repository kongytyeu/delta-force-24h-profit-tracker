importScripts("core.js");

const STORAGE_KEY = "deltaForce24hState";
let writeQueue = Promise.resolve();

function restrictStorageAccess() {
  if (typeof chrome.storage.local.setAccessLevel !== "function") return Promise.resolve();
  return chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
}

function getState() {
  return chrome.storage.local.get(STORAGE_KEY).then((result) => {
    return result[STORAGE_KEY] || DF24Core.emptyState();
  });
}

function setState(state) {
  return chrome.storage.local.set({ [STORAGE_KEY]: state });
}

function setBadge(state) {
  const account = state.accounts?.[state.activeAccountId];
  const summary = DF24Core.calculateWindow(account, Date.now(), 24);
  const text = summary.count ? String(Math.min(summary.count, 999)) : "";
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({
    color: summary.profit >= 0 ? "#14805e" : "#c4473d"
  });
}

function storeBattles(records) {
  writeQueue = writeQueue.catch(function () {}).then(async function () {
    const current = await getState();
    const result = DF24Core.mergeBattles(current, records, Date.now());
    result.state.captureStatus = {
      stage: "STORED",
      records: result.received,
      at: Date.now()
    };
    await setState(result.state);
    await setBadge(result.state);
    return { added: result.added, received: result.received };
  });
  return writeQueue;
}

function updateCaptureStatus(status) {
  writeQueue = writeQueue.catch(function () {}).then(async function () {
    const state = await getState();
    state.captureStatus = {
      stage: String(status?.stage || ""),
      step: String(status?.step || "").slice(0, 40),
      detail: String(status?.detail || "").slice(0, 160),
      rows: Number(status?.rows) || 0,
      records: Number(status?.records) || 0,
      at: Date.now()
    };
    await setState(state);
    return state.captureStatus;
  });
  return writeQueue;
}

function isValidWegameSender(sender) {
  const senderUrl = String(sender.url || sender.tab?.url || "");
  return senderUrl.startsWith("https://www.wegame.com.cn/helper/df/");
}

function refreshActiveWegameTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      const tab = tabs?.[0];
      const url = String(tab?.url || "");
      if (!tab?.id || !url.startsWith("https://www.wegame.com.cn/helper/df/")) {
        resolve({ ok: false, error: "请先切换到 WeGame 三角洲战绩页" });
        return;
      }
      chrome.tabs.reload(tab.id, function () {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve({ ok: true });
      });
    });
  });
}

chrome.runtime.onInstalled.addListener(function () {
  restrictStorageAccess().then(getState).then(setBadge);
});

chrome.runtime.onStartup.addListener(function () {
  restrictStorageAccess().then(getState).then(setBadge);
});

restrictStorageAccess().catch(function () {});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || typeof message !== "object") return false;

  if (message.type === "STORE_BATTLES") {
    if (!isValidWegameSender(sender)) {
      sendResponse({ ok: false, error: "来源页面无效" });
      return false;
    }
    storeBattles(Array.isArray(message.records) ? message.records : [])
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === "CAPTURE_STATUS") {
    if (!isValidWegameSender(sender)) {
      sendResponse({ ok: false, error: "来源页面无效" });
      return false;
    }
    updateCaptureStatus(message.status)
      .then((status) => sendResponse({ ok: true, status }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === "GET_STATE") {
    getState()
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === "REFRESH_WEGAME") {
    refreshActiveWegameTab().then(sendResponse);
    return true;
  }

  if (message.type === "SET_ACTIVE_ACCOUNT") {
    writeQueue = writeQueue.catch(function () {}).then(async function () {
      const state = await getState();
      if (state.accounts?.[message.accountId]) {
        state.activeAccountId = message.accountId;
        await setState(state);
        await setBadge(state);
      }
      return state;
    });
    writeQueue
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === "CLEAR_ACCOUNT") {
    writeQueue = writeQueue.catch(function () {}).then(async function () {
      const state = await getState();
      delete state.accounts?.[message.accountId];
      const accountIds = Object.keys(state.accounts || {});
      state.activeAccountId = accountIds[0] || "";
      await setState(state);
      await setBadge(state);
      return state;
    });
    writeQueue
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  return false;
});
