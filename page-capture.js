(function () {
  "use strict";

  const SOURCE = "delta-force-24h-page";
  const API_MARKER = "DfmBattle/GetBattleList";

  function matchesBattleList(url) {
    return String(url || "").includes(API_MARKER);
  }

  function parseRequestBody(body) {
    if (typeof body !== "string") return {};
    try {
      const value = JSON.parse(body);
      return value && typeof value === "object" ? value : {};
    } catch (_error) {
      return {};
    }
  }

  async function fetchRequestContext(args) {
    const direct = parseRequestBody(args[1]?.body);
    if (direct.openid) return direct;
    const request = args[0];
    if (typeof Request !== "undefined" && request instanceof Request) {
      try {
        return parseRequestBody(await request.clone().text());
      } catch (_error) {
        return {};
      }
    }
    return direct;
  }

  function emitStatus(stage, details) {
    window.postMessage(
      { source: SOURCE, type: "CAPTURE_STATUS", stage, ...(details || {}) },
      location.origin
    );
  }

  function errorText(error) {
    return String(error?.message || error || "未知错误").slice(0, 160);
  }

  function emit(payload, requestContext) {
    try {
      const rows = DF24Core.extractBattles(payload);
      const defaults = {
        accountId: String(requestContext?.openid || payload?.openid || "").trim(),
        accountName: "当前账号"
      };
      const records = rows.map((row) => DF24Core.normalizeBattle(row, defaults)).filter(Boolean);
      emitStatus("PARSED", { rows: rows.length, records: records.length });
      if (!records.length) return;
      window.postMessage({ source: SOURCE, type: "BATTLES_CAPTURED", records }, location.origin);
      emitStatus("EMITTED", { records: records.length });
    } catch (error) {
      emitStatus("ERROR", { step: "normalize", detail: errorText(error) });
    }
  }

  function parseText(text) {
    try {
      return JSON.parse(text);
    } catch (_error) {
      return null;
    }
  }

  function emitText(text, requestContext, step) {
    const payload = parseText(text);
    if (!payload) {
      emitStatus("ERROR", { step, detail: "响应不是有效 JSON" });
      return;
    }
    emit(payload, requestContext);
  }

  const responsePrototype = window.Response?.prototype;
  if (responsePrototype) {
    const originalJson = responsePrototype.json;
    if (typeof originalJson === "function") {
      responsePrototype.json = async function (...args) {
        const payload = await originalJson.apply(this, args);
        if (matchesBattleList(this.url)) emit(payload, {});
        return payload;
      };
    }

    const originalText = responsePrototype.text;
    if (typeof originalText === "function") {
      responsePrototype.text = async function (...args) {
        const text = await originalText.apply(this, args);
        if (matchesBattleList(this.url)) emitText(text, {}, "response.text");
        return text;
      };
    }
  }

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = async function (...args) {
      const response = await originalFetch.apply(this, args);
      const requestUrl = response.url || args[0]?.url || args[0];
      if (matchesBattleList(requestUrl)) {
        emitStatus("INTERCEPTED");
        Promise.all([response.clone().text(), fetchRequestContext(args)])
          .then(([text, context]) => emitText(text, context, "fetch.clone"))
          .catch((error) => emitStatus("ERROR", { step: "fetch.clone", detail: errorText(error) }));
      }
      return response;
    };
  }

  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__df24Url = String(url || "");
    return xhrOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (matchesBattleList(this.__df24Url)) {
      const requestContext = parseRequestBody(args[0]);
      emitStatus("INTERCEPTED");
      this.addEventListener("load", function () {
        if (this.responseType === "json") emit(this.response, requestContext);
        else if (!this.responseType || this.responseType === "text") {
          emitText(this.responseText, requestContext, "xhr");
        }
      });
    }
    return xhrSend.apply(this, args);
  };
})();
