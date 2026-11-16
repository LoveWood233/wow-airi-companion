# 日历提醒验证

## 私人日程扩展

后续扩展已纳入私人、公会和社区日程，以及角色副本锁定重置。已拒绝和已退出的邀请不提醒。日程使用游戏给出的实际起止时间；副本锁定使用 GetRaidInfo 的实际时间和难度，在重置前一天和当天提示。私人条目按角色去重，官方活动继续跨角色去重。插件缓存按角色保存，防止复用另一角色的副本进度。

本轮桥接全套 194 项、桌面日历与客户端 12 项通过，最后 Lua 修改后的 6 项日历测试再次通过。桌面类型检查、生产构建、全仓 lint 通过（670 条既有警告）。设置页浏览器回归也已通过，先前的地点模块缺失已消除。根目录类型检查仍被场景包缺少 vue-tsc 等依赖问题阻塞。真实游戏日历和语音播放仍待重启后验收。

本机已备份并更新正式服 Calendar.lua，未覆盖其他并行开发中的插件文件。之前生成的 2.14.0 和 1.11.0 ZIP 属于扩展前版本，私人日程扩展以当前源码及本机已安装文件为准。

已实现官方 HOLIDAY 日历活动的每日首次登录摘要：开始当天、结束前一天。时间依据游戏服务器日历，跨月和闰年按日历日期计算。不是提前 24 小时，也不会在持续在线时按整点再次打断用户。

首次成功读取的当日列表保存在插件 SavedVariables 中。陪伴精灵按游戏版本、账号、服务器和日期记录已提交摘要，切换角色、重新登录或重启应用不重复提交。静音、战斗、死亡、缺少聊天模型或其他对话忙碌时延后。提交失败不自动重试，去重记录不代表已实际听到语音。

## 检查

- 桥接：`python -m unittest discover -q`，181 项通过，含日历协议、真实 Lua 5.1 的跨年/闰年/重登/跨日测试。
- 正式服：`python -m unittest discover -s tests -q`，165 项通过。
- 无限服：同一命令，使用正式服测试依赖，164 项通过。新增 Calendar.lua 后同步更新 TOC 加载列表断言。
- 桌面：`node node_modules/vitest/vitest.mjs run --config apps/stage-tamagotchi/vitest.config.ts --project node wow-companion-calendar.test.ts wow-companion-idle.test.ts wow-companion-client.test.ts`，54 项通过。
- 桌面类型检查和生产构建通过。
- 全仓 lint：0 错误，670 条警告。
- 根目录类型检查被既有场景包 vue-tsc 与 MediaPipe 依赖问题阻塞。
- 随后的设置页 Chromium 回归未能加载：并行开发新增的地点模块引用 `wow-companion-location-lore.ts`，当时该文件不存在。保留这部分独立改动，未绕过错误。

本机正式服已安装 2.14.0，旧插件已备份。正式服 2.14.0、无限服 1.11.0 ZIP 完整性、Calendar.lua 和 TOC 加载条目已核对。打包后共享目录的 Protocol.lua 又被其他工作修改，压缩包保留打包时版本。游戏正在运行，未执行重载或退出；需正常重启游戏与陪伴精灵加载更新。尚未进行真实游戏日历加载和语音播报验收。

源码设计说明：`I:/GameTools/wow-companion/docs/ai/adr/wow-companion-calendar.md`。
