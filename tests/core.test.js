const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../extension/core.js");

test("extracts and normalizes GetBattleList rows", () => {
  const payload = {
    result: { error_code: 0 },
    data: {
      sols: [
        {
          roomId: "room-1",
          dtEventTime: "2026-07-11 12:30:00",
          ProfitLoss: "120000",
          originalEquipmentPriceWithoutKeyChain: "500000",
          gainedPrice: "720000",
          gameTime: 1752,
          vopenid: "account-a",
          name: "玩家A"
        }
      ]
    }
  };
  const rows = core.extractBattles(payload);
  const record = core.normalizeBattle(rows[0]);
  assert.equal(rows.length, 1);
  assert.equal(record.id, "room-1");
  assert.equal(record.accountId, "account-a");
  assert.equal(record.profit, 120000);
  assert.equal(record.investment, 500000);
  assert.equal(record.gained, 720000);
  assert.equal(record.durationSeconds, 1752);
});

test("deduplicates records and isolates accounts", () => {
  const now = new Date(2026, 6, 11, 15, 0, 0).getTime();
  const base = {
    dtEventTime: "2026-07-11 14:00:00",
    ProfitLoss: 100,
    gainedPrice: 200,
    originalEquipmentPriceWithoutKeyChain: 50
  };
  let result = core.mergeBattles(core.emptyState(), [
    { ...base, roomId: "a-1", vopenid: "account-a", name: "A" },
    { ...base, roomId: "a-1", vopenid: "account-a", name: "A" },
    { ...base, roomId: "b-1", vopenid: "account-b", name: "B" }
  ], now);
  assert.equal(result.state.accounts["account-a"].records.length, 1);
  assert.equal(result.state.accounts["account-b"].records.length, 1);
  assert.equal(result.state.activeAccountId, "account-a");
});

test("accepts normalized records sent through the extension bridge", () => {
  const now = new Date(2026, 6, 11, 15, 0, 0).getTime();
  const result = core.mergeBattles(core.emptyState(), [{
    id: "normalized-1",
    accountId: "account-a",
    accountName: "A",
    eventTime: now - 1000,
    profit: 250,
    investment: 500,
    gained: 750,
    result: 0
  }], now);
  assert.equal(result.received, 1);
  assert.equal(result.added, 1);
  assert.equal(result.state.accounts["account-a"].records[0].profit, 250);
});

test("uses the request account when battle rows omit account fields", () => {
  const record = core.normalizeBattle({
    roomId: "fallback-account",
    dtEventTime: "2026-07-11 12:00:00",
    ProfitLoss: 10
  }, { accountId: "request-openid", accountName: "当前账号" });
  assert.equal(record.accountId, "request-openid");
});

test("calculates an exact rolling 24 hour window", () => {
  const now = new Date(2026, 6, 11, 12, 0, 0).getTime();
  const account = {
    records: [
      { id: "start", eventTime: now - core.DAY_MS, profit: 80, investment: 100, gained: 180, durationSeconds: 1200 },
      { id: "end", eventTime: now, profit: -50, investment: 200, gained: 150, durationSeconds: 600 },
      { id: "old", eventTime: now - core.DAY_MS - 1, profit: 999, investment: 0, gained: 0 },
      { id: "future", eventTime: now + 1, profit: 999, investment: 0, gained: 0 }
    ]
  };
  const summary = core.calculateWindow(account, now, 24);
  assert.equal(summary.count, 2);
  assert.equal(summary.profit, 30);
  assert.equal(summary.investment, 300);
  assert.equal(summary.gained, 330);
  assert.equal(summary.durationSeconds, 1800);
  assert.equal(summary.hourlyGained, 660);
});

test("formats play duration and handles records without duration", () => {
  assert.equal(core.formatDuration(0), "0分钟");
  assert.equal(core.formatDuration(59), "0分钟");
  assert.equal(core.formatDuration(3600), "1小时");
  assert.equal(core.formatDuration(5460), "1小时31分");

  const now = Date.now();
  const summary = core.calculateWindow({
    records: [{ id: "legacy", eventTime: now, gained: 1000 }]
  }, now, 24);
  assert.equal(summary.durationSeconds, 0);
  assert.equal(summary.hourlyGained, 0);
});

test("rejects rows without server profit values", () => {
  const record = core.normalizeBattle({ roomId: "x", dtEventTime: "2026-07-11 12:00:00" });
  assert.equal(record, null);
});
