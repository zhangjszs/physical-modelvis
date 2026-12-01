# PLAN

> Planner · 2026-12-01 · D83。以 GitHub Issues 为权威，TASKS.md 镜像本轮队列和验收记录。

## 上轮验收

- D82 的七个已合入任务在 `2da5438` 上独立复跑 50 个核心测试、261 个前端测试。[基线 CI 与 Pages](https://github.com/zhangjszs/physical-modelvis/actions/runs/46375034429) 通过。
- 六个交付 PR 经核对 head、diff、原 Issue 和测试合入 [c4e33c3](https://github.com/zhangjszs/physical-modelvis/commit/c4e33c3fb5d62c79223a776eaaa80271aea02d33)。集成门禁通过（核心 1,240、前端 2,056，共 3,296 项测试及 11 层自检）。[集成 CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/46458901066)（通过）。同一运行的 Pages 部署成功。生产预览四项浏览器探针通过。独立复测线上抽屉与 320/390 px 3D 工具通过。
- M11 已关闭 13/13。薄膜 [#182](https://github.com/zhangjszs/physical-modelvis/issues/182) 在 Chromium 复验 89° 的 90.41% 和 85° 下两种膜厚的 65.41% / 56.96%，2D/3D 相位、正入射、近零反射与播放专项通过。
- [#211](https://github.com/zhangjszs/physical-modelvis/issues/211) 与 [#224](https://github.com/zhangjszs/physical-modelvis/issues/224) 按原 Issue 返工。前者需解决标准桌面视口的样本提示可达性和非时间轴提示的浮点长尾，后者需让同场景预设走实时防抖。

## 执行顺序

`#211 → #224 → #193 → #194 → #192 → #195 → #196 → #197`

- 两项返工继续更新原 PR。合入基线已包含 [#208](https://github.com/zhangjszs/physical-modelvis/issues/208)、[#209](https://github.com/zhangjszs/physical-modelvis/issues/209) 和 [#210](https://github.com/zhangjszs/physical-modelvis/issues/210)。M12 启动六项，优先修复离心约束和能量、气体压缩及熔化教学数据，再处理谱线、高空通量和三场景 3D 误绑。
- 每项先复现并补专项覆盖。有引擎修改时先构建 dist。测试数变化时执行 `npm run count:sync`。交付均执行 `npm run precheck`，提交原 Issue、PR head、门禁及真实浏览器证据。具体参数、验收与命令见 [TASKS.md](TASKS.md)。
- [#198](https://github.com/zhangjszs/physical-modelvis/issues/198)、[#199](https://github.com/zhangjszs/physical-modelvis/issues/199)、[#200](https://github.com/zhangjszs/physical-modelvis/issues/200)、[#201](https://github.com/zhangjszs/physical-modelvis/issues/201)、[#202](https://github.com/zhangjszs/physical-modelvis/issues/202)、[#203](https://github.com/zhangjszs/physical-modelvis/issues/203) 留在 M12。#198 复验已收口的静电感应，#202 保护 #181 双缝光路与 #182 独立薄膜 rig，并按 #188 的光栅单位验收残余参数映射。

## 路线与待决

- D75 保持 M12 → #191 → #171 → #189。#189 合入前由 Owner 预览。#44 按 D44 冻结。
- [#212](https://github.com/zhangjszs/physical-modelvis/issues/212) 保持 RFC。取帧和单摆二维加速度已进入主干，Scientific Graphics 纵切是否安排、实施窗口及对外范围待 Owner 决定。
- 本轮用独立检出取证、集成和发布。原检出的本地提交及未提交交接保留。Executor 从远端 main 和原 Issues 领取。
