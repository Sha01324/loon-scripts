// jjpb-vip.js — 极简排班（cn.qsfty.duty）VIP 本地伪造
// 依据：B 机（已是 VIP）抓到的 appVipUser/fetch 真实响应结构
// 关键字段：vipType=forever, vipValidateDate=2999-12-31
// 匹配：api.kotal.cn/payApi/appVipUser/fetch

const url = $request.url || "";
const isVipApi = /\/payApi\/appVipUser\/fetch/.test(url);

if (!isVipApi) {
  $done({});
} else {
  const uid = (url.match(/[?&]userId=([^&]+)/) || [])[1] || "";
  const userId = uid ? decodeURIComponent(uid) : "";
  const now = new Date();
  const pad = n => (n < 10 ? "0" + n : "" + n);
  const ts = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) +
             " " + pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());

  const result = {
    vipTime: "2026-09-02 21:24:51",
    mobile: "",
    oldRegistTime: ts,
    pwd: "",
    vipValidateDate: "2999-12-31",
    nickname: "",
    pwd2: "",
    wechat: "",
    uuid: "09022124fb845cb19a0e41ca8d51321e",
    email: "",
    message: "",
    registTime: ts,
    regist: false,
    msg: "",
    bind: false,
    userId: userId || "k841x0t0pgz8p29g",
    deviceId: "",
    vipType: "forever",
    error: ""
  };

  const body = JSON.stringify({ success: true, result: result, code: 200, message: "操作成功" });
  $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" }, body: body } });
}
