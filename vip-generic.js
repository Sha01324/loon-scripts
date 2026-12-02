// vip-generic.js — 通用 VIP 字段改写（http-response）
// 适用：响应 JSON 里已经带 VIP 布尔/状态字段的 App（如 Graphionica 的 isV）
// 不适用：响应里没有 VIP 字段、需要凭空构造对象的 App（如极简排班 result:null）
//
// 参数：
//   Hosts      = 域名白名单，逗号分隔（必填，避免误伤其他 App）
//   ExtraKeys  = 额外要改的字段名，逗号分隔（小写）
//   Aggressive = 1 时也改 vip/premium/pro 这类裸字段和日期；0 只改 is*/has* 前缀
//
// 安全策略：只把「明确表示否」的值改成正（false→true, 0→1, "0"→"1", "false"→"true"），
// 已经是 true/1 的不动；不增删字段、不改数组长度。

var FAR_DATE = "2999-12-31 23:59:59";
var FAR_ISO = "2999-12-31T23:59:59Z";

var SAFE_KEYS = [
  "isvip", "is_vip", "isv", "is_v",
  "ispremium", "is_premium", "isprem",
  "ispro", "is_pro",
  "issubscribed", "is_subscribed", "subscribed",
  "ismember", "is_member",
  "ispaid", "is_paid",
  "isforever", "is_forever",
  "islifetime", "is_lifetime",
  "hasvip", "has_vip", "haspremium", "has_premium", "haspro", "has_pro",
  "vipstatus", "vip_status", "vipflag", "vip_flag",
  "isunlocked", "is_unlocked", "unlocked"
];
var AGGR_KEYS = ["vip", "premium", "pro", "member", "paid", "lifetime", "forever"];

var DATE_RE = /(vip|premium|pro|subscri|member|paid|lifetime)[_-]?(expire|expiry|expiration|end|valid|until|deadline|due)/i;
var TYPE_RE = /(vip|premium|pro|subscri|member)[_-]?(type|level|status|tier|state)/i;
var BAD_TYPE = /^(none|free|normal|basic|trial|expired|inactive|0)$/i;

function looksDate(s) {
  return /^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(s) || /^\d{10,13}$/.test(s);
}

function walk(node, path, changed, KEY_SET) {
  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) walk(node[i], path + "[" + i + "]", changed, KEY_SET);
    return;
  }
  if (!node || typeof node !== "object") return;

  var keys = Object.keys(node);
  for (var n = 0; n < keys.length; n++) {
    var k = keys[n];
    var v = node[k];
    var lk = k.toLowerCase();
    var p = path ? path + "." + k : k;

    if (KEY_SET[lk]) {
      if (v === false) { node[k] = true; changed.push(p); }
      else if (v === 0) { node[k] = 1; changed.push(p); }
      else if (v === "0") { node[k] = "1"; changed.push(p); }
      else if (v === "false") { node[k] = "true"; changed.push(p); }
    } else if (typeof v === "string" && looksDate(v) && DATE_RE.test(lk)) {
      node[k] = v.indexOf("T") >= 0 ? FAR_ISO : FAR_DATE;
      changed.push(p);
    } else if (typeof v === "string" && TYPE_RE.test(lk) && BAD_TYPE.test(v.trim())) {
      node[k] = "forever";
      changed.push(p);
    }

    walk(node[k], p, changed, KEY_SET);
  }
}

// ---------- 参数 ----------
function cfg() {
  var c = { hosts: [], extra: [], aggressive: false };
  var a = (typeof $argument !== "undefined") ? $argument : undefined;
  if (a == null || a === "") return c;
  if (typeof a === "string") {
    var s = a.trim();
    if (s.charAt(0) === "{") { try { a = JSON.parse(s); } catch (e) { a = s; } }
  }
  if (a && typeof a === "object" && !Array.isArray(a)) {
    var g = function (k) { return a[k] !== undefined ? a[k] : a[k.toLowerCase()]; };
    if (g("Hosts")) c.hosts = String(g("Hosts")).split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (g("ExtraKeys")) c.extra = String(g("ExtraKeys")).split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (g("Aggressive")) c.aggressive = String(g("Aggressive")).trim() === "1";
  } else if (typeof a === "string") {
    var m1 = a.match(/Hosts=([^&]+)/i), m2 = a.match(/ExtraKeys=([^&]+)/i), m3 = a.match(/Aggressive=([^&]+)/i);
    if (m1) c.hosts = decodeURIComponent(m1[1]).split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (m2) c.extra = decodeURIComponent(m2[1]).split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (m3) c.aggressive = decodeURIComponent(m3[1]).trim() === "1";
  }
  return c;
}

// ---------- 主流程 ----------
var C = cfg();
var url = $request.url || "";
var host = (url.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";
var hostLower = host.toLowerCase();

var KEY_SET = {};
SAFE_KEYS.forEach(function (k) { KEY_SET[k] = 1; });
if (C.aggressive) AGGR_KEYS.forEach(function (k) { KEY_SET[k] = 1; });
C.extra.forEach(function (k) { KEY_SET[k] = 1; });

if (C.hosts.length === 0 || C.hosts.indexOf(hostLower) < 0) {
  $done({});
} else {
  var body = $response.body;
  if (!body) {
    $done({});
  } else {
    var obj = null;
    try { obj = JSON.parse(body); } catch (e) { obj = null; }
    if (obj === null) {
      $done({});
    } else {
      var changed = [];
      walk(obj, "", changed, KEY_SET);
      if (changed.length === 0) {
        $done({});
      } else {
        console.log("[vip-generic] " + host + " -> " + changed.join(", "));
        $done({ body: JSON.stringify(obj) });
      }
    }
  }
}
