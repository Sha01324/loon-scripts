// graphionica.js — 专用，参数写死，不依赖 $argument
// 依据：chxm1023/iTunes.js 的 Graphionica 配置 + 二进制里的 premium_year
var BUNDLE_ID = "com.graphionica.ios";
var PRODUCTS = ["premium_year", "premium_month"];
var EXP_MS = 4102444800000; // 2100-01-01

var url = $request.url || "";
if (!/\/verifyReceipt(\?|$)/.test(url)) { $done({}); }
else {
  var NOW = Date.now();
  var inApp = [];
  for (var i = 0; i < PRODUCTS.length; i++) {
    var pid = PRODUCTS[i];
    var rid = String(1000000000000 + i);
    var pd = NOW - 86400000;
    inApp.push({
      quantity: "1",
      product_id: pid,
      transaction_id: rid,
      original_transaction_id: rid,
      purchase_date: iso(pd),
      purchase_date_ms: String(pd),
      purchase_date_pst: iso(pd),
      original_purchase_date: iso(pd),
      original_purchase_date_ms: String(pd),
      original_purchase_date_pst: iso(pd),
      expires_date: iso(EXP_MS),
      expires_date_ms: String(EXP_MS),
      expires_date_pst: iso(EXP_MS),
      is_trial_period: "false",
      is_in_intro_offer_period: "false",
      in_app_ownership_type: "PURCHASED"
    });
  }
  var receipt = {
    receipt_type: "Production",
    adam_id: 1607307427,
    app_item_id: 1607307427,
    bundle_id: BUNDLE_ID,
    application_version: "3.3.2",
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
  var b64 = btoa(JSON.stringify(receipt));
  var body = JSON.stringify({
    status: 0,
    environment: "Production",
    receipt: receipt,
    latest_receipt_info: inApp,
    latest_receipt: b64,
    pending_renewal_info: [{
      auto_renew_product_id: PRODUCTS[0],
      original_transaction_id: inApp[0].transaction_id,
      product_id: PRODUCTS[0],
      auto_renew_status: "1"
    }],
    "is-retryable": false
  });
  console.log("[graphionica] verifyReceipt -> status 0, " + PRODUCTS.join(","));
  $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: body } });
}

function iso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"); }
