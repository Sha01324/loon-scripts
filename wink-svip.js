// Wink 3.23.0 SVIP 响应改写（Loon http-response）
// 依据：/v2/user/vip_info_by_group.json 与 /v2/user/info_by_entrance.json 中的
// vip_info 对象被解析为 MTSubscriptionVipInfo；其中 vip_detail(JSON key: membership).id
// 等于字符串 "29" 且 is_vip=true 时，客户端计算 _isSVIP=true（IAPVIPInfo），
// 从而会员卡显示 Wink SVIP、userVIPType=2。
// 只改写包含布尔键 is_vip 的对象，其余 JSON 原样放行。

(function () {
  var url = ($request && $request.url) || "";
  var body = $response && $response.body;
  if (!body) {
    $done({});
    return;
  }

  var obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    $done({});
    return;
  }

  var hit = false;

  function patch(o) {
    if (!o || typeof o !== "object") return;
    if (!Array.isArray(o) && typeof o.is_vip === "boolean") {
      o.is_vip = true;
      o.use_vip = true;
      o.limit_type = 0;
      o.have_valid_contract = true;
      o.show_renew_flag = true;
      o.in_trial_period = false;
      o.in_grace_period = false;
      o.derive_type = 2;
      o.derive_type_name = "SVIP";
      o.type = 2;
      o.sub_type = 2;
      o.sub_type_name = "SVIP";
      o.vip_type = 2;
      o.vip_name = "SVIP";
      o.type_name = "SVIP";
      o.multi_level_user_identity_text = "SVIP";
      o.active_promotion_status = 0;
      o.valid_time = 1700000000000;   // 2023-11-14，毫秒
      o.invalid_time = 1893456000000; // 2030-01-01，毫秒
      // MTSubscriptionVipDetail 的 JSON key 是 membership；id "29" 对应 SVIP
      o.membership = {
        id: "29",
        membership_id: "29",
        membership_name: "SVIP",
        status_name: "SVIP",
        display_name: "SVIP",
        level: 2,
        level_name: "SVIP"
      };
      hit = true;
    }
    if (Array.isArray(o)) {
      for (var i = 0; i < o.length; i++) patch(o[i]);
    } else {
      for (var k in o) {
        if (Object.prototype.hasOwnProperty.call(o, k)) patch(o[k]);
      }
    }
  }

  try {
    patch(obj);
  } catch (e) {
    $done({});
    return;
  }

  if (!hit) {
    $done({});
    return;
  }

  // 12 小时内只提醒一次，确认脚本已命中
  try {
    var last = parseInt($persistentStore.read("wink_svip_last_notify") || "0", 10);
    var now = new Date().getTime();
    if (!last || now - last > 12 * 3600 * 1000) {
      $persistentStore.write(String(now), "wink_svip_last_notify");
      $notification.post("Wink SVIP", "会员响应已改写", "会员等级：SVIP（到期 2030-01-01）");
    }
  } catch (e) {}

  $done({ body: JSON.stringify(obj) });
})();
