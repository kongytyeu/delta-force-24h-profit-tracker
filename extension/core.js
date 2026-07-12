(function (root, factory) {
  const api = factory();
  root.DF24Core = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DAY_MS = 24 * 60 * 60 * 1000;
  const RETENTION_MS = 30 * DAY_MS;
  const MAX_RECORDS_PER_ACCOUNT = 3000;

  function pick(source, keys) {
    if (!source || typeof source !== "object") return undefined;
    for (const key of keys) {
      if (source[key] !== undefined && source[key] !== null && source[key] !== "") {
        return source[key];
      }
    }
    return undefined;
  }

  function toNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const parsed = Number(String(value ?? "").replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function parseEventTime(value) {
    if (value instanceof Date) return value.getTime();
    if (typeof value === "number") {
      return value < 100000000000 ? value * 1000 : value;
    }
    const text = String(value ?? "").trim();
    if (!text) return 0;
    if (/^\d{10,13}$/.test(text)) {
      const numeric = Number(text);
      return text.length <= 10 ? numeric * 1000 : numeric;
    }
    const localMatch = text.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/
    );
    if (localMatch) {
      const [, year, month, day, hour, minute, second = "0"] = localMatch;
      const parsed = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second)
      ).getTime();
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function isBattleRow(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const roomId = pick(value, ["id", "roomId", "room_id", "battleId", "battle_id"]);
    const eventTime = pick(value, ["eventTime", "dtEventTime", "event_time", "startTime"]);
    return roomId !== undefined && eventTime !== undefined;
  }

  function collectBattleArrays(value, output, seen, depth) {
    if (!value || typeof value !== "object" || depth > 8 || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      if (value.some(isBattleRow)) {
        for (const row of value) {
          if (isBattleRow(row)) output.push(row);
        }
        return;
      }
      for (const item of value) collectBattleArrays(item, output, seen, depth + 1);
      return;
    }
    for (const child of Object.values(value)) {
      collectBattleArrays(child, output, seen, depth + 1);
    }
  }

  function extractBattles(payload) {
    const rows = [];
    collectBattleArrays(payload, rows, new Set(), 0);
    const unique = new Map();
    for (const row of rows) {
      const id = String(pick(row, ["id", "roomId", "room_id", "battleId", "battle_id"]) ?? "");
      if (id) unique.set(id, row);
    }
    return Array.from(unique.values());
  }

  function normalizeBattle(row, defaults) {
    if (!isBattleRow(row)) return null;
    const fallback = defaults && typeof defaults === "object" ? defaults : {};
    const id = String(pick(row, ["id", "roomId", "room_id", "battleId", "battle_id"]) ?? "").trim();
    const eventTimeRaw = pick(row, ["eventTime", "dtEventTime", "event_time", "startTime"]);
    const eventTime = parseEventTime(eventTimeRaw);
    const profitRaw = pick(row, ["profit", "ProfitLoss", "profitLoss", "profit_loss"]);
    if (!id || !eventTime || profitRaw === undefined) return null;

    const accountId = String(
      pick(row, ["accountId", "vopenid", "openid", "playerId", "player_id"]) ??
        fallback.accountId ??
        "default"
    ).trim() || "default";
    const accountName = String(
      pick(row, ["accountName", "name", "playerName", "player_name"]) ??
        fallback.accountName ??
        "当前账号"
    ).trim();

    return {
      id,
      accountId,
      accountName: accountName || "当前账号",
      eventTime,
      eventTimeRaw: String(eventTimeRaw ?? ""),
      profit: Math.trunc(toNumber(profitRaw)),
      investment: Math.trunc(
        toNumber(
          pick(row, [
            "investment",
            "originalEquipmentPriceWithoutKeyChain",
            "originalEquipmentPrice",
            "original_equipment_price"
          ])
        )
      ),
      gained: Math.trunc(toNumber(pick(row, ["gained", "gainedPrice", "gained_price"]))),
      durationSeconds: Math.max(
        0,
        Math.trunc(toNumber(pick(row, ["durationSeconds", "gameTime", "duration_s", "duration"])))
      ),
      mapId: String(pick(row, ["mapId", "map_id"]) ?? ""),
      result: toNumber(pick(row, ["result", "gameResult", "game_result"])),
      capturedAt: Date.now()
    };
  }

  function emptyState() {
    return { version: 1, activeAccountId: "", accounts: {} };
  }

  function mergeBattles(stateValue, battleValues, nowValue) {
    const state = stateValue && typeof stateValue === "object" ? stateValue : emptyState();
    state.version = 1;
    state.accounts = state.accounts && typeof state.accounts === "object" ? state.accounts : {};
    const now = Number(nowValue) || Date.now();
    const normalized = battleValues.map(normalizeBattle).filter(Boolean);
    normalized.sort((a, b) => b.eventTime - a.eventTime);
    let added = 0;

    for (const battle of normalized) {
      const accountId = battle.accountId;
      const account = state.accounts[accountId] || {
        id: accountId,
        name: battle.accountName,
        records: [],
        updatedAt: 0
      };
      account.name = battle.accountName || account.name || "当前账号";
      const records = Array.isArray(account.records) ? account.records : [];
      const byId = new Map(records.map((record) => [String(record.id), record]));
      if (!byId.has(battle.id)) added += 1;
      byId.set(battle.id, battle);
      account.records = Array.from(byId.values())
        .filter((record) => Number(record.eventTime) >= now - RETENTION_MS)
        .sort((a, b) => Number(b.eventTime) - Number(a.eventTime))
        .slice(0, MAX_RECORDS_PER_ACCOUNT);
      account.updatedAt = now;
      state.accounts[accountId] = account;
    }

    if (normalized.length) state.activeAccountId = normalized[0].accountId;
    return { state, added, received: normalized.length };
  }

  function calculateWindow(account, nowValue, hoursValue) {
    const now = Number(nowValue) || Date.now();
    const hours = Number(hoursValue) > 0 ? Number(hoursValue) : 24;
    const start = now - hours * 60 * 60 * 1000;
    const records = (account && Array.isArray(account.records) ? account.records : [])
      .filter((record) => {
        const time = Number(record.eventTime) || 0;
        return time >= start && time <= now;
      })
      .sort((a, b) => Number(b.eventTime) - Number(a.eventTime));
    const totals = records.reduce(
      (sum, record) => {
        sum.profit += toNumber(record.profit);
        sum.investment += toNumber(record.investment);
        sum.gained += toNumber(record.gained);
        sum.durationSeconds += Math.max(0, toNumber(record.durationSeconds));
        return sum;
      },
      { profit: 0, investment: 0, gained: 0, durationSeconds: 0 }
    );
    const hourlyGained = totals.durationSeconds > 0
      ? totals.gained * 3600 / totals.durationSeconds
      : 0;
    return { start, end: now, count: records.length, records, ...totals, hourlyGained };
  }

  function formatNumber(value, signed) {
    const number = Math.trunc(toNumber(value));
    const prefix = signed && number > 0 ? "+" : "";
    return prefix + number.toLocaleString("zh-CN");
  }

  function formatTime(value) {
    const time = Number(value) || 0;
    if (!time) return "-";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(new Date(time));
  }

  function formatDuration(secondsValue) {
    const totalMinutes = Math.floor(Math.max(0, toNumber(secondsValue)) / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) return hours + "小时" + (minutes ? minutes + "分" : "");
    return minutes + "分钟";
  }

  return {
    DAY_MS,
    RETENTION_MS,
    MAX_RECORDS_PER_ACCOUNT,
    parseEventTime,
    extractBattles,
    normalizeBattle,
    emptyState,
    mergeBattles,
    calculateWindow,
    formatNumber,
    formatTime,
    formatDuration
  };
});
