# PingMe 签到与视频奖励（Loon 版 1.0.1-loon.2）

把圈 X 脚本 [ZenmoFeiShi/Qx pingme.js 1.0.1](https://github.com/ZenmoFeiShi/Qx/blob/main/pingme.js)（snippet 日期 2026-12-22）适配到 Loon。MD5 签名算法、接口地址（`https://api.pingmeapp.net/app/`）、请求参数规则和签到/视频/邀请码流程保持原样，只替换平台 I/O。

**1.0.1-loon.2 变更**：真机首次手动运行出现「视频：当前不可领取，跳过无效请求」且视频合计 0/5，而上游条件 `isallowvideobonus === false` 在未返回 `notallowvideobonusreason` 时会直接跳过全部视频请求。本版改为：仅当接口明确给出不可领取原因时才跳过；接口标记 `false` 但没有原因时实际请求 `videoBonus` 试探（成功则继续领满 5 次，失败则在通知中显示服务端原始原因，不再静默跳过）。社区旧版脚本也都是直接请求 `videoBonus`。

> 旧版 Loon 脚本（v20261221a，真机抓不到 CK）已从 `Sha01324/loon-scripts` 删除，本版为新写适配，不复用旧版脚本实现。

## 安装

1. 在 Loon 中导入插件（导入后启用插件、开启 MITM，并确认已安装并信任 Loon 证书）：
   `https://raw.githubusercontent.com/Sha01324/loon-scripts/main/pingme.plugin`
2. 完全退出重开 PingMe → 进入「我的」页等待余额加载完成。
   命中后应收到「CK 已获取」通知；之后进入「我的」只静默更新，不重复通知。
3. 每天 08:25 自动执行签到 + 最多 5 次视频奖励（每次间隔 30 秒）。
   也可在 Loon 的脚本/插件任务中手动执行定时脚本立即验证。

## 插件内容

- `http-request ^https:\/\/api\.pingmeapp\.net\/app\/`：抓取账号请求参数（URL query 或 POST body）。
- `http-response ^https:\/\/api\.pingmeapp\.net\/app\/getInviteCode(\?|$)`，`requires-body=true`：保存邀请码，供任务自动回填。
- `cron "25 8 * * *"`，`timeout=300`：签到 + 5 次视频 + 邀请码回填 + 余额汇总。
- `[Mitm] hostname=api.pingmeapp.net`。

## 相对原圈 X 版的适配点

| 圈 X | Loon（本脚本） |
| --- | --- |
| `$prefs.valueForKey / setValueForKey` | `$persistentStore.read / write`（检查写入返回值） |
| `$task.fetch` | `$httpClient.get` + Promise 包装（`timeout=15000`、`auto-redirect=true`、`auto-cookie=false`） |
| `$notify(script, title, body)` | `$notification.post(title, subtitle, content)` 顺序 |
| `opts.policy` | `$httpClient` 的 `node`（`direct` → `DIRECT`；其它值原样作为节点/策略组名） |
| `$environment.variables.policy` | 兼容读取；Loon 默认走当前路由，也可用 `$persistentStore` 键 `pingme_qx_policy` 指定出口 |
| `retcode 100008` 降级直连 | 保留：改用 `node: "DIRECT"` 重试并持久化到账号 `policy` |

抓取判定加固（用于解决「抓不到 CK」）：

- 入口判定 `pmIsResponseReady()` 只在 `$response` 有有效状态码（>0）或非空 `body` 字符串时才按响应脚本处理，避免部分运行时的 `$response` 占位对象（`{}`、`{status:0}`）把抓 CK 分支顶掉。
- 账号参数不再强求 `email`：有 `callpin` + `uniquedeviceid` 即保存（`email` 只用于显示名）。
- 对原圈 X 的四个接口（`queryBalanceAndBonus|getProfile|getInviteCode|queryInviteInfo`），即使字段名变化，只要带 `sign` 和其他参数也按回退 ID 保存。
- 写入失败时通知「CK 保存失败」，不会误报「CK 已获取」。
- 请求头去掉 `Cookie`、`Content-Length`、`Host`、`Connection`、`Accept-Encoding`、HTTP/2 伪头后再发起任务请求；保留原 UA 和自定义头。
- 视频分支加固：接口 `isallowvideobonus === false` 但 `notallowvideobonusreason` 为空时，不再直接跳过，而是实际请求 `videoBonus` 一次确认；成功就继续领满 5 次，失败则通知显示服务端原因。日志 `[PingMe] 视频状态` 打印 `isallowvideobonus` 与原因（非凭据）。
- 请求日志（Loon 日志搜 `[PingMe]`）只打印路径、字段名、UA，不打印参数值。

## 存储键（与旧版兼容）

- `pingme_qx_accounts_v3`：账号 JSON（`raw`、`headers`、`ua`、`label`、`updatedAt`、可选 `policy: "direct"`）。
- `pingme_qx_inviter`：邀请码。
- `pingme_qx_policy`（可选）：手动指定任务请求出口节点/策略组名。

旧版已保存的账号结构相同，可直接被本版任务读取。

## 排查

- 打开「我的」后 Loon 日志没有 `[PingMe] http-request 命中`：检查插件是否启用、MitM 开关与证书信任、PingMe 是否完全退出重开。
- 有 `命中` 但无通知/无 `CK 已获取`：看日志里字段列表，以及是否出现「不含账号参数，原样放行」或「CK 保存失败」。
- 任务报 `网络请求失败：…（检查 Loon 运行状态与节点/策略，非 CK 失效）`：多为网络/节点问题；可从 `pingme_qx_policy` 指定出口或直连策略。
- 任务报 `请求失败（retcode …）`：业务侧返回，按通知里的原文判断。

## 验证状态

- 离线：38 项 Node vm 模拟 Loon 回归全部通过（抓取、占位响应、POST/Uint8Array body、写入失败、邀请码响应、完整签到+5 视频+邀请码、已签到、有原因时跳过视频、无原因时试探失败/试探成功领满、中途失败、100008 直连持久化、多账号、策略出口、错误提示）。
- 真机（2026-12-23 01:52，PARTIAL VERIFIED）：Loon 实际抓到 CK 并执行任务成功，通知显示余额 11.006 Coins、签到「今日已完成」、视频「当前不可领取，跳过无效请求」、最新余额一致；真实签名请求、余额读取和跳过分支已跑通。
- 1.0.1-loon.2 的视频试探分支已在离线回归验证，真机待用户重新导入后手动执行确认；实际签到领取、5 次视频奖励领取、邀请码回填、次日 08:25 cron 自动触发仍待验证。
