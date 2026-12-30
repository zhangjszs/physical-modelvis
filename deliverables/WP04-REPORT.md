# WP04 · 2D 科学可视化重构（P1）交付报告

## 1. 基线与环境

| 项目 | 内容 |
| --- | --- |
| 仓库 | `physical-modelvis` |
| 基线提交 | `fa8d487` |
| 基线补丁 | `wp02wp03-cumulative-fa8d487.patch`（已应用，未重做 WP02/WP03） |
| 验证环境 | Node `v26`、npm、Chrome/Chromium（Playwright 截图） |
| 基线检查 | `npm ci`、`npm run build:core`、`npm run precheck` 退出码 **0** |

> 所有物理数值仍来自 `physics-core` / `SimulationResult`。本次没有修改 `physics-core/src`、求解器、3D rig、`EquipmentStage`、`components/simulation3d/**`，也没有改动实验注册表（123 个实验保持不变）。

## 2. 目标与结果概览

把 2D 板书从“工程演示画布”提升为可课堂投屏的物理教材版面：

- 建立统一 Canvas 版面：标题区、独立读数区、核心绘制区、图例区、公式与结论区。
- 安全边距、实测文本宽度换行、标签包围盒避让、自适应字号、内容驱动自动缩放。
- 统一矢量语言：高质量箭头、速度/受力分量、虚实轨迹、等时点、参考线、坐标刻度、关键时刻标记、规范上下标。
- 首批 15 个场景全部接入，并抽出可复用组件。
- 修复“内容只占上半画布、下半空白”的构图问题：核心绘制区稳定占据版面中部，公式与结论固定落在底部区域。

修改前后对比页：[index.html](computer:///workspace/physical-modelvis-cywvf31o/deliverables/wp04/index.html)。

## 3. 统一布局系统

新增 [`boardLayout.ts`](file:///workspace/physical-modelvis-cywvf31o/visualization/src/rendering/boardLayout.ts)：

- `createBoardLayout(ctx, width, height, isDark, spec)` 返回 `header / readout / plot / legend / formula` 五个分区，以及 `stroke`/`fill` 所需的主题色。
- 版心由 `margin` + 实测文本高度推导；读数条按“标签 + 数值”实测宽度自动分列、换行，图例按行打包。
- 公式与结论区固定在底部，带分隔线与“公式”标签；结论长文本逐字换行。
- 字号自适应：标题按可用宽度收缩；矮画布（320×640 / 390×844）会自动降低字号与行距，保证 `plot` 仍占主要区域。
- 所有区块顺序与不重叠由测试锁定，见第 7 节。

## 4. 统一视觉语言

新增 [`boardKit.ts`](file:///workspace/physical-modelvis-cywvf31o/visualization/src/rendering/boardKit.ts)：

| 能力 | API | 应用 |
| --- | --- | --- |
| 高质量箭头 | `drawVector` / `drawQuantityVector` | 速度、加速度、力、张力、洛伦兹力 |
| 速度/矢量分解 | `drawVectorComponents` | 平抛/斜抛的 `vₓ`、`vᵧ` 与合速度 |
| 虚实轨迹 | `drawTracePath` | 已发生实线、预测虚线、参考虚影 |
| 等时点 | `drawEqualTimeDots` | 平抛、自由落体、单摆等 `0.25 s` 频闪点 |
| 参考线 | `drawReferenceLine` | 平衡位置、振幅、零级明纹、碰撞时刻 |
| 坐标轴刻度 | `drawAxis` / `niceTicks` | 位移、速度、光谱、时间轴 |
| 关键时刻 | `drawKeyMoment` | 释放点、最高点、落点、圆心、入射点 |
| 标签避让 | `createLabelPlacer` | 所有动态标签，含引线与包围盒回退 |
| 自动缩放 | `createWorldFrame` | 轨迹包围盒等比映射到 `plot` |
| 数学符号 | `MATH.sub/sup` | 规范上下标、`×`、`≈`、`°` |

## 5. 首批 15 个场景

| # | 场景 | 数据来源 | 主要重构 |
| --- | --- | --- | --- |
| 1 | 平抛与斜抛 | 轨迹 + 当前帧速度/加速度 | 坐标轴刻度、预测/已发生轨迹、等时点、最高点/落点、速度分解 |
| 2 | 自由落体 | 轨迹 + `uniform-accelerated` maxValues | 高度标尺、落点/释放点、速度与重力、右侧 `v–t` 图像 |
| 3 | 单摆 | 轨迹 / 录波通道 + 周期 | 摆动区、角度弧、速度/张力/重力、能量条、周期结论 |
| 4 | 弹簧振子 | 轨迹 + 能量 | 平衡位置/振幅参考线、弹簧、速度/回复力、动能/势能条 |
| 5 | 弹性与非弹性碰撞 | 双轨迹 + 碰撞时刻 | 动量重分布条（碰前/碰后）、速度矢量、碰撞参考线 |
| 6 | 圆周运动 | `uniform-circular-motion` | 新增 2D 板书：轨道、切向速度、向心力、半径与等时点 |
| 7 | 带电粒子在磁场中 | 轨迹 + 回旋半径/周期 | 磁腔 ⊙ 符号、轨道、速度/洛伦兹力、入射点、圆心 |
| 8 | 双缝干涉 | `interference` 的 `x_t` 强度曲线与 `deltaYmm/fringeShiftMm` | 光路、屏、条纹亮度、光强曲线、薄片平移、级次标记 |
| 9 | 单缝衍射 | `single-slit` 的 `intensity_angle` 与 `theta1Deg` | 缝、屏、中央明纹、第一极小参考线、光强曲线 |
| 10 | 水波衍射 | `maxValues.ratio/halfWidthAngle` | 水槽、缝、圆形/直线波前、衍射边界角 |
| 11 | 全息照相 | `record_curve`、`fringeSpacing_um`、`fringeDensity` | 干板条纹、参考/物光、0/±1 级再现光 |
| 12 | 电磁感应 | `x_t`（Φ）、`y_t`（ε）、`emfPeak` | 磁场、线圈、电流表、Φ/ε 双曲线与当前时刻线 |
| 13 | 玻尔氢原子模型 | 能级表、`y_t` 谱线 | 能级梯、跃迁箭头、发射光谱带（窄屏自动改为下方整幅光谱） |
| 14 | 电子衍射 | `lambdaNm`、`d_nm`、`y_t` 环半径 | 电子枪、晶体、荧光屏同心环、布拉格公式 |
| 15 | α 粒子散射 | 引擎径迹 | 多径迹、入射/出射、原子核、时间与偏转角结论 |

## 6. 关键文件与最小改动

新增：

- `visualization/src/rendering/boardLayout.ts`
- `visualization/src/rendering/boardKit.ts`
- `visualization/src/rendering/circularMotionScenes.ts`
- `visualization/tests/rendering/board-layout.test.ts`
- `visualization/tests/rendering/board-kit.test.ts`
- `visualization/tests/rendering/board-scenes-layout.test.ts`

修改（场景绘制）：`chapter1Scenes.ts`、`chapter7Scenes.ts`、`chargedParticleScenes.ts`、`waveOptScenes.ts`、`emInductionScenes.ts`、`atomicModelScenes.ts`、`waveParticleDualityScenes.ts`、`nuclearScenes.ts`。

`SimulationCanvas.tsx` 只做最小接入：

- 增加 `drawCircularMotionScene` 导入；
- 在通用渲染前增加 14 行分支（一次板书函数调用），把 `circular-motion` 交给新的 2D 板书。

`frameUtils.ts`、`simulationStore.ts` **未修改**。`utils/frameUtils.ts` 仍是轨迹采样唯一来源。

`visualization/vite.config.ts` 增加两个 manualChunk：`vendor-board`（布局/视觉语言）与 `scene-mechanics`（力学场景），把 SimulationCanvas 懒 chunk 从 123.0 kB 降回预算内（107.3 kB），不放宽体积门禁。

测试适配（仅渲染格式变化，不降低物理断言）：`alpha-scattering-board.test.ts`、`m11-wave2-physics.test.ts`、`physics-data-truth.test.ts`。

## 7. 回归测试

| 检查 | 结果 |
| --- | --- |
| `npm run test:viz` | **2477 passed / 132 files** |
| `physics-core` | **1315 passed / 135 files** |
| 合计 | **3792 passed** |
| 新增板书测试 | **168**（27 布局 + 6 组件 + 135 场景矩阵） |
| 视口 | 320×640、390×844、768×1024、1366×768、1440×900、1920×1080 |
| 主题 | 深色 / 浅色 |
| `npm run precheck` | 退出码见第 9 节 |

测试断言包括：

- 五个分区顺序固定、互不重叠、全部落在安全边距内；
- `plot` 宽度等于安全宽度，且在六档画布上均占据主要高度（不出现“只有上半画布”）；
- 标题、读数、图例、公式均按实测宽度换行，文字不越出画布；
- 15 个场景 × 6 档画布：标题与公式存在、文字包围盒不越界、公式/结论位于版面下部；
- 15 个场景 × 深浅主题可绘制；
- 无引擎结果时不伪造数值，板书骨架与公式仍保留；
- 标签避让、刻度、世界坐标映射、数学符号单测。

## 8. 修改前后截图

- 对比页：[index.html](computer:///workspace/physical-modelvis-cywvf31o/deliverables/wp04/index.html)
- 原始截图：
  - [修改前](computer:///workspace/physical-modelvis-cywvf31o/deliverables/wp04/screens-before)
  - [修改后](computer:///workspace/physical-modelvis-cywvf31o/deliverables/wp04/screens-after)

采集方式：生产构建 + Playwright，截取 Canvas 元素本身；修改前后使用同一脚本、同一组场景与视口。

## 9. 验证状态

| 项目 | 状态 |
| --- | --- |
| `npm ci` | 通过（基线） |
| `npm run build:core` | 通过 |
| 基线 `npm run precheck` | 退出码 0 |
| 改动后 `npm run precheck` | 退出码 0（`format:check`、`lint`、`typecheck`、`sweep:test`、`npm test`、`test:bridge`、`count:check`、`build:viz`、`check:bundle`、`check:publish`、`selfcheck` 全绿） |
| 懒 chunk 门禁 | `SimulationCanvas` 107.3 kB / 115 kB；`scene-mechanics` 24.0 kB / 60 kB；`vendor-board` 1.7 kB / 60 kB |
| 浏览器截图 | 生产构建，15 场景 + 6 视口 × 双主题 |
| 推送 / Pages | 本环境无推送凭证，仅本地提交与补丁导出 |

## 10. 提交与补丁

- 基线提交（WP02/WP03 应用后）：`1bb0efe` — `chore: apply WP02/WP03 baseline (fa8d487)`
- WP04 提交：`f3d6d81` — `feat(wp04): unify 2D physics board layout and visual language`
- 累积补丁（相对应用后基线、排除证据目录）：[`wp04-cumulative.patch`](computer:///workspace/physical-modelvis-cywvf31o/deliverables/wp04/wp04-cumulative.patch)
- 补丁已在干净基线 worktree 上通过 `git apply --check`。

## 11. 剩余问题与后续建议

### 已知限制

1. 部分场景仍是“示意比例”，例如 α 散射为保持偏转角真实而牺牲横向填充；双缝/单缝的光强曲线目前直接绘制在屏右侧，尚未放入独立带刻度的图表卡片。
2. 1366×768 且目录展开时画布仅约 246 px 宽，已通过最严格排版测试，但标题与图例只能单列显示，阅读密度偏高。
3. 15 个场景之外的约 98 个实验仍使用旧画布；本次只抽取组件，没有批量迁移。
4. 轨迹/等时点采样步长按场景固定（如 0.25 s），尚未提供课堂“更密/更疏”的交互开关。

### WP05 建议

- 抽出 `boardChart`（带刻度、单位、当前时刻游标、双曲线图例）并统一替换双缝/单缝/电磁感应/自由落体的临时图表。
- 将其余 2D 场景按章节分批迁移到 `createBoardLayout`，优先处理同样“内容集中上半区”的力学与电学场景。
- 增加板书版面的快照回归（Playwright 像素对比或布局矩形 golden），把六档视口固化为 CI 浏览器任务。
- 为标签避让增加“可读性优先级”，允许次要标签隐藏，而不是无限回退。

### WP06 建议

- 与 3D 任务对齐统一的物理量颜色语义与图例样式，保证 2D/3D 切换视觉连续。
- 教学导出：按板书分区导出 PDF/讲义版式，复用 `boardLayout` 的测量结果。
- 无障碍与打印：为板书提供文本替代描述（标题、读数、公式、结论），并验证浅色主题打印对比度。

## 12. 证据与可复现命令

```bash
npm ci
npm run build:core
npm run precheck

# 仅运行新增板书测试
npm exec -w visualization -- vitest run \
  tests/rendering/board-layout.test.ts \
  tests/rendering/board-kit.test.ts \
  tests/rendering/board-scenes-layout.test.ts

# 应用累积补丁（在应用 WP02/WP03 后的基线上）
git apply deliverables/wp04/wp04-cumulative.patch
```

## 13. 第二阶段验收 P2 修复：α 散射板书公式与读数

| 项目 | 内容 |
| --- | --- |
| 验收问题 | 板书写 `k = 2Ze²/(4πε₀Eₖ)`，按 e²/4πε₀ = 1.44 MeV·fm、Z=79、Eₖ=5 MeV 自算为 **45.50 fm**；同屏引擎读数为 **9.10 fm**，相差 5 倍 |
| 真源裁定 | 以 `physics-core` 的 [`alpha-scattering`](file:///workspace/physical-modelvis-cywvf31o/physics-core/src/models/alpha-scattering.ts) 与渲染实际取数为准：模型为 `k = 2Ze²/(4πε₀·5Eₖ)`（`5.0` 为模型固定系数，契约见 [`rendering-physics-audit`](file:///workspace/physical-modelvis-cywvf31o/docs/rendering-physics-audit.md#L310) 与 `single-source-contract.test.ts`） |
| 根因 | 读数 `k` 一直读引擎 `maxValues.k`，但板书公式漏写了分母中的固定系数 5，导致“公式自算”与“同屏读数”互相矛盾 |
| 修复 | [`nuclearScenes.ts`](file:///workspace/physical-modelvis-cywvf31o/visualization/src/rendering/nuclearScenes.ts#L114-L116) 板书公式改为 `k = 2Ze²/(4πε₀·5Eₖ) = <引擎值> fm`；**未改动**引擎、求解器、轨迹与任何读数来源 |
| 回归断言 | [`board-scenes-layout.test.ts`](file:///workspace/physical-modelvis-cywvf31o/visualization/tests/rendering/board-scenes-layout.test.ts#L260-L297) 新增 1 例：从板书原文解析公式系数 → 用 e²/4πε₀ = 1.44 MeV·fm 独立复算 → 必须等于引擎 `maxValues.k`、公式行代入值与读数条数值；覆盖 (5 MeV, Z=79) 与 (10 MeV, Z=13) |
| 验证 | `npm run build:core` 退出码 **0**；`npm run precheck` 退出码 **0**；测试总数 **3826**（core 1315 + viz 2511，较合并态 3825 +1） |
| 交付 | 修复已并入相对 `fa8d487` 的合并累积补丁，导出到 `/home/trae/shared/stage2/merged-fix/` |
