(function () {
  "use strict";

  const STORAGE_KEY = "deltaForce24hState";
  const WEGAME_URL = "https://www.wegame.com.cn/helper/df/score-detail/";
  let state = DF24Core.emptyState();

  const elements = {};
  const ids = [
    "statusDot", "statusText", "accountRow", "accountSelect", "profitValue",
    "windowText", "matchCount", "durationValue", "investmentValue", "gainedValue",
    "hourlyGainedValue", "updatedValue",
    "recentSection", "recordCount", "recordList", "emptyState", "refreshButton",
    "openWegameButton", "clearButton", "confirmPanel", "cancelClearButton", "confirmClearButton"
  ];
  for (const id of ids) elements[id] = document.getElementById(id);

  function isPreview() {
    return typeof chrome === "undefined" || !chrome.runtime?.id;
  }

  function previewState() {
    if (new URLSearchParams(location.search).has("empty")) return DF24Core.emptyState();
    const now = Date.now();
    const records = [
      { id: "preview-1", eventTime: now - 35 * 60 * 1000, profit: 865420, investment: 748000, gained: 1385000, durationSeconds: 1752, result: 0 },
      { id: "preview-2", eventTime: now - 2.2 * 60 * 60 * 1000, profit: -312800, investment: 690000, gained: 240000, durationSeconds: 504, result: 1 },
      { id: "preview-3", eventTime: now - 5.7 * 60 * 60 * 1000, profit: 524300, investment: 612000, gained: 1050000, durationSeconds: 636, result: 0 }
    ];
    return {
      version: 1,
      activeAccountId: "preview",
      accounts: { preview: { id: "preview", name: "本地预览", records, updatedAt: now - 2 * 60 * 1000 } }
    };
  }

  function sendMessage(message) {
    if (isPreview()) return Promise.resolve({ ok: true, state });
    return chrome.runtime.sendMessage(message);
  }

  function getActiveAccount() {
    return state.accounts?.[state.activeAccountId] || null;
  }

  function setProfitTone(value) {
    elements.profitValue.className = "profit-value " + (value > 0 ? "positive" : value < 0 ? "negative" : "neutral");
  }

  function renderAccounts() {
    const accounts = Object.values(state.accounts || {}).sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
    elements.accountRow.hidden = accounts.length <= 1;
    elements.accountSelect.innerHTML = "";
    for (const account of accounts) {
      const option = document.createElement("option");
      option.value = account.id;
      option.textContent = account.name || account.id;
      option.selected = account.id === state.activeAccountId;
      elements.accountSelect.appendChild(option);
    }
  }

  function renderRecords(records) {
    const visible = records.slice(0, 5);
    elements.recordList.innerHTML = visible.map((record) => {
      const tone = record.profit > 0 ? "positive" : record.profit < 0 ? "negative" : "";
      const result = Number(record.result) === 0 ? "撤离" : "未撤离";
      return '<div class="record-row">' +
        '<span class="record-time">' + DF24Core.formatTime(record.eventTime) + '</span>' +
        '<span class="record-meta">' + result + ' · 带出 ' + DF24Core.formatNumber(record.gained) + '</span>' +
        '<strong class="record-profit ' + tone + '">' + DF24Core.formatNumber(record.profit, true) + '</strong>' +
        '</div>';
    }).join("");
    elements.recordCount.textContent = records.length + " 局";
  }

  function render() {
    renderAccounts();
    const account = getActiveAccount();
    const summary = DF24Core.calculateWindow(account, Date.now(), 24);
    const hasData = Boolean(account && Array.isArray(account.records) && account.records.length);

    elements.profitValue.textContent = DF24Core.formatNumber(summary.profit, true);
    setProfitTone(summary.profit);
    elements.matchCount.textContent = String(summary.count);
    elements.durationValue.textContent = DF24Core.formatDuration(summary.durationSeconds);
    elements.investmentValue.textContent = DF24Core.formatNumber(summary.investment);
    elements.gainedValue.textContent = DF24Core.formatNumber(summary.gained);
    elements.hourlyGainedValue.textContent = DF24Core.formatNumber(summary.hourlyGained);
    elements.updatedValue.textContent = account ? DF24Core.formatTime(account.updatedAt) : "-";
    elements.windowText.textContent = hasData
      ? DF24Core.formatTime(summary.start) + " - " + DF24Core.formatTime(summary.end)
      : "尚未捕获对局";
    elements.statusDot.classList.toggle("ready", hasData);
    const captureStatus = state.captureStatus || {};
    const waitingText = captureStatus.stage === "INTERCEPTED"
      ? "已连接，正在读取响应"
      : captureStatus.stage === "PARSED"
        ? "已解析 " + captureStatus.records + " 局，正在保存"
        : captureStatus.stage === "EMITTED"
          ? "已捕获 " + captureStatus.records + " 局，正在保存"
          : captureStatus.stage === "ERROR"
            ? "读取失败：" + (captureStatus.detail || captureStatus.step || "未知错误")
            : "等待战绩数据";
    elements.statusText.textContent = hasData ? "数据仅保存在此浏览器" : waitingText;
    elements.emptyState.hidden = hasData;
    elements.recentSection.hidden = !summary.records.length;
    elements.clearButton.disabled = !account;
    if (summary.records.length) renderRecords(summary.records);
  }

  function loadState() {
    if (isPreview()) {
      state = previewState();
      render();
      return Promise.resolve();
    }
    return sendMessage({ type: "GET_STATE" }).then((response) => {
      if (response?.ok) state = response.state || DF24Core.emptyState();
      render();
    });
  }

  function delay(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  async function refreshWegame() {
    if (isPreview()) {
      await loadState();
      return;
    }
    elements.refreshButton.disabled = true;
    elements.refreshButton.classList.add("spinning");
    elements.statusText.textContent = "正在刷新战绩页";
    const previousUpdatedAt = Number(getActiveAccount()?.updatedAt) || 0;
    try {
      const response = await sendMessage({ type: "REFRESH_WEGAME" });
      if (!response?.ok) {
        elements.statusText.textContent = response?.error || "刷新失败";
        return;
      }
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await delay(500);
        await loadState();
        const account = getActiveAccount();
        if (Number(account?.updatedAt) > previousUpdatedAt) return;
      }
      elements.statusText.textContent = "未捕获数据，请再试一次";
    } catch (_error) {
      elements.statusText.textContent = "刷新失败，请重新加载扩展";
    } finally {
      elements.refreshButton.disabled = false;
      elements.refreshButton.classList.remove("spinning");
    }
  }

  elements.accountSelect.addEventListener("change", function () {
    sendMessage({ type: "SET_ACTIVE_ACCOUNT", accountId: this.value }).then((response) => {
      if (response?.state) state = response.state;
      render();
    });
  });

  elements.refreshButton.addEventListener("click", refreshWegame);
  elements.openWegameButton.addEventListener("click", function () {
    if (isPreview()) return;
    chrome.tabs.create({ url: WEGAME_URL });
  });
  elements.clearButton.addEventListener("click", function () {
    elements.confirmPanel.hidden = false;
  });
  elements.cancelClearButton.addEventListener("click", function () {
    elements.confirmPanel.hidden = true;
  });
  elements.confirmClearButton.addEventListener("click", function () {
    const account = getActiveAccount();
    if (!account) return;
    sendMessage({ type: "CLEAR_ACCOUNT", accountId: account.id }).then((response) => {
      if (response?.state) state = response.state;
      elements.confirmPanel.hidden = true;
      render();
    });
  });

  loadState();
})();
