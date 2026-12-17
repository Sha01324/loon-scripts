// reven-local.js v2.0.0 — 本地版 RevenueCat / Superwall / Adapty 订阅伪造（Loon）
// 产品 ID 自动获取：从 App 自己的 RevenueCat /offerings 响应里学习（subscriber 请求前主动预取
// + 被动抓 http-response），缓存到 $persistentStore，不再靠手填猜 productID / entitlement id。
// 参数（留空或 auto 即自动）：
//   Entitlements = 逗号分隔 entitlement id（auto=用从 offerings 学到的全部权益）
//   Products     = 逗号分隔 product id（auto=用 offerings 学到的真实商品；仅自动失败时兜底）
//   Bypass       = 逗号分隔 UA 关键词，命中则原样放行（- 表示不跳过）

const VERSION = "2.0.1";
const RC_HOSTS = ["api.revenuecat.com", "api.rc-backup.com", "rc.visionarytech.ltd",
                  "revenue.cuto.app", "proxy.linearity.io"];
const SW_HOST = "subscriptions-api.superwall.com";
const AD_HOST = "api.adapty.io";
const EXPIRES = "2099-09-09T09:09:09Z";
const PURCHASE = "2021-11-21T17:32:12Z";
const CACHE_PREFIX = "reven2_";
const NOTICE_PREFIX = "reven2_notify_";
const NOTICE_INTERVAL_MS = 15000;
const PREFETCH_TIMEOUT_MS = 4000;

// ---------- 参数解析 ----------
function toList(v) {
  if (v === undefined || v === null) return [];
  return String(v).split(",").map(function (s) { return s.trim(); })
    .filter(function (s) { return s && s.toLowerCase() !== "auto" && s !== "-"; });
}

function parseArg() {
  const cfg = { ents: [], prods: [], bypass: [] };
  let a = (typeof $argument !== "undefined") ? $argument : undefined;
  if (a == null || a === "") return cfg;
  if (typeof a === "string") {
    const s = a.trim();
    if (!s) return cfg;
    if (s[0] === "{" || s[0] === "[") {
      try { a = JSON.parse(s); } catch (e) { a = s; }
    } else {
      a = s;
    }
  }
  if (a && typeof a === "object" && !Array.isArray(a)) {
    const pick = function (k) { return a[k] !== undefined ? a[k] : a[k.toLowerCase()]; };
    cfg.ents = toList(pick("Entitlements"));
    cfg.prods = toList(pick("Products"));
    cfg.bypass = toList(pick("Bypass"));
  } else if (typeof a === "string") {
    const m1 = a.match(/Entitlements=([^&}]*)/i), m2 = a.match(/Products=([^&}]*)/i), m3 = a.match(/Bypass=([^&}]*)/i);
    if (m1) cfg.ents = toList(decodeURIComponent(m1[1]));
    if (m2) cfg.prods = toList(decodeURIComponent(m2[1]));
    if (m3) cfg.bypass = toList(decodeURIComponent(m3[1]));
  } else if (Array.isArray(a)) {
    cfg.ents = toList(a[0]);
    cfg.prods = toList(a[1]);
    cfg.bypass = toList(a[2]);
  }
  return cfg;
}

// ---------- 小工具 ----------
function isStr(x) { return typeof x === "string" && x.trim().length > 0; }
function uniqPush(arr, v) { if (isStr(v)) { v = v.trim(); if (arr.indexOf(v) < 0) arr.push(v); } }
function djb2(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
function pathOf(u) {
  const m = String(u).match(/^https?:\/\/[^\/]*(\/[^?#]*)?/i);
  return (m && m[1]) ? m[1] : "/";
}
function nowISO() { return new Date().toISOString().replace(/\.\d{3}Z$/, "Z"); }

// ---------- 缓存（按 App 隔离：host + Authorization / bundle id 哈希） ----------
function requestHeaders() {
  const q = (typeof $request !== "undefined" && $request && $request.headers) ? $request.headers : {};
  const out = {};
  Object.keys(q).forEach(function (k) { out[k] = q[k]; });
  return out;
}
function headerValue(headers, name) {
  const want = name.toLowerCase();
  for (const k in headers) {
    if (k.toLowerCase() === want && headers[k] != null) return String(headers[k]);
  }
  return "";
}
function cacheKeyFor(headers) {
  const auth = headerValue(headers, "Authorization") || headerValue(headers, "X-RevenueCat-API-Key");
  const bundle = headerValue(headers, "X-Client-Bundle-ID");
  const seed = host + "|" + (auth || bundle || "anon") + "|" + bundle;
  return CACHE_PREFIX + djb2(seed);
}
function loadCache(key) {
  const empty = { prods: [], ents: {} };
  try {
    const raw = $persistentStore.read(key);
    if (!raw) return empty;
    const j = JSON.parse(raw);
    return {
      prods: Array.isArray(j.prods) ? j.prods.filter(isStr) : [],
      ents: (j.ents && typeof j.ents === "object") ? j.ents : {}
    };
  } catch (e) { return empty; }
}
function mergeCache(a, b) {
  const prods = (a.prods || []).slice();
  (b.prods || []).forEach(function (p) { uniqPush(prods, p); });
  const ents = {};
  Object.keys(a.ents || {}).forEach(function (k) { ents[k] = a.ents[k]; });
  Object.keys(b.ents || {}).forEach(function (k) { if (isStr(b.ents[k])) ents[k] = b.ents[k]; });
  return { prods: prods, ents: ents, ts: Date.now() };
}
function saveCache(key, cache) {
  try { $persistentStore.write(JSON.stringify(cache), key); } catch (e) {}
}
function notify(sub, body) {
  try { $notification.post("Reven v" + VERSION, sub, String(body)); } catch (e) {}
}
function notifyOnce(throttleKey, sub, body) {
  try {
    const last = parseInt($persistentStore.read(NOTICE_PREFIX + throttleKey) || "0", 10) || 0;
    if (Date.now() - last < NOTICE_INTERVAL_MS) return;
    $persistentStore.write(String(Date.now()), NOTICE_PREFIX + throttleKey);
  } catch (e) {}
  notify(sub, body);
}
function summarize(cache) {
  const ents = Object.keys(cache.ents || {});
  return "商品(" + (cache.prods || []).length + "): " + (cache.prods || []).slice(0, 4).join(", ") +
         (ents.length ? "\n权益(" + ents.length + "): " + ents.join(", ") : "");
}

// ---------- 从 offerings 提取真实 productID / entitlement 映射 ----------
function entIdsOf(product, pkg) {
  const ids = [];
  const collect = function (src) {
    if (!src) return;
    if (Array.isArray(src)) {
      src.forEach(function (x) {
        if (isStr(x)) ids.push(x.trim());
        else if (x && typeof x === "object" && isStr(x.identifier)) ids.push(x.identifier.trim());
      });
    } else if (typeof src === "object") {
      Object.keys(src).forEach(function (k) { ids.push(k); });
    } else if (isStr(src)) {
      ids.push(src.trim());
    }
  };
  if (product) {
    collect(product.entitlements);
    collect(product.entitlement_identifiers);
  }
  if (pkg) collect(pkg.entitlement_identifiers);
  return ids;
}
function pidsOf(product, pkg) {
  const pids = [];
  if (pkg) {
    uniqPush(pids, pkg.platform_product_identifier);
    uniqPush(pids, pkg.product_identifier);
  }
  if (product) {
    uniqPush(pids, product.identifier);
    uniqPush(pids, product.platform_product_identifier);
    uniqPush(pids, product.product_identifier);
    uniqPush(pids, product.product_id);
    ["identifiers", "product_ids", "productIdentifiers"].forEach(function (k) {
      if (Array.isArray(product[k])) product[k].forEach(function (x) { uniqPush(pids, x); });
    });
  }
  return pids;
}
function parseOfferings(j) {
  const out = { prods: [], ents: {} };
  function addNodes(product, pkg) {
    const ents = entIdsOf(product, pkg);
    const pids = pidsOf(product, pkg);
    pids.forEach(function (p) { uniqPush(out.prods, p); });
    if (pids.length && ents.length) {
      ents.forEach(function (e) {
        if (!isStr(out.ents[e])) out.ents[e] = pids[0];
      });
    }
  }
  function walk(node, depth) {
    if (!node || depth > 8) return;
    if (Array.isArray(node)) { node.forEach(function (x) { walk(x, depth + 1); }); return; }
    if (typeof node !== "object") return;
    if (node.product && typeof node.product === "object") addNodes(node.product, node);
    if ((node.entitlements !== undefined || node.entitlement_identifiers !== undefined) &&
        (isStr(node.identifier) || Array.isArray(node.identifiers))) {
      addNodes(node, null);
    }
    Object.keys(node).forEach(function (k) {
      if (k === "product" && node[k] && typeof node[k] === "object" && node[k].entitlements !== undefined) {
        walk(node[k], depth + 1);
        return;
      }
      const v = node[k];
      if (v && typeof v === "object") walk(v, depth + 1);
    });
  }
  walk(j, 0);
  return out;
}

// ---------- 构造响应 ----------
const CFG = parseArg();
const REQ = (typeof $request !== "undefined" && $request) ? $request : {};
const url = REQ.url || "";
const host = (url.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";

function appUserId() {
  const m = url.match(/\/v1\/subscribers\/([^\/?#]+)/);
  if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
  if (REQ.body && typeof REQ.body === "string") {
    try {
      const j = JSON.parse(REQ.body);
      if (j.app_user_id) return String(j.app_user_id);
      if (j.original_app_user_id) return String(j.original_app_user_id);
    } catch (e) {}
  }
  return "$RCAnonymousID:reven";
}

function activeEntitlements(cache) {
  const ents = [];
  CFG.ents.forEach(function (e) { if (ents.indexOf(e) < 0) ents.push(e); });
  Object.keys(cache.ents || {}).forEach(function (e) { if (ents.indexOf(e) < 0) ents.push(e); });
  if (ents.length === 0) ents.push("pro");
  return ents;
}
function productFor(ent, idx, cache) {
  if (cache.ents && isStr(cache.ents[ent])) return cache.ents[ent];
  if (CFG.prods.length) return CFG.prods[idx] || CFG.prods[0];
  if (cache.prods.length) return cache.prods[0];
  return "reven.lifetime";
}

function rcBody(cache) {
  const uid = appUserId();
  const entsActive = activeEntitlements(cache);
  const entitlements = {}, subscriptions = {};
  const usedProds = [];
  entsActive.forEach(function (ent, i) {
    const pid = productFor(ent, i, cache);
    uniqPush(usedProds, pid);
    entitlements[ent] = {
      expires_date: EXPIRES, product_identifier: pid, purchase_date: PURCHASE,
      original_purchase_date: PURCHASE, store: "app_store", ownership_type: "PURCHASED"
    };
  });
  const allProds = [];
  (cache.prods || []).forEach(function (p) { uniqPush(allProds, p); });
  CFG.prods.forEach(function (p) { uniqPush(allProds, p); });
  usedProds.forEach(function (p) { uniqPush(allProds, p); });
  allProds.forEach(function (pid) {
    subscriptions[pid] = {
      expires_date: EXPIRES, purchase_date: PURCHASE, original_purchase_date: PURCHASE,
      store: "app_store", ownership_type: "PURCHASED", is_sandbox: false,
      period_type: "normal", billing_issues_detected_at: null, unsubscribe_detected_at: null
    };
  });
  return JSON.stringify({
    request_date: nowISO(), request_date_ms: Date.now(),
    subscriber: {
      entitlements: entitlements, subscriptions: subscriptions, non_subscriptions: {},
      other_purchases: {}, original_app_user_id: uid, first_seen: PURCHASE, last_seen: nowISO(),
      management_url: null, original_application_version: "1.0"
    }
  });
}

function swBody() {
  return JSON.stringify({
    entitlements: CFG.ents.length ? CFG.ents : ["pro"],
    customerInfo: {
      subscriptions: [],
      nonSubscriptions: [],
      entitlements: (CFG.ents.length ? CFG.ents : ["pro"]).map(function (id) {
        return {
          identifier: id, type: "SERVICE_LEVEL", isActive: true,
          productIds: CFG.prods.length ? CFG.prods : ["reven.lifetime"], isLifetime: true, willRenew: true
        };
      })
    }
  });
}

function adBody(u) {
  const m = u.match(/\/profiles\/([^\/?#]+)/);
  const uid = m ? decodeURIComponent(m[1]) : "$ADAPTY_ANON";
  const levels = {};
  const ents = CFG.ents.length ? CFG.ents : ["pro"];
  ents.forEach(function (id) {
    levels[id] = {
      id: id, is_active: true, expires_at: EXPIRES, will_renew: true,
      vendor_product_id: CFG.prods.length ? CFG.prods[0] : "reven.lifetime", store: "app_store"
    };
  });
  return JSON.stringify({ profile_id: uid, access_levels: levels, subscriptions: {} });
}

// ---------- 主流程 ----------
function sendFakeRc(cache) {
  $done({ response: {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: rcBody(cache)
  } });
}

function offeringsUrlFor() {
  const m = url.match(/^(https?:\/\/[^\/]+)(\/[^?#]*)/);
  if (!m) return "";
  const base = m[1], pathPart = m[2].replace(/\/+$/, "");
  const sub = pathPart.match(/^\/v1\/subscribers\/([^\/]+)$/i);
  if (sub) return base + "/v1/subscribers/" + sub[1] + "/offerings";
  const uid = appUserId();
  if (uid) return base + "/v1/subscribers/" + encodeURIComponent(uid) + "/offerings";
  return "";
}

function prefetchHeaders() {
  const src = requestHeaders();
  const h = {};
  Object.keys(src).forEach(function (k) {
    const lk = k.toLowerCase();
    if (lk === "content-length" || lk === "content-type" || lk === "host" ||
        lk === "etag" || lk === "if-none-match" || lk === "x-revenuecat-etag" ||
        lk === "accept-encoding" || lk === "connection") return;
    h[k] = src[k];
  });
  h["Accept"] = "application/json";
  return h;
}

function handleRequest() {
  const method = String(REQ.method || "GET").toUpperCase();
  const path = pathOf(url);

  if (RC_HOSTS.indexOf(host) >= 0) {
    // offerings 读取：交给真实服务器（响应由 http-response 规则学习）
    if (/\/offerings\/?$/i.test(path)) { $done({}); return; }
    // 只有「查订阅状态」和「提交收据」才伪造
    const isSubGet = method === "GET" && /^\/v1\/subscribers\/[^\/]+\/?$/i.test(path);
    const isReceipt = method === "POST" && /\/receipts\/?$/i.test(path);
    if (!isSubGet && !isReceipt) { $done({}); return; }

    const key = cacheKeyFor(requestHeaders());
    let cache = loadCache(key);
    if (cache.prods.length) {
      notifyOnce(key + "_hit", "命中缓存 " + host + pathOf(url), summarize(cache));
      sendFakeRc(cache); return;
    }

    // 还没有学到真实 productID：先从同一 App 的 offerings 接口预取
    const offUrl = offeringsUrlFor();
    if (typeof $httpClient === "undefined" || !$httpClient.get || !offUrl) {
      sendFakeRc(cache); return;
    }
    let finished = false;
    const fallback = function () {
      if (finished) return;
      finished = true;
      sendFakeRc(cache);
    };
    let timer = null;
    try { timer = setTimeout(fallback, PREFETCH_TIMEOUT_MS + 500); } catch (e) {}
    try {
      $httpClient.get({ url: offUrl, headers: prefetchHeaders(), timeout: PREFETCH_TIMEOUT_MS }, function (err, resp, data) {
        if (finished) return;
        finished = true;
        try { clearTimeout(timer); } catch (e) {}
        if (!err && data && resp && resp.status >= 200 && resp.status < 300) {
          try {
            const learned = parseOfferings(JSON.parse(String(data)));
            if (learned.prods.length || Object.keys(learned.ents).length) {
              cache = mergeCache(cache, learned);
              saveCache(key, cache);
              console.log("[reven] learned " + cache.prods.length + " product(s): " + cache.prods.join(","));
              notifyOnce(key + "_learn", "已学到 productID " + host, summarize(cache));
            } else {
              notifyOnce(key + "_pfail", "offerings 里没解析到商品", "HTTP 200，但商品/权益均为空");
            }
          } catch (e) {
            console.log("[reven] offerings parse err: " + e.message);
            notifyOnce(key + "_pfail", "offerings 解析失败", e.message);
          }
        } else {
          console.log("[reven] offerings prefetch failed: " + (err || ("status " + (resp && resp.status))));
          notifyOnce(key + "_pfail", "offerings 预取失败", (err || ("HTTP " + (resp && resp.status))) + "\n兜底商品: " + (CFG.prods[0] || "reven.lifetime"));
        }
        sendFakeRc(cache);
      });
    } catch (e) {
      console.log("[reven] prefetch throw: " + e.message);
      notifyOnce(key + "_pfail", "offerings 预取异常", e.message);
      fallback();
    }
    return;
  }

  if (host === SW_HOST) {
    notifyOnce("sw_" + host, "命中 Superwall", pathOf(url));
    $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: swBody() } });
    return;
  }
  if (host === AD_HOST) {
    notifyOnce("ad_" + host, "命中 Adapty", pathOf(url));
    $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: adBody(url) } });
    return;
  }
  $done({});
}

// http-response 模式：被动学习真实 offerings 响应，原样放行
function handleResponse() {
  const path = pathOf(url);
  const body = ($response && typeof $response.body === "string") ? $response.body : "";
  if (RC_HOSTS.indexOf(host) >= 0 && /\/offerings\/?$/i.test(path) && body) {
    try {
      const learned = parseOfferings(JSON.parse(body));
      if (learned.prods.length || Object.keys(learned.ents).length) {
        const key = cacheKeyFor(requestHeaders());
        const merged = mergeCache(loadCache(key), learned);
        saveCache(key, merged);
        console.log("[reven] offerings captured: " + merged.prods.length + " product(s), " + Object.keys(merged.ents).length + " ent(s)");
        notifyOnce(key + "_resp", "抓到 offerings 响应 " + host, summarize(merged));
      }
    } catch (e) {
      console.log("[reven] offerings learn parse err: " + e.message);
    }
  }
  $done({});
}

(function main() {
  try {
    const ua = headerValue(requestHeaders(), "User-Agent");
    if (CFG.bypass.some(function (k) { return k && ua.indexOf(k) >= 0; })) { $done({}); return; }
    if (typeof $response !== "undefined" && $response) { handleResponse(); return; }
    handleRequest();
  } catch (e) {
    notify("脚本异常", (e && e.message) + "\n" + pathOf(url));
    $done({});
  }
})();
