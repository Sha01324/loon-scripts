# WPS 每日签到 + 福利中心任务（Loon）

WPS Office 每日签到、福利中心打卡领会员、天天抽奖、会员试用申请、限量爆款领取、小程序打卡，送 WPS 积分与超级会员时长。

> 脚本原作者 [MaYIHEI/paperclip](https://github.com/MaYIHEI/paperclip/tree/main/app/wps)，这里做 Loon 插件封装与镜像托管。

## 导入（Loon）

插件地址：

```
https://raw.githubusercontent.com/Sha01324/loon-scripts/main/wps.plugin
```

或在 Loon「配置 → 插件 → 添加」粘贴下面内容（脚本已引用本仓库）：

```ini
[MITM]
hostname = personal-act.wps.cn

[Script]
http-request ^https:\/\/personal-act\.wps\.cn\/activity-rubik\/activity\/page_info script-path=https://raw.githubusercontent.com/Sha01324/loon-scripts/main/wps.cookie.js, requires-body=false, tag=WPS Cookie, img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/wps.png
cron "0 10 * * *" script-path=https://raw.githubusercontent.com/Sha01324/loon-scripts/main/wps.js, tag=WPS签到, timeout=300, img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/wps.png
```

## 脚本直链

- Cookie 抓取：https://raw.githubusercontent.com/Sha01324/loon-scripts/main/wps.cookie.js
- 签到主脚本：https://raw.githubusercontent.com/Sha01324/loon-scripts/main/wps.js

## 使用步骤

1. Loon 里启用插件，确认 MitM 已开启且信任 Loon 证书，`personal-act.wps.cn` 在 MitM 主机名里
2. 打开 WPS App → 进入任意活动页（任务中心 / 福利中心「天天领福利」）停留 1 秒
3. 收到 `✅ WPS Cookie 获取成功` 通知即抓取成功（之后可以关抓包，MitM 保持开启）
4. 多账号：在 WPS App 退出并登录另一个账号，再进一次活动页，通知显示「(新增)」；同账号重抓会覆盖
5. 每天 10:00 自动执行（活动 10 点开抢，先抢限量爆款再做签到等任务），也可在 Loon 里手动运行一次

## 可选开关（BoxJS / 持久化键）

| key | 任务 |
|---|---|
| `wps_task_hot` | 限量爆款 |
| `wps_task_trial` | 会员试用 |
| `wps_task_signin` | 每日签到 |
| `wps_task_fragment` | 打卡领会员 |
| `wps_task_lottery` | 天天抽奖 |
| `wps_task_clockin` | 小程序打卡 |

不设置即默认全开；设为 `false` 跳过该项。`wps_clear=true` 清空已存账号列表。

## 说明

- `wps.cookie.js` 保持上游原样；`wps.js` 只打了一处补丁：每日签到的 `sign_in` 请求体里 `user_id` 改为数字（服务端要求 int64，传字符串会报 `json: cannot unmarshal string into Go struct field`），版本号标为 `2026-12-11.r3-loon.1`，上游修复后会还原。脚本本身兼容 Surge / Loon / Quantumult X。
- 离线仅验证语法与 Loon 环境下的抓取/保存流程；真实账号签到、限量抢购、连续多日 cron 需自行实测。
