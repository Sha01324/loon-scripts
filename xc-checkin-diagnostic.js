// 星驰签到只读诊断 v1.0.1 — 不联网、不写存储、不输出凭证。
// 不引用生产 XC.read()：它可能迁移旧存储并写入。
(function () {
  var lines = ["诊断版本：1.0.1", "诊断时间：" + new Date().toISOString()];
  function object(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function present(v) { return typeof v === "string" && v.trim().length > 0; }
  function sessionWriteTime(revision) {
    // XC.write生成Date.now()+随机后缀；仅提取时间，不输出rev原文。
    var m = typeof revision === "string" && revision.match(/^(\d{13})-[a-z0-9]{0,32}$/);
    if (!m || m[0] !== revision) return null;
    var at = Number(m[1]);
    if (!isFinite(at) || at < 946684800000 || at >= 4102444800000 || at > Date.now() + 300000) return null;
    return at;
  }
  function resultLabel(message) {
    var known = [
      [/^签到成功 \+\d+(?:\.\d+)? 额度 🎉$/, "签到成功"],
      [/^今日已签到，跳过。$/, "查询时今日已签到"],
      [/^今日已签到（重复请求），跳过。$/, "服务器提示今日已签到"],
      [/^访问凭证已失效，尚无配套续期凭证；请更新插件后登录一次。$/, "鉴权失败且缺少配套续期凭证"],
      [/^续期后仍未通过鉴权，请重新登录捕获配套凭证。$/, "续期后仍鉴权失败"],
      [/^续期网络错误，本次停止；凭证未清空，请稍后重试。$/, "续期网络错误"],
      [/^续期响应缺少完整凭证，本次停止，请重新登录。$/, "续期响应缺少完整凭证"],
      [/^(登录会话已变化，本次停止，避免签错账号；请重新运行。|续期期间账号或凭证已变化，已忽略旧响应，未继续签到。)$/, "会话变化，本次停止"],
      [/^签到网络异常，结果未知；请先查询状态，未自动重发。$/, "签到网络异常，结果未知"],
      [/^状态查询网络错误，本次未签到。$/, "状态查询网络错误，未签到"],
      [/^签到接口返回成功但缺少有效到账额度，结果需核对；未自动重发。$/, "成功响应缺少有效额度，需核对"],
      [/^本站未开启签到功能。$/, "服务端未开启签到"],
      [/^状态响应缺少有效的签到状态，本次未发起签到。$/, "状态响应格式异常，未签到"],
      [/^未找到访问凭证，请登录网站捕获，或运行手动设置脚本。$/, "未找到访问凭证"],
      [/^(凭证读取或存储失败，本次未继续签到；请检查存储或重新手动设置。|执行异常，未继续签到；请检查凭证存储或更新插件。)$/, "读取存储或执行异常"]
    ];
    for (var i = 0; i < known.length; i++) if (known[i][0].test(message)) return known[i][1];
    // 业务码可能含不可信内容，只输出固定阶段和三位HTTP状态。
    var m = message.match(/^(状态查询|签到|续期)失败（HTTP (\d{1,3})，业务码 [A-Za-z0-9_ -]{1,48}）；未确认签到成功。$/);
    if (m) return m[1] + "失败，HTTP " + m[2] + "（业务码不输出）";
    return "未识别的结果格式（原文不输出）";
  }
  try {
    var last = $persistentStore.read("xc_checkin_result");
    if (!last) lines.push("最后完成记录：无");
    else if (typeof last !== "string" || last.length > 2048) lines.push("最后完成记录：格式异常（原文不输出）");
    else {
      var match = last.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z) \| (.+)$/);
      if (!match || !isFinite(Date.parse(match[1])) || new Date(match[1]).toISOString() !== match[1]) {
        lines.push("最后完成记录：格式异常（原文不输出）");
      } else {
        lines.push("最后完成时间（UTC）：" + match[1]);
        lines.push("设备本地时间：" + new Date(match[1]).toString());
        lines.push("最后结果：" + resultLabel(match[2]));
      }
    }
    var raw = $persistentStore.read("xc_session_v3");
    if (!raw) {
      lines.push("v3会话：无");
      lines.push("旧access存在：" + (present($persistentStore.read("xc_token")) ? "是" : "否"));
      lines.push("旧数据未迁移；不使用旧refresh判断续期能力。");
    } else {
      var s = typeof raw === "string" && raw.length <= 65536 ? JSON.parse(raw) : null;
      if (!object(s) || s.v !== 3) lines.push("v3会话：格式异常（原文不输出）");
      else {
        lines.push("v3 access存在：" + (present(s.access) ? "是" : "否"));
        lines.push("v3 配套refresh存在：" + (present(s.refresh) ? "是" : "否"));
        var writtenAt = sessionWriteTime(s.rev);
        if (writtenAt === null) lines.push("当前会话写入时间：无法从版本标记确认");
        else {
          lines.push("当前会话写入时间（UTC）：" + new Date(writtenAt).toISOString());
          lines.push("当前会话写入本地时间：" + new Date(writtenAt).toString());
        }
        lines.push("写入时间仅指当前这份会话，不能证明此前从未存在其他凭证；设备时钟也可能变化。");
      }
    }
  } catch (_) {
    lines.push("读取或解析异常（异常详情不输出，避免泄露存储）。");
  } finally {
    lines.push("仅是最新完成记录；手动运行会覆盖。不能区分手动/定时，也不能据此证明凭证有效或任务未启动。");
    var report = lines.join("\n");
    try { console.log("[XC只读诊断]\n" + report); } catch (_) {}
    try { $notification.post("星驰签到只读诊断", "v1.0.1 · 无联网/无写入", report); } catch (_) {}
    $done();
  }
})();
