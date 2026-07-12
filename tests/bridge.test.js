const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadContentScript() {
  const listeners = {};
  const sent = [];
  const posted = [];
  const window = {
    addEventListener(type, listener) {
      listeners[type] = listener;
    },
    postMessage(message, targetOrigin) {
      posted.push({ message, targetOrigin });
    },
    dispatchEvent() {}
  };
  const context = {
    window,
    location: { origin: "https://www.wegame.com.cn" },
    document: { addEventListener() {} },
    chrome: {
      runtime: {
        lastError: null,
        sendMessage(message, callback) {
          sent.push(message);
          callback({ ok: true });
        }
      }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
  vm.runInNewContext(source, context);
  return { listeners, sent, posted };
}

test("relays valid records even when event.source is null", () => {
  const bridge = loadContentScript();
  bridge.listeners.message({
    source: null,
    origin: "https://www.wegame.com.cn",
    data: {
      source: "delta-force-24h-page",
      type: "BATTLES_CAPTURED",
      records: [{ id: "battle-1" }]
    }
  });
  assert.equal(bridge.sent[0].type, "STORE_BATTLES");
  assert.equal(bridge.sent[0].records.length, 1);
  assert.equal(bridge.sent[0].records[0].id, "battle-1");
});

test("relays capture diagnostics to the background", () => {
  const bridge = loadContentScript();
  bridge.listeners.message({
    source: null,
    origin: "https://www.wegame.com.cn",
    data: {
      source: "delta-force-24h-page",
      type: "CAPTURE_STATUS",
      stage: "ERROR",
      step: "fetch.clone",
      detail: "parse failed"
    }
  });
  assert.equal(bridge.sent[0].type, "CAPTURE_STATUS");
  assert.equal(bridge.sent[0].status.stage, "ERROR");
  assert.equal(bridge.sent[0].status.step, "fetch.clone");
});

test("rejects bridge messages from another origin", () => {
  const bridge = loadContentScript();
  bridge.listeners.message({
    source: null,
    origin: "https://example.com",
    data: {
      source: "delta-force-24h-page",
      type: "BATTLES_CAPTURED",
      records: [{ id: "battle-1" }]
    }
  });
  assert.equal(bridge.sent.length, 0);
});
