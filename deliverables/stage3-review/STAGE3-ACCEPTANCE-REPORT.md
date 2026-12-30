# 第三阶段独立验收报告 · WP06 + P2 合并结果（只读复审）

> **更正（Delta 复核后，2026-12-30）**：本报告 §4.1 对 C12 的 FAIL 判定**已撤回**。
> 复测证明修复前的代码在 **2D 模式**下导出即为 `_board.png`（826×413），当轮验收是在默认 **3D 器材模式**下点击导出（3D 回退图表属正确行为），因此"C12 死代码/恒不可达"的结论不成立。
> 由此 **WP06 最终判定由 PARTIAL 更正为 PASS**，第三阶段可进入 WP07。详见 [STAGE3-DELTA-REVIEW.md](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/STAGE3-DELTA-REVIEW.md)。

- 仓库：`physical-modelvis`（PhysVis）
- 基线：`fa8d487`（本工作区 `/workspace/physical-modelvis-r9lozunh` 保持干净，未改动业务代码）
- 被测补丁：`/home/trae/shared/stage3/merged/merged-cumulative.patch`（106 文件 / +16355 / −2187）
- 复现工作树：验收期间在 `/tmp/verify-stage3` 用 `git worktree add --detach fa8d487` 隔离复现（只读，不进入交付仓库；验收结束已清理，仓库回到 `fa8d487` 且仅多出未跟踪的 `deliverables/`）
- 验收日期：2026-12-30
- 运行环境：Linux / Node **v22.23.4**（`mise.toml` 指定 26，本沙箱未安装 26，见 §8）/ npm 10.9.9 / Playwright Chromium（3D 走 ANGLE+SwiftShader 真实 WebGL 管线）

---

## 1. 结论摘要

| 项目 | 结论 |
| --- | --- |
| 补丁（apply / blob / 交付面 / 阶段差异） | **PASS** |
| 门禁（precheck / 3891 / count / selfcheck / diff 审查） | **PASS** |
| 分析侧 12 项能力 | **11 PASS + 1 FAIL**（第 12 项「2D 板截图导出」实际不可达，见 §4.1） |
| 教学侧 24 节 × 12 段 | **PASS**（32/32 检查；1 处内容瑕疵见 §5.1） |
| 回归（2D 180 组 / 3D 37 项 / α P2 两组） | **PASS** |
| **WP06 判定** | ~~PARTIAL~~ → **PASS**（Delta 复核后更正：C12 的 FAIL 系验收方法误判，2D 导出本就可用） |
| **第三阶段能否进入 WP07** | **可以进入**（无门禁、物理、教学阻断），但建议把 C12 修复作为 WP07 的首个提交 |

---

## 2. 补丁验收

### 2.1 apply 与规模

| 步骤 | 结果 |
| --- | --- |
| `git apply --check` | 退出码 **0** |
| `git apply` | 退出码 **0**，`git status` 106 项 = **44 新增 + 62 修改，无删除** |
| `git apply --stat` | `106 files changed, 16355 insertions(+), 2187 deletions(-)` |
| 交付面核对 | 补丁文件清单中 **无** `deliverables/`、`evidence/`、`.rej`、`.orig`（见 `evidence/patch/stage3-files.txt`） |

### 2.2 blob 哈希与「交付树」一致

以两条独立路径重建交付树，逐文件 `git hash-object` 比对：

- A：`fa8d487` + `merged-cumulative.patch`（本阶段交付）
- B：`fa8d487` + `stage2/merged-fix/merged-cumulative.patch`（阶段 2 合并 + P2）+ `stage3/wp06/wp06-cumulative.patch`

结果：**104 / 106 文件 blob 完全相同**；仅 2 个文件不同，且差异只有测试计数标记行：

| 文件 | 差异内容 | 判定 |
| --- | --- | --- |
| `README.md` | `viz 2511 / 总计 3826` → `viz 2576 / 总计 3891`（2 处） | 与实测一致，OK |
| `docs/plan.md` | 计数标记行同上 | 与实测一致，OK |

`count:check` 复核实测正是 3891（§3），说明这两处不是"任选一侧"的快照，而是按实测重写。

### 2.3 与阶段 2 的差异只含 WP06 与 P2

| 检查 | 结果 |
| --- | --- |
| 文件集合 | `stage3 = stage2-fix(88) ∪ wp06(23)`，并集 106 与 stage3 清单**逐个相同**（无新增、无遗漏） |
| P2 是否被正确携带 | `stage2/merged` 与 `stage2/merged-fix` 两棵干净树的逐文件比对：**只差 5 个文件** —— `visualization/src/rendering/nuclearScenes.ts`、`visualization/tests/rendering/board-scenes-layout.test.ts`、`docs/rendering-physics-audit.md` 与 2 处计数文档。P2 的作用域没有外溢 |
| WP06 是否夹带 | WP06 补丁 23 文件中**没有任何** `physics-core/**`、`rendering/**`、`simulation3d/**`、`components/simulation/**`、`simulationStore.ts` 变更 |

---

## 3. 门禁验收

`npm ci`（324 包）→ `npm run build:core`（退出码 0）→ `npm run precheck`（**退出码 0**）。逐层结果：

| 层 | 结果 |
| --- | --- |
| typecheck / lint / format:check | PASS（lint 0 error / 19 warning，均为基线既有 `no-explicit-any`） |
| check:docs / sweep:test | PASS |
| 单元测试 | **core 1315 / 135 文件** + **visualization 2576 / 142 文件** = **3891 passed** |
| test:bridge | PASS |
| count:check | **3891**（`core 1315 (135)` + `viz 2576 (142)`），标记与实测一致 |
| build:viz + check:bundle | 首屏 **15.5 kB / 70 kB**；`vendor-recharts 117.0 / 120 kB`；`GraphPanel 3.2 / 20 kB`；其余懒 chunk 全部在预算内 |
| check:publish | `packed 582.2 / 976.6 kB`、`unpacked 2795.0 / 4882.8 kB` |
| selfcheck | **11 层 11 PASS / 0 FAIL**（L9 跨场景 696 例；L1 46 例；L8 18 例） |

### 3.1 diff 审查

| 审查项 | 结果 |
| --- | --- |
| `it.skip` / `test.skip` / `.todo` / `.only` | 两棵树均为 **0**（未新增跳过） |
| 删除断言 | 累计 diff 中删除 `expect(...)` 共 17 行，集中在 4 个测试文件；逐条核对**均有等价或更强的替换**：<br>· `alpha-scattering-board.test.ts`：`toContain('Z = 13')` → `toContain('Z') + toContain('13')`（板书改为标签/数值分列绘制，源 `nuclearScenes.ts` 的 `{ label: 'Z', value: String(Z) }` 印证）<br>· `m11-wave2-physics.test.ts`：4 条位置断言换成 4 条新位置/尺寸断言（薄片几何由高 10 改为 16）<br>· `pendulum/projectile-playback-store.test.ts`：旧 `currentTime` 断言被 `playback-plan` 的新计划断言取代（新增 395 行） |
| 降阈值 / 放宽门禁 | 唯一触及门禁的是 `scripts/check-bundle-size.mjs`：`GraphPanel-` 120→**20** kB，同时新增 `vendor-recharts-` **120** kB。属**拆分**（图表库从一个懒 chunk 移到另一个），首屏 70 kB 预算未动，实测合计 120.2 kB（117.0+3.2）≈ 原 120 kB 额度。**判定：不是放宽**，但 headroom 仅 3 kB，见 §8 风险 |
| 对审计脚本特判 | WP06 全部新增/修改源码（analysis、teachingFlow、classroomFlows、AnalysisWorkbench、DataDrawer、WorkbenchScene、ClassroomScriptPanel）grep `verify-`/`audit`/`self-check`/`process.env`/`NODE_ENV`/`VITEST`/`smoke`/`playwright` **零命中** |
| `physics-core` 新物理改动 | **无**。补丁里 10 个 `physics-core/**` 文件全部来自阶段 2（4 个模型源 + 6 个测试），WP06 补丁本身 0 个 physics-core 文件 |

---

## 4. 分析侧 12 项能力实测（真实浏览器 + 解析解交叉核对）

场景：抛体运动（`v₀=20 m/s`、`θ=45°`、`h₀=2 m`），解析基准 `vx = v₀cosθ = 14.1421 m/s`、`x(t)=14.1421·t`。
脚本：[01-analysis-12.cjs](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts/01-analysis-12.cjs)；结果：[analysis-results.json](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/analysis/analysis-results.json)

| # | 能力 | 实测证据（含物理量 + 单位） | 结论 |
| --- | --- | --- | --- |
| 1 | 多物理量联动 | 7 条曲线 chip（水平位移 m / 竖直位移 m / 速度大小 m/s / 机械能 J / 动能 J / 水平分速度 m/s / 竖直分速度 m/s）；双纵轴标签 `水平位移 (m)`、`竖直位移 (m)`；点第 3 条 → 激活仍为 2 条且集合变化（`水平位移+竖直位移` → `竖直位移+速度大小`） | PASS |
| 2 | 缩放 / 平移 | x 轴刻度 `[0,0.8,1.6,2.4,3.021]` → 滚轮 `[0.227,0.877,1.527,2.177,2.795]` → 拖拽 `[0.453,1.103,1.753,2.403,3.021]` → 复位回原刻度 | PASS |
| 3 | 时间游标同步 | 播放时间设 1.8127 s → store `1.8130 s`、游标 `1.813 s`；反向点击图表 35% → 游标 `1.0574 s` 且 store 同步 | PASS |
| 4 | 任意位置读数 | `t=1.118 s` 读数 `15.8109 m`，解析 `14.1421×1.118=15.8109 m`；表头 `水平位移（m）` 与数值后单位双处绑定 | PASS |
| 5 | 两点差值 | `A=0.604 s, B=2.417 s`：`Δ时间=1.813 s`、`Δ水平位移=25.6397 m`（解析 25.6397）、割线斜率 `14.1421 m/s` | PASS |
| 6 | 切线斜率 | 游标处 `d水平位移/d时间 = 14.1421 m/s`，标注「中心差分」；解析 `v₀cosθ=14.1421` | PASS |
| 7 | 积分面积 | 切到「水平分速度 (m/s)」曲线，全区间 `∫v dt = 42.7269`，与 `x(t_end)=v₀cosθ·t_end=42.727 m` 一致；992 节点；面积单位为 `m·s` 量纲乘法推导（位移曲线侧显示 m） | PASS |
| 8 | 线性拟合 | `k=14.1421 m/s`（解析 14.1421）、`b=-2.57e-14 m`、`R²=1`、`n=992`，图上叠加拟合虚线 | PASS |
| 9 | 参数对比 | 走真实 UI（课堂教案 → 参数控制 → 发起参数对比）：`compareMode=true`、4 组变体，表头 `v0 | 水平位移（m） | 相对首组`，数据 `10→10.6844 m, 20→21.3688 m, 30→32.0532 m, 40→42.7375 m` | PASS |
| 10 | 理论 / 实验对照 | 预设行 2 条：飞行时间 `3.0212 s / 3.0212 s / 0% / ✓符合`、水平射程 `42.7269 m / 42.7269 m / 0% / ✓符合`；手动理论值 = 读数×1.1 → 相对误差 **9.091%**（换算正确） | PASS |
| 11 | CSV 导出 | `projectile_analysis.csv` 37 513 B / 2012 行落盘；含元信息头（`# scene: projectile`、`# 游标`）、`项目,物理量,数值,单位,备注`、两点差值/割线斜率/积分/拟合、理论对照（含单位列）、`# === 曲线 x_t ===` 等原始曲线（表头 `时间 (s),水平位移 (m)`）；与 UI 拟合斜率 `14.1421` 交叉一致 | PASS |
| 12 | 实验截图导出 | 点击后下载 `projectile_chart.png`（640×400 分析图表），**不是** 2D 板书；提示文案「3D 画布未开启 preserveDrawingBuffer，故导出图表」出现在纯 2D 场景 | **FAIL** |

### 4.1 C12「缺陷」——**结论已撤回（见文首更正）**

- **现象**：任何场景（抛体 / 双缝干涉 / 单摆 / α 散射）点「导出截图」都得到 `*_chart.png`（分析图表），2D 板书永不被导出；提示还错误地归因为 3D。
- **根因**：`visualization/src/components/analysis/AnalysisWorkbench.tsx:103` 的
  `if (document.querySelector('.projectile-3d-stage')) return null;`
  —— `.projectile-3d-stage` 是 `StageRenderer` 的**常驻容器**（`visualization/src/components/simulation3d/StageRenderer.tsx:169`），2D 板画布 `.stage-canvas-host > canvas` 就挂在该容器内（实测父链：`canvas → stage-canvas-host → projectile-3d-stage → stage-viewport`）。因此守卫恒为真，`captureBoardPng()` 永远返回 `null`，2D 分支是**死代码**。
- **影响**：WP06 交付报告 §2 第 12 行「2D 板画布 `toBlob`，3D 回退图表」与实际不符；教师"截图留档"拿到的是图表而非实验画面。
- **建议修法（1 行级）**：把守卫改成"是否存在 WebGL 画布/是否处于 3D 模式"，例如判断 `document.querySelector('.projectile-3d-stage canvas')?.dataset.engine === 'webgl'` 或 stage 的 `data-stage-status`，而不是容器类名。

### 4.2 越界读数（观察项，不计 PASS/FAIL）

游标输入超上界时被视窗夹取到端点，UI 上无法触发「越界」文案；该分支由 `visualization/tests/analysis/chart-analysis.test.ts:59`「在线性区间内插值，越界返回 null 而不是夹取端点」单测覆盖。**记为 NOT_TESTED（UI 路径不可达）**。

---

## 5. 教学侧 24 节 × 12 段

脚本：[02-teaching.cjs](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts/02-teaching.cjs)；结果：[teaching-results.json](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/teaching/teaching-results.json)

| 检查 | 实测 | 结论 |
| --- | --- | --- |
| 精讲目录节数 | **24 节**（抛体…理想气体） | PASS |
| 12 段完整性 | 24 节 × **12 段**全部齐全、顺序正确、无重复/缺失 | PASS |
| 非大段静态文字 | 每段 summary 最长 **71 字**；`items ≤ 4` 条；单条最长 75 字（均 < 120 字上限）；结论段另有独立的「核心知识与规律 + 公式」块，不计入 12 段正文 | PASS |
| 关键帧 | 24 节均 **3 个**关键帧（含 `t` 与应见现象）；20 节可定位，逐步点击「定位」后 store 时刻与关键帧 `t` 完全命中 | PASS（1 处例外见 5.1） |
| 关键帧连播（课堂演示） | 抛体：关键帧 `t=[0,1,2]`，连播采样 `1,1,…,2,2`，2 帧命中；按钮「关键帧连播 / 停止连播」状态正确 | PASS |
| 课堂演示模式 | 「下一步：进入启发演示」→「⚡ 一键载入黄金参数并播放」：参数变化 `true`、`isPlaying=true`、参数为 `{v0:20, angle:0, h0:20, g:9.8}` | PASS |
| 学生探究判定 | 未答题点「下一段」→ 停在预测段 index=4 并提示「请先答对上一段的判定问题」；答对 2 题后解锁到 index=5 | PASS |
| 实验记录 + 持久化 | 记录行 0→1；表头 `抛出高度（m）/ 初速度（m/s）/ 记录时刻（s）/ 水平射程（m）`；刷新后仍为 1 行；`localStorage` 键 `physvis:teach-records:<sceneId>` 24 个场景各自独立 | PASS |
| 记录导出 CSV | `projectile_records.csv` 85 B，表头带单位 `抛出高度 (m),初速度 (m/s),记录时刻 (s),水平射程 (m)` + 数据行 `20,20,2.020305,` | PASS |
| 静态场景不假装可定位 | 电阻定律：物理时长 0 s、演示轴 6 s，关键帧「定位」按钮 `disabled=true`（与 PlaybackControls 的「教学演示时间 · 非物理时刻」提示一致） | PASS |

### 5.1 内容瑕疵：关键帧时刻越界（1 节）

`机械能守恒定律 (动能↔势能)` 的关键帧 `t=2 s`，而该场景默认参数下物理时长为 `1.4286 s`（`min(duration, tGround)`）。点「定位」后提示仍写「已定位到 t = 2 s」，实际落在 `1.4286 s` —— **静默夹取 + 提示与实际不符**。其余 23 节无此问题。属内容/交互缺陷，不影响物理与门禁。

---

## 6. 回归

### 6.1 2D 板书：15 场景 × 六档视口 × 深浅主题 = **180/180 捕获，0 失败**

可比对口径（本轮补充定义，脚本可复现）：

1. 每组合重新加载页面 → 设定主题 → 切场景；
2. `pause()` 后把「播放时间」滑杆设为目标时刻 = `max × 0.4`（静态场景为 0），等待 2 帧 `rAF` + 250 ms；
3. **只截 `.stage-viewport canvas` 元素**（不受抽屉/目录展开状态影响）；
4. 记录画布 CSS 尺寸、反滤波后的像素统计（distinct / ink）、PNG sha256。

结果：180 组合全部产出画面，**像素信息量最低 4.13%（bohr·1920×1080·light）、颜色数最低 2153**，共 29 种画布尺寸（随视口版面变化，如 298×358 / 368×460 / 746×752 / 826×690 / 1306×870）；0 page error（本脚本监控）；另一轮同矩阵采集（180 组）的 console error 亦为 0。
证据：[manifest-patched.json](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/2d/manifest-patched.json)、[png-stats.json](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/2d/png-stats.json)、[180 张 PNG](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/2d/patched-180)

**逐字节可比性（重要）**：同一口径连拍两次，12 个抽样组合中 5 个逐字节相同、7 个不同，但差异仅 **0.002%–0.08% 像素**（最大色差 50/255），集中在含装饰动画的抛体 / α 散射，双缝干涉完全一致（见 [pixel-diff.txt](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/2d/determinism/pixel-diff.txt)）。结论：**2D 板书截图不能作为逐字节门禁**，本轮以「画布尺寸 + 像素信息量 + 结构一致」为口径，逐字节仅作辅助；这一限制已写入 §8。

WP06 是否动了 2D 板书：从补丁层面确认 —— 106 文件中 `rendering/**`、`components/simulation/**`、`board*`、`SimulationCanvas` 与阶段 2 树 **blob 完全相同**（§2.2 的 104/106 一致），未改版面。

### 6.2 3D：37/37 通过

脚本：仓库自带 `scripts/verify-wp05-3d.cjs`（独立执行，非引用其历史日志）。日志：[3d.log](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/3d/3d.log)

- 环境自检：`WebGL 2 · 826×690 · 10698 三角面`（自动回退 2D 直接判失败）；
- **24 个核心场景 smoke**：逐景三角面均 > 0 且互不相同（1354 / 3256 / 74646 …），排除"切场后仍是上一场景"的假通过；
- 直接操作：拖发射筒 `angle 45°→90°`，落点 `x 42.7269 → 5.12e-15`（重解物理，不是只挪 mesh）；
- **20 轮上下文回收**：同一 canvas，纹理 `9,21…`、几何 `23,37…`、程序 `9,10…` 稳态零增长；
- **40 次频繁切场**：无黑屏、无超时；
- 上下文丢失 → 遮罩 → `restoreContext()` 恢复；读数坞 `U=10000V | λ=0.0123nm | r₁=2.88cm` 可读；
- 负向用例：屏蔽 WebGL 后明确回退 2D 并给出原因（不计入 3D 通过）。

### 6.3 α 散射 P2：两组参数

脚本：[05-alpha-p2.cjs](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts/05-alpha-p2.cjs)

| 参数组 | 引擎 `maxValues.k` | 独立复算 `2Ze²/(4πε₀·5Eₖ)` | 结论 |
| --- | --- | --- | --- |
| `alphaEnergy=5, targetZ=79` | **9.1008 fm** | 9.1008 fm | PASS |
| `alphaEnergy=10, targetZ=13` | **0.7488 fm** | 0.7488 fm | PASS |

板书公式行 `k = 2Ze²/(4πε₀·5Eₖ) = <现值> fm` 的运行时渲染由 P2 回归单测独立复核：`npx vitest run tests/rendering/board-scenes-layout.test.ts -t "α 散射"` → **1 passed**（用记录画布断言：系数代回 = 引擎 k、公式代入值 = 同屏读数）。截图：[E5_Z79](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/alpha/alpha-board_E5_Z79.png)、[E10_Z13](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/alpha/alpha-board_E10_Z13.png)

> 说明：用 `applyPreset` 只写参数不会重解（需走 `applyStageEdit`/参数面板/3D 直接操作这条链路），这是既有设计而非缺陷；本脚本改用 `applyStageEdit` 触发重解后两组参数均命中。

---

## 7. 已知限制逐项判定

| 限制（来自合并/WP06 报告） | 本轮实测 | 是否阻断 |
| --- | --- | --- |
| ① 3D 截图回退为分析图表 | 3D 侧属实（WebGL 未开 `preserveDrawingBuffer`）。**但 2D 侧也回退**（C12 缺陷），属实现错误而非设计限制 | **原限制不阻断；C12 的 2D 分支失效需修**，建议 WP07 首个提交 |
| ② 理论值/实验值瞬时口径不一致 | 理论取 store 参数、实验取最近结果；参数变更经 150 ms 防抖重解（`useSceneSimulation.ts:7`）。稳态实测相对误差 **0%**（飞行时间、射程） | 不阻断 |
| ③ 双轴最多 2 条曲线 | 实测第 3 条为置换而非叠加，chip 有 active 态明示 | 不阻断 |
| ④ 22/24 节有理论预设 | 代码核对：`THEORY_METRICS` 恰 22 个场景键；`em-combined`、`hooke-law` 走手动输入。手动路径实测可用（输入 1.1× 读数 → 9.091%） | 不阻断 |
| ⑤ 记录仅 `localStorage` | 实测键 `physvis:teach-records:<sceneId>`，刷新保留；跨设备不可用属纯前端边界内 | 不阻断 |

**新增问题（本轮发现）**

| 编号 | 问题 | 级别 | 位置 | 阻断 |
| --- | --- | --- | --- | --- |
| C12 | 2D 板书截图导出不可达，永远导出分析图表且提示误称 3D | 中（能力缺失，不影响物理） | `AnalysisWorkbench.tsx:103` 的守卫 | WP06 判 PARTIAL 的直接原因；建议 WP07 前置修 |
| T-keyframe | `机械能守恒` 关键帧 `t=2 s` 超出物理时长 `1.4286 s`，定位静默夹取且提示与实际不符 | 低（内容瑕疵） | `classroomFlows.ts` 该节 keyframes | 不阻断 |
| Budget | `vendor-recharts` 117.0 / 120 kB，余量仅 3 kB；recharts 升级会直接顶爆 | 低（风险提示） | `scripts/check-bundle-size.mjs` | 不阻断 |

---

## 8. NOT_TESTED（不计入 PASS）

| 项 | 原因 |
| --- | --- |
| 远端 CI / GitHub 门禁 / Pages 部署与子路径浏览器探针 | 无远端凭证，按要求未推送 |
| 生产构建产物的浏览器验收 | 本轮浏览器验收跑在 Vite dev server；生产包仅由 `check:bundle` / `check:publish` 静态校验 |
| 真实 GPU（非 SwiftShader）观感 | 沙箱只有 ANGLE/SwiftShader 软件光栅 |
| 触屏真机手势（缩放平移、拖拽器材） | 无真机；仅桌面 Chromium 指针事件 |
| 3D 场景的「截图导出」本体 | 产品明确不支持（WebGL 未开 `preserveDrawingBuffer`） |
| 「越界读数」UI 路径 | 游标被视窗夹取，UI 不可达；仅单测覆盖（§4.2） |
| Node 26 运行时 | 沙箱为 Node 22.23.4；`mise.toml` 指定 26，precheck 在 22 下全绿 |
| 2D 板书与"交付前基线截图"的逐字节比对 | 交付侧未提供 2D 板书基线截图；本轮改为同口径连拍确定性度量（§6.1） |

---

## 9. 复现步骤

```bash
# 1) 干净复现树
git worktree add --detach /tmp/verify-stage3 fa8d487
cd /tmp/verify-stage3
git apply --check /home/trae/shared/stage3/merged/merged-cumulative.patch
git apply         /home/trae/shared/stage3/merged/merged-cumulative.patch
npm ci && npm run build:core && npm run precheck          # 退出码 0，3891 tests，selfcheck 11/11

# 2) 前端
cd visualization && npx vite --port 3000 --strictPort --host 127.0.0.1

# 3) 四组验收脚本（本报告 scripts/ 目录内）
OUT=... BASE_URL=http://127.0.0.1:3000/ node 01-analysis-12.cjs     # 12 项分析能力
OUT=... BASE_URL=http://127.0.0.1:3000/ node 02-teaching.cjs        # 24 节 × 12 段
OUT=... BASE_URL=http://127.0.0.1:3000/ node 03c-2d-compare.cjs    # 180 组 2D 板书
OUT=... BASE_URL=http://127.0.0.1:3000/ node 05-alpha-p2.cjs       # α 散射 P2 两组
BASE_URL=http://127.0.0.1:3000/ node scripts/verify-wp05-3d.cjs    # 3D 37 项
```

---

## 10. 证据清单（均在 `deliverables/stage3-review/`）

| 路径 | 内容 |
| --- | --- |
| [evidence/patch/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/patch) | 补丁 106 文件清单、106 行 blob 逐文件比对结果 |
| [evidence/gate/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/gate) | `precheck` 全量日志（3891 / count / bundle / publish / selfcheck）、`build:core` 日志 |
| [evidence/analysis/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/analysis) | 12 项能力结果 JSON、导出的 CSV 与表头片段、导出的 PNG 与 2D 板书对照图 |
| [evidence/teaching/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/teaching) | 24 节逐节结果 JSON、记录导出 CSV |
| [evidence/2d/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/2d) | 180 张 PNG、manifest（尺寸+sha256）、反滤波像素统计、确定性两次捕获与像素差 |
| [evidence/3d/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/3d) | 3D 37 项实测日志 |
| [evidence/alpha/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/alpha) | α 散射两组参数结果 JSON 与板书截图 |
| [scripts/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts) | 本轮全部验收脚本（可直接复跑） |
