# 中国移动签到（Loon 适配）

版本：`1.0.0-loon.2`。基于 [TG@ZenMoFiShi 原脚本](https://github.com/ZenmoFeiShi/Qx/blob/main/cmcc_sign.js) `1.0.0`（2026-12-23）转换，保留原作者署名。

## 导入

在 Loon → 插件 → 添加中粘贴：

```text
https://raw.githubusercontent.com/Sha01324/loon-scripts/main/cmcc-sign.plugin?v=1.0.0-loon.2
```

1. 启用插件，并确认 Loon 的 MitM 功能已开启、证书已安装且在系统中完全信任；不要把 Cookie 发给别人。
2. 完全退出中国移动 App 后重新打开，进入 **我的 → 签到有礼**。新版首次抓到凭据时提示一次「CK 已获取」；之后自动刷新只静默保存，不再弹凭据获取通知。旧版已提示过的账号升级后直接静默。
3. 到 Loon 的脚本列表中找到 **中国移动签到**，手动执行一次，查看签到结果通知。抓到 CK 不代表已签到成功。
4. 后续按设备本地时间每天 **08:05** 自动执行。正常北京时间设备即北京时间 08:05；应保持 Loon 运行及任务开关开启。

若提示 CK 失效，重新打开中国移动 App 并进入签到页抓取。仅打开网页或仅开启插件不保证捕获全部 App 登录态。原脚本为单账号状态，不支持多账号并行；不要交替为不同账号捕获凭据。

## 适配范围

- 圈 X `$prefs` → Loon `$persistentStore`。
- 圈 X `$task.fetch` → Loon `$httpClient.get/post`，将 `response.status` 映射为业务层原用的 `statusCode`；单次 HTTP 请求超时 20 秒。
- 圈 X `$notify` → Loon `$notification.post`。
- 六条原重写转换为 Loon 的三条请求、三条响应规则；四条登录体规则带 `requires-body=true`。
- 原 JS 注释中的每日 08:05 任务显式加入插件（用户给的 snippet 本身没有定时任务行）。
- 防止把请求阶段的 `$response={}` 占位对象误当成响应；重写始终以 `$done({})` 放行，不修改 App 请求或响应内容。
- 修正两个离线复现的问题：仅有新鲜活动 Cookie 时不再被任务入口误拒绝（仍沿用原 20 分钟有效期）；本地存储写入失败不再继续弹出「CK 已获取」。活动 Cookie 过期后仍需 App 登录凭据，不能承诺只抓一次 Cookie 永久可用。
- 凭据获取通知：每个账号存储状态首次成功捕获提示一次，之后后台或 App 自动刷新凭据静默保存。签到结果与失败通知仍保留。仅升级 1.0.0-loon.1 已捕获过凭据的账号不会补发通知。
- 原签到、领奖及登录流程和算法实现保留；没有研究、更改加密算法或绕过服务端校验。原脚本的风控静默及刷新间隔保持不变。

## 数据与边界

登录态使用 Loon 本地存储，沿用原键名 `cmcc_sign_qx_v1`；不会自动读取圈 X App 的存储，需要在 Loon 重新抓取。脚本按原流程与中国移动服务通信；不把登录态上传脚本仓库。不要分享 Loon 的持久化数据、含登录请求的完整日志或备份。

凭据保存成功通知不是签到成功通知。活动、App 版本、服务端接口和风控变化都可能导致原业务失效。本次适配不承诺长期免维护。

## 验证

- 已执行 JavaScript 语法检查。
- 离线使用 Node vm 模拟 Loon 的 HTTP、持久化、通知和脚本结束 API；详细用例及运行证据保存在本地工程。
- **真实 Loon 导入、MitM 捕获、真实账号签到、自动续期和次日定时触发均待设备实测。** 离线 mock 通过不等于服务端实测通过。

参考：[Loon 脚本规则](https://nsloon.app/docs/Script/) · [Loon Script API](https://nsloon.app/docs/Script/script_api)。
