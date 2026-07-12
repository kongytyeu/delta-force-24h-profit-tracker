const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const core = require("../extension/core.js");

test("captures a wrapped WeGame fetch response through Response.text", async () => {
  const url = "https://www.wegame.com.cn/api/v1/wegame.pallas.dfm.DfmBattle/GetBattleList";
  const payload = {
    result: { error_code: 0 },
    sols: [{
      roomId: "live-shape-1",
      dtEventTime: "2026-07-11 11:31:00",
      ProfitLoss: 1211485,
      originalEquipmentPriceWithoutKeyChain: 1255099,
      gainedPrice: 2466584,
      gameTime: 1752,
      vopenid: "account-a",
      name: "玩家A"
    }],
    openid: "account-a"
  };
  const posted = [];

  class MockResponse {
    constructor(body, responseUrl) {
      this.body = body;
      this.url = responseUrl;
    }
    clone() {
      return new MockResponse(this.body, this.url);
    }
    async json() {
      return this.body;
    }
    async text() {
      return JSON.stringify(this.body);
    }
  }

  function MockRequest() {}
  function MockXhr() {}
  MockXhr.prototype.open = function () {};
  MockXhr.prototype.send = function () {};
  MockXhr.prototype.addEventListener = function () {};

  const window = {
    Response: MockResponse,
    fetch: async () => new MockResponse(payload, url),
    postMessage(message, targetOrigin) {
      posted.push({ message, targetOrigin });
    }
  };
  const context = {
    window,
    location: { origin: "https://www.wegame.com.cn" },
    DF24Core: core,
    Request: MockRequest,
    XMLHttpRequest: MockXhr
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "extension", "page-capture.js"), "utf8");
  vm.runInNewContext(source, context);

  await window.fetch(url, { body: JSON.stringify({ openid: "account-a" }) });
  await new Promise((resolve) => setImmediate(resolve));

  const captured = posted.filter((entry) => entry.message.type === "BATTLES_CAPTURED");
  assert.ok(captured.length >= 1);
  assert.equal(captured[0].message.records[0].id, "live-shape-1");
  assert.equal(captured[0].message.records[0].profit, 1211485);
  assert.equal(captured[0].message.records[0].durationSeconds, 1752);
  assert.equal(captured[0].targetOrigin, "https://www.wegame.com.cn");
});
