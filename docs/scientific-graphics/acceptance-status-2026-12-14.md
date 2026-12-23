# Scientific Graphics｜W25–26 验收状态

本页登记 2026-12-14 的收口状态，不改写 [W25 历史证据](evidence-w25-2026-12.md) 或 [较早的软件验收基线](evidence-software-w25-w26-2026-12.md)。表中提交是实际被测构建，不是本页所在提交。

| 条目 | 被测构建 | 结论与边界 |
| --- | --- | --- |
| W25 生产连续巡检 | [`f35098c`](https://github.com/zhangjszs/physical-modelvis/commit/f35098c308e06c66df47ec1abca00068ccb75c93) | Pages 子路径生产预览退出 0；123/123 场景、播放与抽屉均通过；12 个交互抽样无不一致，0 ERROR/WARN，无意外 WebGL 上下文丢失；52 个产物前后 SHA-256 一致。无头 Chromium / SwiftShader，不是实体设备证据。 |
| W15 缩放下相机重置 | `f35098c` | 720×406 CSS / DPR 2 等效视口，深浅主题滚动后遮挡交集均为 0，鼠标和键盘可操作。修后原生 200% 浏览器缩放未复演。 |
| W26 桌面 GPU 对照 | `82500052fd7038d2729bf90aca07e1c7db2ea782` 与 `5af8f52423ab737aac1eb9e7355dde72c76cd2fe` | 已完成这两个固定版本的硬件渲染对照、暂停绘制与 20 轮切场。原始证据由 Owner 私下留存。不可把这组结果记到后来修正缩放遮挡的 `f35098c`；独立进程显存未测。 |
| W26 实体手机 | 待实机记录 | 未测。按[验收单](device-acceptance.md)复演四条路径；优先检查组合场单指环视后立即续播。[软件触控对照](composition-touch-activation-2026-12.md)不能判定实体手机有无回归。 |

`f35098c` 的[远端 CI 与 Pages 工作流](https://github.com/zhangjszs/physical-modelvis/actions/runs/49124901616)与表中的本地连续巡检分别记录。本地复跑沿用[软件验收基线的命令](evidence-software-w25-w26-2026-12.md#固定构建与复现)，只将检出提交替换为上表完整 W25 SHA；以同一份 `VITE_BASE_PATH=/physical-modelvis/` 产物跑巡检，不混用部署产物。

[原交接 Issue #284](https://github.com/zhangjszs/physical-modelvis/issues/284) 中的 `640095b` 是先前派发的候选，不是本页桌面实测候选。实机复验暂缓，W26 保持开放；不使用软件渲染、浏览器堆或系统总显存填补未测字段。生产组合台仍是批量回放，实时步进及全量教材场景迁移不列为本次未完成项。
