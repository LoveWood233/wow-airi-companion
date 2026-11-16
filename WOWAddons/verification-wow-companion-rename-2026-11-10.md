# wow-companion 改名与迁移验证

验证日期：2026-11-10。仓库已迁至 `E:\PythonWorkspace\wow-companion`，桌面源码位于其中的 `wow-companion/`。

## 当前命名

| 项目 | 当前值 |
| --- | --- |
| 仓库目录 | `E:\PythonWorkspace\wow-companion` |
| 桌面源码 | `E:\PythonWorkspace\wow-companion\wow-companion` |
| 本地包命名空间 | `@wow-companion/*` |
| Electron 程序名称 | `wow-companion` |
| 平台应用标识 | `ai.wow.companion` |
| 默认个人资料 | `%USERPROFILE%\.wow-companion` |
| 原资料备份 | `%USERPROFILE%\.wow-companion-profile-backup-20261110` |
| Windows 程序与发行文件前缀 | `wow-companion` |
| 启动脚本源码参数 | `-CompanionPath` |

本机原资料通过离线迁移工具复制，82 个文件完成完整性验证。原目录随后改名为上表中的备份目录。
应用运行时已确认使用新资料目录。重复启动复用原进程并恢复窗口。
迁移实现及数据库字段映射见[迁移设计](../wow-companion/docs/ai/adr/wow-companion-identity-migration.md)。

## 修改范围

源码目录、内部包名、导入、通信事件、自有 URL 协议、角色卡扩展、存储键、扩展清单、原生桥接和平台标识均已同步。
项目元数据、界面文案、语言资源、启动与交付脚本、资源文件名和说明文档使用新命名。
两个 Live2D 导入包按改名后的运行目录重建，模型、贴图与动作内容保持原字节。

账号与云服务默认使用项目已有的本地开发入口 `http://localhost:6112`。
部署者通过环境变量配置服务地址、OIDC 客户端和允许的 API/管理端来源。
遥测默认关闭。缺少部署者的遥测配置时，空适配器不发出请求。

旧标识只保留在迁移输入、测试迁移样本、实际第三方 npm 来源、许可证、真实来源链接及固定来源快照中。
7 个发布于原命名空间的第三方依赖通过新命名的 npm 别名加载，锁文件保留原始下载来源和完整性摘要。
Git 远端仍指向实际存在的项目仓库，未创建或重命名远端仓库。

## 验证结果

命令在新源码目录运行，日志保存在 `WOWAddons/logs/`，不提交日志或个人配置。

| 检查 | 结果 |
| --- | --- |
| 冻结锁文件安装桌面及认证界面依赖 | 通过 |
| `pnpm -r --filter '@wow-companion/stage-tamagotchi^...' run build` | 通过 |
| `pnpm -F @wow-companion/stage-tamagotchi typecheck` | 通过 |
| `pnpm -F @wow-companion/stage-tamagotchi build` | 通过 |
| `pnpm lint` | 通过，0 错误，669 条已有警告 |
| 桌面完整 Node 测试 | 2061 项通过，46 项跳过 |
| 角色卡、字段同步与运行提示词测试 | 81 项通过 |
| 离线资料迁移 Node 测试 | 7 项通过 |
| 真实 Chromium 存储迁移测试 | 4 项通过 |
| PowerShell 启动脚本回归 | 27 项通过 |
| CMD 转发回归 | 3 项通过 |
| 桥接完整 Python 测试 | 317 项通过 |
| Live2D 组装测试 | 13 项通过 |
| 大肥鱼资产测试 | 9 项通过 |
| 认证、云服务、遥测与提供方相关测试 | 45 项通过 |
| 两个 Live2D ZIP | CRC、成员命名、运行目录字节一致性均通过 |
| 新目录真实启动与再次启动 | 退出码 0，窗口可见，使用新资料目录 |

全仓 `pnpm typecheck` 已执行，但 `model-driver-mediapipe` 不属于桌面过滤安装范围，因缺少依赖未通过。
桌面及认证界面的类型检查已分别通过。Android/iOS 标识做了静态一致性检查，未在本机编译移动端。

## 本机目录占用

旧仓库位置只剩空目录，项目内容已全部迁走。
当前 Codex 会话启动的工具服务仍把该空目录作为进程工作目录，因此 Windows 暂时拒绝删除。
关闭本次 Codex 工作区的工具服务后，可删除该空目录。
后续开发及启动使用 `E:\PythonWorkspace\wow-companion`。
