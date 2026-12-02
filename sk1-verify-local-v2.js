// sk1-verify-local.js v2 — StoreKit 1 verifyReceipt 本地伪造
// 对齐 SatellaJailed ReceiptGenerator 的响应结构：
//   - adam_id / app_item_id / download_id 用随机数（不是 0）
//   - 补 expires_date（2099）
//   - latest_receipt 填 base64(receipt)
//   - 补 pending_renewal_info
// 匹配策略改为「任意 host + 路径以 /verifyReceipt 结尾」，与 SatellaJailed 的 URLHook 一致
// 参数：BundleId / ProductIds / ExpiresMs / Quantity / StrictHost

const NOW = Date.now();
const EXP_MS = 4102444800000; // 2100-01-01

function cfg() {
  const c = { bundle: "", prods: [], expires: EXP_MS, qty: "1", strict: false };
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
    if (g("StrictHost")) c.strict = String(g("StrictHost")).trim() === "1";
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
const APPLE_HOSTS = ["buy.itunes.apple.com", "sandbox.itunes.apple.com"];

const isVerify = /\/verifyReceipt(\?|$)/.test(url);
const hostOK = C.strict ? APPLE_HOSTS.indexOf(host) >= 0 : true;

if (!isVerify || !hostOK || C.prods.length === 0) {
  $done({});
} else {
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: build() } });
}

function iso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"); }
function rnd() { return String(Math.floor(Math.random() * 0x07151129) + 1); }

function inAppItem(pid, i) {
  const rid = String(Number(rnd()) + i);
  const pd = NOW - 86400000;
  return {
    quantity: C.qty,
    product_id: pid,
    transaction_id: rid,
    original_transaction_id: rid,
    purchase_date: iso(pd),
    purchase_date_ms: String(pd),
    purchase_date_pst: iso(pd),
    original_purchase_date: iso(pd),
    original_purchase_date_ms: String(pd),
    original_purchase_date_pst: iso(pd),
    expires_date: iso(C.expires),
    expires_date_ms: String(C.expires),
    expires_date_pst: iso(C.expires),
    is_trial_period: "false",
    is_in_intro_offer_period: "false",
    in_app_ownership_type: "PURCHASED"
  };
}

function build() {
  const inApp = C.prods.map(inAppItem);
  const rid = rnd();
  const receipt = {
    receipt_type: "Production",
    adam_id: Number(rid),
    app_item_id: Number(rid),
    bundle_id: C.bundle,
    application_version: "1.0",
    download_id: Number(rid),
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

  // receipt 内容全为 ASCII，直接 btoa 即可
  const b64 = btoa(JSON.stringify(receipt));

  const renewal = C.prods.map(pid => ({
    auto_renew_product_id: pid,
    original_transaction_id: inApp[0] ? inApp[0].transaction_id : rid,
    product_id: pid,
    auto_renew_status: "1",
    expiration_intent: "1",
    is_in_billing_retry_period: "0",
    is_in_intro_offer_period: "false"
  }));

  return JSON.stringify({
    status: 0,
    environment: "Production",
    receipt: receipt,
    latest_receipt_info: inApp,
    latest_receipt: b64,
    pending_renewal_info: renewal,
    "is-retryable": false
  });
}
