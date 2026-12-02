// sk1-verify-local.js — StoreKit 1 verifyReceipt 本地伪造（Loon，无需越狱）
// 拦截 buy.itunes.apple.com / sandbox.itunes.apple.com 的 /verifyReceipt
// 返回 status:0 + 伪造 in_app，让客户端认为已购买
// 参数：BundleId / ProductIds / ExpiresMs / Quantity

const HOSTS = ["buy.itunes.apple.com", "sandbox.itunes.apple.com"];
const NOW = Date.now();

// ---------- 参数 ----------
function cfg() {
  const c = { bundle: "", prods: [], expires: 4102444800000, qty: "1" }; // 2100-01-01
  let a = (typeof $argument !== "undefined") ? $argument : undefined;
  if (a == null || a === "") return c;
  if (typeof a === "string") {
    const s = a.trim();
    if (s[0] === "{") { try { a = JSON.parse(s); } catch (e) { a = s; } }
  }
  if (a && typeof a === "object" && !Array.isArray(a)) {
    const g = (k) => a[k] !== undefined ? a[k] : a[k.toLowerCase()];
    if (g("BundleId")) c.bundle = String(g("BundleId")).trim();
    if (g("ProductIds")) c.prods = String(g("ProductIds")).split(",").map(x => x.trim()).filter(Boolean);
    if (g("ExpiresMs")) c.expires = Number(g("ExpiresMs")) || c.expires;
    if (g("Quantity")) c.qty = String(g("Quantity"));
  } else if (typeof a === "string") {
    const m1 = a.match(/BundleId=([^&]+)/i), m2 = a.match(/ProductIds=([^&]+)/i);
    if (m1) c.bundle = decodeURIComponent(m1[1]);
    if (m2) c.prods = decodeURIComponent(m2[1]).split(",").map(x => x.trim()).filter(Boolean);
  }
  return c;
}

const C = cfg();
const url = $request.url || "";
const host = (url.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";

if (HOSTS.indexOf(host) < 0 || !/\/verifyReceipt(\?|$)/.test(url)) {
  $done({});
} else if (C.prods.length === 0) {
  // 没配 product id 就不要乱回，避免把正常购买流程搞坏
  $done({});
} else {
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: body() } });
}

// ---------- 构造伪造响应 ----------
function iso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"); }

function body() {
  const inApp = C.prods.map((pid, i) => ({
    quantity: C.qty,
    product_id: pid,
    transaction_id: String(1000000000000 + i),
    original_transaction_id: String(1000000000000 + i),
    purchase_date: iso(NOW - 86400000),
    purchase_date_ms: String(NOW - 86400000),
    purchase_date_pst: iso(NOW - 86400000),
    original_purchase_date: iso(NOW - 86400000),
    original_purchase_date_ms: String(NOW - 86400000),
    original_purchase_date_pst: iso(NOW - 86400000),
    is_trial_period: "false",
    in_app_ownership_type: "PURCHASED"
  }));

  const receipt = {
    receipt_type: "Production",
    adam_id: 0,
    app_item_id: 0,
    bundle_id: C.bundle,
    application_version: "1.0",
    download_id: 0,
    version_external_identifier: 0,
    receipt_creation_date: iso(NOW),
    receipt_creation_date_ms: String(NOW),
    receipt_creation_date_pst: iso(NOW),
    request_date: iso(NOW),
    request_date_ms: String(NOW),
    request_date_pst: iso(NOW),
    original_purchase_date: iso(NOW),
    original_purchase_date_ms: String(NOW),
    original_purchase_date_pst: iso(NOW),
    original_application_version: "1.0",
    in_app: inApp
  };

  return JSON.stringify({
    status: 0,
    environment: "Production",
    receipt: receipt,
    latest_receipt_info: inApp,
    latest_receipt: "",
    "is-retryable": false
  });
}
