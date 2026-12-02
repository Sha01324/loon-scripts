// itunes-auto.js — 自动查询 App 内购，注入最贵套餐凭证
// 链路：verifyReceipt -> receipt 解 bundle_id -> iTunes lookup -> 内购 API -> buyParams.offerName + price -> 选最贵 -> 伪造响应
// 缓存：$persistentStore，key=univ_iap_<bundleId>，value=<productId>|<ts>
var ENABLED = true;
var EXPIRES = "2099-09-09";
var COUNTRY = "CN";
try {
  if (typeof $argument === "string" && $argument) {
    var A = JSON.parse($argument);
    if (A.Enabled !== undefined) ENABLED = String(A.Enabled) !== "false";
    if (A.Expires) EXPIRES = String(A.Expires).trim();
    if (A.Country) COUNTRY = String(A.Country).trim().toUpperCase();
  }
} catch (e) {}
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var url = $request.url || "";
if (!ENABLED) { $done({}); }
else if (!/\/verifyReceipt/.test(url)) { $done({}); }
else { main(); }

function main() {
  var bid = extractBundleId();
  if (!bid) { console.log("[auto] no bundle id"); notify("iTunes自动", "未解出 bundle_id，已放行"); $done({}); return; }
  notify("iTunes自动", "bid=" + bid);
  var key = "univ_iap_" + bid;
  var cached = $persistentStore.read(key);
  if (cached) {
    var pid = String(cached).split("|")[0];
    if (pid) { console.log("[auto] cache " + bid + " -> " + pid); notify("iTunes自动", bid + "\n缓存命中: " + pid); respond(bid, pid); return; }
  }
  lookup(bid);
}

function extractBundleId() {
  try {
    var body = $request.body;
    if (!body) return "";
    var j = JSON.parse(body);
    var b64 = j["receipt-data"];
    if (!b64) return "";
    var raw = atob(b64);
    // ASN.1：bundle_id 是 payload 里 INTEGER 2 之后的 OCTET STRING
    var idx = raw.indexOf("\x02\x01\x02\x04");
    if (idx >= 0) {
      var ln = raw.charCodeAt(idx + 4);
      if (ln > 2 && ln < 100) {
        var bid = raw.substr(idx + 5, ln);
        if (/^[a-zA-Z0-9][a-zA-Z0-9.-]+$/.test(bid)) return bid;
      }
    }
    // fallback：正则 + 去掉尾部 ASN.1 tag 数字
    var cands = raw.match(/[a-zA-Z0-9][a-zA-Z0-9-]*(?:\.[a-zA-Z0-9][a-zA-Z0-9-]*){2,}/g) || [];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.length > 80) continue;
      if (/apple\.com|apple\.cn|icloud|mzstatic|certificateauthority/i.test(c)) continue;
      if (/\d$/.test(c)) c = c.replace(/\d+$/, "");
      if (c.split(".").length >= 2) return c;
    }
  } catch (e) { console.log("[auto] receipt parse err: " + e.message); }
  return "";
}

function lookup(bid) {
  var u = "https://itunes.apple.com/lookup?bundleId=" + encodeURIComponent(bid) + "&country=" + COUNTRY;
  console.log("[auto] GET " + u);
  var done = false;
  var timer = setTimeout(function () {
    if (!done) { done = true; notify("iTunes自动", "lookup超时，用备用套餐\nbid=" + bid); fallback(bid); }
  }, 6000);
  $httpClient.get({ url: u, timeout: 8000, node: "Direct" }, function (err, resp, data) {
    if (done) return;
    done = true;
    try { clearTimeout(timer); } catch (e) {}
    if (err || !data) {
      console.log("[auto] lookup fail err=" + (err || "empty") + " status=" + (resp && resp.status));
      notify("iTunes自动", "lookup失败\nbid=" + bid + "\nerr=" + (err || "empty"));
      $done({}); return;
    }
    var j; try { j = JSON.parse(data); } catch (e) { notify("iTunes自动", "lookup返回非JSON"); $done({}); return; }
    var r = (j.results || [])[0];
    if (!r || !r.trackId) { notify("iTunes自动", "查不到trackId " + bid); $done({}); return; }
    fetchIAP(bid, r.trackId);
  });
}

function fetchIAP(bid, tid) {
  var u = "https://apps.apple.com/api/apps/v1/catalog/" + COUNTRY + "/apps/" + tid +
          "?platform=web&views=top-in-app-purchasables&l=zh-Hans-CN";
  console.log("[auto] GET " + u);
  var done2 = false;
  var timer2 = setTimeout(function () {
    if (!done2) { done2 = true; notify("iTunes自动", "内购接口超时"); $done({}); }
  }, 8000);
  $httpClient.get({ url: u, headers: { "User-Agent": UA }, timeout: 12000, node: "Direct" }, function (err, resp, data) {
    if (done2) return;
    done2 = true;
    try { clearTimeout(timer2); } catch (e) {}
    if (err || !data) {
      console.log("[auto] iap fail err=" + (err || "empty") + " status=" + (resp && resp.status));
      notify("iTunes自动", "内购查询失败\nerr=" + (err || "empty") + "\nstatus=" + (resp && resp.status));
      $done({}); return;
    }
    var j; try { j = JSON.parse(data); } catch (e) { $done({}); return; }
    var items = [];
    (j.data || []).forEach(function (x) {
      var v = (x.views || {})["top-in-app-purchasables"];
      ((v && v.data) || []).forEach(function (it) {
        var a = it.attributes || {};
        var o = (a.offers || [])[0] || {};
        var m = String(o.buyParams || "").match(/offerName=([^&]+)/);
        if (!m) return;
        items.push({ pid: decodeURIComponent(m[1]), price: Number(o.price) || 0, name: a.name || "" });
      });
    });
    if (!items.length) { console.log("[auto] no iap"); notify("iTunes自动", bid + "\n没有查到内购列表"); $done({}); return; }
    items.sort(function (a, b) { return b.price - a.price; });
    var best = items[0];
    $persistentStore.write(best.pid + "|" + Date.now(), "univ_iap_" + bid);
    console.log("[auto] " + bid + " -> " + best.pid + " (" + best.name + " " + best.price + ")");
    notify("iTunes自动", bid + "\n最贵套餐: " + best.pid + " (" + best.name + " ¥" + best.price + ")");
    respond(bid, best.pid);
  });
}

function fallback(bid) {
  var cands = ["premium_year", "premium_month", "premium_lifetime", "pro_year", "pro", "vip", "lifetime",
               bid + ".pro", bid + ".year", bid + ".vip", bid + ".lifetime"];
  var list = [];
  var NOW = Date.now(), pd = NOW - 86400000, EXP = 4102444800000;
  for (var i = 0; i < cands.length; i++) {
    var rid = String(1000000000000 + i);
    list.push({
      quantity: "1", product_id: cands[i], transaction_id: rid, original_transaction_id: rid,
      purchase_date: ad(pd), purchase_date_ms: String(pd), purchase_date_pst: ad(pd),
      original_purchase_date: ad(pd), original_purchase_date_ms: String(pd), original_purchase_date_pst: ad(pd),
      expires_date: ad(EXP), expires_date_ms: String(EXP), expires_date_pst: ad(EXP),
      is_trial_period: "false", is_in_intro_offer_period: "false",
      in_app_ownership_type: "PURCHASED", web_order_line_item_id: "1000000000002"
    });
  }
  var receipt = {
    receipt_type: "Production", adam_id: 0, app_item_id: 0, bundle_id: bid,
    application_version: "1.0", download_id: 0, version_external_identifier: 0,
    receipt_creation_date: ad(NOW), receipt_creation_date_ms: String(NOW), receipt_creation_date_pst: ad(NOW),
    request_date: ad(NOW), request_date_ms: String(NOW), request_date_pst: ad(NOW),
    original_purchase_date: ad(pd), original_purchase_date_ms: String(pd), original_purchase_date_pst: ad(pd),
    original_application_version: "1.0", in_app: list
  };
  var body = JSON.stringify({
    status: 0, environment: "Production", receipt: receipt, latest_receipt_info: list,
    latest_receipt: btoa(JSON.stringify(receipt)), "is-retryable": false
  });
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: body } });
}

function respond(bid, pid) {
  var NOW = Date.now(), pd = NOW - 86400000;
  var EXP = 4102444800000;
  var rid = "1000000000001";
  var item = {
    quantity: "1", product_id: pid, transaction_id: rid, original_transaction_id: rid,
    purchase_date: ad(pd), purchase_date_ms: String(pd), purchase_date_pst: ad(pd),
    original_purchase_date: ad(pd), original_purchase_date_ms: String(pd), original_purchase_date_pst: ad(pd),
    expires_date: ad(EXP), expires_date_ms: String(EXP), expires_date_pst: ad(EXP),
    is_trial_period: "false", is_in_intro_offer_period: "false",
    in_app_ownership_type: "PURCHASED", web_order_line_item_id: "1000000000002"
  };
  var receipt = {
    receipt_type: "Production", adam_id: 0, app_item_id: 0, bundle_id: bid,
    application_version: "1.0", download_id: 0, version_external_identifier: 0,
    receipt_creation_date: ad(NOW), receipt_creation_date_ms: String(NOW), receipt_creation_date_pst: ad(NOW),
    request_date: ad(NOW), request_date_ms: String(NOW), request_date_pst: ad(NOW),
    original_purchase_date: ad(pd), original_purchase_date_ms: String(pd), original_purchase_date_pst: ad(pd),
    original_application_version: "1.0", in_app: [item]
  };
  var body = JSON.stringify({
    status: 0, environment: "Production", receipt: receipt, latest_receipt_info: [item],
    latest_receipt: btoa(JSON.stringify(receipt)),
    pending_renewal_info: [{
      auto_renew_product_id: pid, original_transaction_id: rid, product_id: pid,
      auto_renew_status: "1", expiration_intent: "1",
      is_in_billing_retry_period: "0", is_in_intro_offer_period: "false"
    }],
    "is-retryable": false
  });
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: body } });
}

function notify(title, body) {
  try { $notification.post(title, "", body); } catch (e) {}
}

function ad(ms) {
  var s = new Date(ms).toISOString();
  return s.slice(0, 10) + " " + s.slice(11, 19) + " Etc/GMT";
}
