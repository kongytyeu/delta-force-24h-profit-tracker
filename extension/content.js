(function () {
  "use strict";

  const SOURCE = "delta-force-24h-page";

  function sendRuntimeMessage(message) {
    try {
      chrome.runtime.sendMessage(message, function () {
        // Reading lastError prevents a noisy unchecked-error entry when the
        // extension is reloaded while the page remains open.
        void chrome.runtime.lastError;
      });
    } catch (_error) {}
  }

  window.addEventListener("message", function (event) {
    // event.source may be null or a different WindowProxy across Chromium
    // isolated worlds. Origin + the private marker are the stable checks.
    if (event.origin !== location.origin) return;
    const message = event.data;
    if (!message || message.source !== SOURCE) return;
    if (message.type === "BATTLES_CAPTURED") {
      if (!Array.isArray(message.records) || !message.records.length) return;
      sendRuntimeMessage({ type: "STORE_BATTLES", records: message.records });
      return;
    }
    if (message.type === "CAPTURE_STATUS") {
      sendRuntimeMessage({
        type: "CAPTURE_STATUS",
        status: {
          stage: String(message.stage || ""),
          step: String(message.step || "").slice(0, 40),
          detail: String(message.detail || "").slice(0, 160),
          rows: Number(message.rows) || 0,
          records: Number(message.records) || 0
        }
      });
    }
  });
})();
