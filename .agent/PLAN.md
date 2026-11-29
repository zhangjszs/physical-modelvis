# PLAN

> Planner 当前快照 · 2026-11-29 · D82。GitHub Issues 为任务权威。TASKS.md 镜像开放单及验收证据。

## 本轮结论

- [#205](https://github.com/zhangjszs/physical-modelvis/issues/205) 的 [PR #207](https://github.com/zhangjszs/physical-modelvis/pull/207) 从 `0c388b9c` 合入 `main @ ce9cc0f`。九份 TypeScript 与 `5e5ef87` 逐字节一致，四份 Node 26 配置与 `e47f255` 一致，两条祖先链保留。独立运行 `npm run precheck` 通过（1,236 核心测试、2,039 前端测试、11 层物理自检），并专项执行 #177 两条恢复的正负内力用例。 [主分支 Node 26 CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/46277001951) 已通过，含四项生产预览浏览器探针。[Pages 部署](https://github.com/zhangjszs/physical-modelvis/actions/runs/46277427893) 已在同一提交成功。
- 上一轮 Wave 2 的引擎和原专项合计 48+4 个用例通过。本轮在实际 Canvas 记录和 Three.js 动画中查到四单仍未达到原验收标准。已退回原单 #179–#182。M11 当前 **5 / 13**。反例和验收链接见 TASKS.md。
- [#204](https://github.com/zhangjszs/physical-modelvis/issues/204) 已关闭，沿用 D80 的 Owner 决定。 [架构审计 #206](https://github.com/zhangjszs/physical-modelvis/pull/206) 已合入，已有 #208–#212 分别跟踪，分拣见 TASKS.md。

## 本轮执行队列

`#179 → #180 → #181 → #182 → #185 → #186 → #188 → #187`

八单均为 P1。前四单按原单修订并复验，随后按已有 Wave 3 顺序执行。由 #205 的同一主分支提交 CI 验收解锁，以最新远端 `main` 为基线。#181 先于 #182 落地，两单涉及同一 3D rig。Executor 每单结束回写原 Issue 并交 `in-review`，注明 PR head、参数、实际 2D/3D 路径和命令结果。

每个任务按 TASKS.md 列出的专项验证与 `npm run precheck` 执行。改过引擎先构建 dist。测试数变化则同步计数。渲染验收记录可测坐标、像素或材质状态，以及实际浏览器中的场景、参数、时间点和视口。CI、合入与运行态结果分别记录。

## 下一阶段

- 按 D75，M11 13/13 关闭后开启 [M12](https://github.com/zhangjszs/physical-modelvis/milestone/6)。候选先后为 #193 离心能量、#194 绝热压缩量纲、#192 熔化平台。#198 依赖 #180，#202 排在 #181/#182/#188 之后。其余 M12 在下一轮逐单定型。
- #208、#209、#211 已确认为物理/数据正确性待排，后续与 M12 优先级一起复核。#210 需确认量纲错误的实际入口。#212 保持 RFC，先解决 #208 的取帧边界，#209 后再评估总加速度通道。
- D75 的产品路线为 M12 → #191 → #171 → #189。D31、D44 及真实发布限制沿用既有决定。Scientific Graphics 只读单摆纵切的实施窗口与对外范围待 Owner 定，工程缺陷仍按本轮队列推进。

## 交接位置

本轮取证与发布使用隔离检出。原 checkout 的本地 Planner 提交和三个文件的未暂存内容不作为本轮发布来源。Executor 从远端 `main` 的本计划和原 Issue 领取。
