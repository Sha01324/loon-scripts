// graphionica.js v3 — 日期用 Apple 原生格式 "yyyy-MM-dd HH:mm:ss Etc/GMT"
// 只给 premium_year（chxm1023 配置同款），避免 App 取到 month 显示"一个月有效"
var BUNDLE_ID = "com.graphionica.ios";
var PRODUCT = "premium_year";
var EXP_MS = 4102444800000; // 2100-01-01 UTC

var url = $request.url || "";
if (!/\/verifyReceipt/.test(url)) { $done({}); }
else {
  var NOW = Date.now();
  var pd = NOW - 86400000;
  var rid = "1000000000001";
  var item = {
    quantity: "1",
    product_id: PRODUCT,
    transaction_id: rid,
    original_transaction_id: rid,
    purchase_date: appleDate(pd),
    purchase_date_ms: String(pd),
    purchase_date_pst: appleDate(pd),
    original_purchase_date: appleDate(pd),
    original_purchase_date_ms: String(pd),
    original_purchase_date_pst: appleDate(pd),
    expires_date: appleDate(EXP_MS),
    expires_date_ms: String(EXP_MS),
    expires_date_pst: appleDate(EXP_MS),
    is_trial_period: "false",
    is_in_intro_offer_period: "false",
    in_app_ownership_type: "PURCHASED",
    web_order_line_item_id: "1000000000002"
  };
  var receipt = {
    receipt_type: "Production",
    adam_id: 1607307427,
    app_item_id: 1607307427,
    bundle_id: BUNDLE_ID,
    application_version: "3.3.2",
    download_id: 0,
    version_external_identifier: 0,
    receipt_creation_date: appleDate(NOW),
    receipt_creation_date_ms: String(NOW),
    receipt_creation_date_pst: appleDate(NOW),
    request_date: appleDate(NOW),
    request_date_ms: String(NOW),
    request_date_pst: appleDate(NOW),
    original_purchase_date: appleDate(pd),
    original_purchase_date_ms: String(pd),
    original_purchase_date_pst: appleDate(pd),
    original_application_version: "1.0",
    in_app: [item]
  };
  var body = JSON.stringify({
    status: 0,
    environment: "Production",
    receipt: receipt,
    latest_receipt_info: [item],
    latest_receipt: btoa(JSON.stringify(receipt)),
    pending_renewal_info: [{
      auto_renew_product_id: PRODUCT,
      original_transaction_id: rid,
      product_id: PRODUCT,
      auto_renew_status: "1",
      expiration_intent: "1",
      is_in_billing_retry_period: "0",
      is_in_intro_offer_period: "false"
    }],
    "is-retryable": false
  });
  console.log("[graphionica] verifyReceipt -> status 0, " + PRODUCT);
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: body } });
}

function appleDate(ms) {
  var d = new Date(ms);
  var s = d.toISOString(); // 2026-12-01T10:00:00.000Z
  return s.slice(0, 10) + " " + s.slice(11, 19) + " Etc/GMT";
}
