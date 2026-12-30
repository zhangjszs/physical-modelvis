# WP07 增量 1 报告 — 求解器架构审计与显式路由

> 仓库：`physical-modelvis`（PhysVis）
> 基线：`fa8d487 fix(optics): clarify demonstration timing and place labels at ray origins`
> 预处理：应用 `/home/trae/shared/stage3/fix/merged-cumulative.patch`（108 文件，+16634/−2188），`npm ci`、`npm run build:core` 通过
> 工作树：本增量改动相对基线的累积补丁见第 10 节

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| 求解器架构审计 | 完成：114 个注册模型逐条判定「当前算法 → 建议 SolverKind → 适配理由」，产物 [`SOLVER-MIGRATION-LIST.md`](./SOLVER-MIGRATION-LIST.md) |
| `SolverKind` 声明 + 能力表 | 新增 8 种算法族、114 条能力记录；**每个 (模型, 算法) 组合要么可用、要么有非空禁用理由**（114×8 全枚举测试） |
| 显式路由 | `solveProblem` 增加路由查表（模型 → 能力表 `native[0]`），默认路径返回值**逐位不变** |
| 既有契约 | `SimulationResult` 未改一个字段；`meta.solver` 仍是 `'analytical' \| 'numerical'`（`em-combined-field` 仍随 problem 变化） |
| 123 个实验行为不变 | golden 对拍 **123/123 场景摘要哈希全等**；轨迹首/中/末点、图表首末点、守恒量、`maxValues`、告警条数在相对容差 1e-12 内一致 |
| 通用积分器最小集 | 新增 Euler / RK4 通用二阶积分器 + 3 个模型的右端函数；`solveProblem(p, { solver })` 可切换，误差可量化（见第 7 节） |
| 前序门禁 | `npm run precheck` 通过（见第 9 节）；未删测试、未降阈值；改引擎后已 `build:core` |
| 与现有契约的冲突 | **无阻塞冲突**；发现 5 处「`meta.solver` 标签 ≠ 实际算法」，全部按"标签不动、能力表如实登记"处理（见 3.4） |

---

## 2. 审计方法与范围

审计对象是四层求解路径，全部逐文件读过 `solve()` 实现后判定，不按命名猜：

| 层 | 文件 | 结论 |
| --- | --- | --- |
| 路由层 | [`solver-router.ts`](../../physics-core/src/solver/solver-router.ts) | 原实现仅 `getModel(problem.model).solveWithMeta(problem)` —— 无算法概念、无路由表、无能力校验 |
| 模型层 | [`models/`](../../physics-core/src/models)（114 个类） | 104 个解析闭式、10 个数值/混合；`meta.solver` 仅 9 处 `'numerical'` |
| 3D 场与粒子 | [`boris3d.ts`](../../physics-core/src/physics/boris3d.ts)、[`fields3d.ts`](../../physics-core/src/physics/fields3d.ts)、[`composition.ts`](../../physics-core/src/physics/composition.ts) | Boris 3D 通道独立于模型注册表，`simulateComposition` 是"平行扩展"，不经 `solveProblem` |
| 组合实验台 / 前端适配 | [`compositionStore.ts`](../../visualization/src/store/compositionStore.ts)、[`physicsCoreAdapter.ts`](../../visualization/src/adapters/physicsCoreAdapter.ts)、[`fixedStepFixture.ts`](../../visualization/src/scientific/fixedStepFixture.ts) | 适配器只做 `buildProblem → solveProblem`；`fixedStepFixture` 明确"不接入生产求解器"，与本增量无耦合 |

判定口径（写进 [`types/solver.ts`](../../physics-core/src/types/solver.ts) 的 `SolverKind` 文档）：

- **解析解**：每个采样点由闭式公式直接求值，无跨步递推 → `analytical`
- **Boris**：带电粒子半步 kick → 磁场精确旋转 → 半步 kick → `boris`
- **显式一阶**：`euler`（含随机 Euler–Maruyama、场线沿弧长欧拉）
- **固定步四阶**：`rk4`（含约束系统细步 RK4）
- **自适应**：按误差/曲率/波长自动加密 → `adaptive`
- **辛积分 / Verlet**：velocity-Verlet → `symplectic`；位置式 → `verlet`
- **事件/随机驱动**：`discrete-event`

同时记录**状态表示类别** `discretization`（`closed-form` / `static-scan` / `ode-explicit` / `particle-em` / `stochastic-event` / `constrained-dynamics` / `field-trace`），它是禁用理由的类别级依据 —— 这样"为什么不能套"有统一的物理说法，而不是逐条手写 114×8 段文案。

---

## 3. 审计结果

### 3.1 算法分布（建议 SolverKind）

| 原生算法 | 模型数 | 代表模型 |
| --- | --- | --- |
| 解析解 `analytical` | 104 | `projectile`、`newton-second-law`、`refraction`、`vernier-caliper` … |
| Boris `boris` | 1 | `em-combined-field`（二维匀强复合场；速度选择器条件下退化为解析直线解） |
| RK4 `rk4` | 1 | `vertical-circle`（绳/杆/环约束细步 RK4 + 脱轨抛体） |
| 辛积分 `symplectic` | 3 | `simple-pendulum`、`orbital`、`forced-vibration`（velocity-Verlet） |
| 自适应 `adaptive` | 1 | `mechanical-wave`（闭式行波 + λ/8 自适应空间采样） |
| Euler `euler` | 2 | `brownian-motion`（随机 Euler–Maruyama）、`heat-transfer`（辐射支路 4 子步） |
| 离散事件 `discrete-event` | 2 | `alpha-scattering`、`decay-statistics`（确定性伪随机抽样） |

### 3.2 现状缺陷（本增量要解决的）

1. **算法不可见**：`solveProblem` 只转发给模型，算法只藏在 `meta.solver` 的二元标签里；同是 `'analytical'`，`vertical-circle` 实际跑的是 RK4。
2. **无能力边界**：任何人都能对任何模型提出"换算法"的诉求，没有声明层可以拒绝，也无法解释为什么不能。
3. **无可复用积分器**：全仓只有 `vertical-circle-integrator.ts`（约束专用）、`boris3d.ts`（电磁专用）、各模型内联的 velocity-Verlet。**没有**通用的 Euler/RK4，做误差对照只能重写一套。

### 3.3 已核实的关键事实（写进能力表与测试）

- `simple-pendulum` / `orbital` / `forced-vibration` 都是 **velocity-Verlet + 内部子步**（如 `simple-pendulum.ts:167-170`、`orbital.ts:112-150`、`forced-vibration.ts:143-148`），归 `symplectic`，不是 RK4。
- `orbital` 的触地是**步内二分插值**事件截断（`orbital.ts:121`），不是固定时间步，事件语义已内建。
- `brownian-motion` 用固定 Δt 的**高斯增量随机游走**（`brownian-motion.ts:73-87`），数学上是 Euler–Maruyama；随机源是确定性种子（否则 golden 无法对拍 —— 实测 123 场景两次求解摘要哈希全等）。
- `alpha-scattering` / `decay-statistics` 是**确定性伪随机**抽样（`alpha-scattering.ts` 顶部注释明确"全仓曾唯一使用 Math.random，现收敛到确定性随机源"）。
- `em-combined-field` 的 `solve()` 内部**按 problem 二分**：满足速度选择器（`E⊥v`、`B≠0`、初速匹配 `E/B`）走解析直线解（`meta=analytical`），否则走 2D 特化 Boris（`meta=numerical`）。
- 3D/非匀强/组合场**不经过模型层**，走 `boris3d.ts` + `composition.ts`，因此能力表只在"引擎注册表"维度对 114 个模型负责，3D 通道在文档中单列（不在本增量的切换 API 范围）。

### 3.4 五处「标签 ≠ 算法」（处置：标签不动，能力表如实登记）

| 模型 | `meta.solver` | 实际算法 | 处置 |
| --- | --- | --- | --- |
| `vertical-circle` | `analytical` | 细步 RK4 约束积分 | `native=['rk4']` + `metaLabel='analytical'`，测试把该例外锁为**唯一白名单**之一 |
| `mechanical-wave` | `analytical` | 闭式行波 + λ/8 自适应空间采样 | `native=['adaptive']`，`notes` 说明 adaptive 指空间采样 |
| `em-combined-field` | `analytical` 或 `numerical` | 解析直线解 / Boris | `metaLabel='computed'`，`native=['boris','analytical']` 两值登记 |
| `heat-transfer` | `numerical` | 导热/对流解析 + 辐射 4 子步欧拉 | `native=['euler']`，`notes` 说明混合支路 |
| `electric-field-lines` / `current-magnetic-field` | `analytical` | 场矢量解析 + 场线沿弧长显式欧拉 | 主结果登记 `analytical`，`notes` 标注 `extra` 通道的欧拉追踪 |

改这些标签会动 123 个场景与渲染层的读数口径，**本增量一律不改**（契约优先）；能力表提供**准确**的算法口径，测试锁定"标签与算法可以不同、但差异必须被声明"。

---

## 4. `SolverKind` 与能力表的代码落点

| 文件 | 内容 |
| --- | --- |
| [`physics-core/src/types/solver.ts`](../../physics-core/src/types/solver.ts) | `SolverKind`（8 种）、`SOLVER_KINDS`、`DiscretizationClass`、`SolverCapability` |
| [`physics-core/src/solver/capabilities.ts`](../../physics-core/src/solver/capabilities.ts) | `CAPABILITIES`（114 条）、`MODEL_SOLVER_ROUTES`、`getCapability` / `getSolverRoute` / `isSolverSelectable` / `disabledReason` / `assertSolverSelectable`，以及七个类别的禁用理由模板 |
| [`physics-core/src/solver/integrators.ts`](../../physics-core/src/solver/integrators.ts) | `eulerStep`、`rk4Step`、`integrateOde`（纯函数、零依赖、带 `substeps` / `stop` / `energy` 钩子） |
| [`physics-core/src/solver/ode-models.ts`](../../physics-core/src/solver/ode-models.ts) | 3 个模型的右端函数登记（`projectile`、`uniform-linear`、`spring-oscillator`）、`integrateModelTrajectory` |
| [`physics-core/src/solver/solver-router.ts`](../../physics-core/src/solver/solver-router.ts) | 显式路由 + `SolveOptions` + `resolveSolveRoute` |
| [`physics-core/src/errors/index.ts`](../../physics-core/src/errors/index.ts) | 新增 `SolverUnavailableError`（`code='SOLVER_UNAVAILABLE'`，消息必带禁用理由） |

能力表的不变量由 [`solver-capabilities.test.ts`](../../physics-core/tests/unit/solver-capabilities.test.ts)（17 例）逐条枚举验证：

1. `ModelType` 的 114 个取值各有一条记录（无遗漏/重复/多余）；
2. `native` 非空、`available` 含 `native[0]`、`planned`/`disabled` 与 `available` 不相交；
3. **每个未开放的 (模型, kind) 都能取到非空禁用理由**（114×8 全枚举，防"静默缺口"）；
4. `MODEL_SOLVER_ROUTES[model] === native[0]`（路由与能力表单源）；
5. `metaLabel='numerical'` 的模型不得声明纯解析原生算法；`metaLabel='analytical'` 但原生非解析的**只允许** `vertical-circle`、`mechanical-wave` 两个已文档化例外（新增第 3 个会直接红）。

### 4.1 禁用理由的写法（示例）

- 闭式模型 + RK4：*"闭式解析解没有 x″=a(t,x,v) 右端函数可积分，RK4 无处施加；强行套用等于把模型公式重写一遍，破坏单一真源"*
- 闭式模型 + Boris：*"模型不读电磁场与电荷（无带电粒子状态），Boris 的半步 kick-rotate-kick 是空操作"*
- 复合场 + Euler：*"电场+磁场耦合下显式欧拉不保证回旋半径与能量守恒，轨迹会随步数螺旋发散"*
- 单摆/轨道 + RK4：*"固定步 RK4 非辛，长时能量漂移会污染机械能守恒读数；现有实现已选 velocity-Verlet"*
- 随机过程 + RK4：*"RK4 是确定性单步推进器，无法承载布朗运动的高斯随机增量（SDE 需 Euler–Maruyama 或 Milstein）"*
- `uniform-accelerated` + Euler/RK4：**planned**，因为加速度来自模型私有 `extractAcceleration`（重力/斜面/摩擦三分支），没有公开右端函数时会形成"同一 problem 两套加速度真源"。

---

## 5. 既有契约保持：golden 对拍

### 5.1 基线抓取（改动前）

在应用本增量任何改动**之前**，用 123 个场景的默认参数 `buildProblem → solveProblem` 抓取基线摘要，落盘为
[`visualization/tests/accuracy/fixtures/wp07-solver-golden.json`](../../visualization/tests/accuracy/fixtures/wp07-solver-golden.json)（212 KB，提交入库）。

每个场景记录：`meta.solver`、轨迹条数/点数/首中点/末点/整体哈希、关键帧哈希、每个图表系列的键/点数/首末点/哈希、守恒量（初值、终值、最大偏差、是否守恒）、`maxValues`、`rangeCheck`、`extra` 键与哈希、告警/错误条数。

抓取时同时做了**双跑稳定性检查**：123 个场景各求解两次，摘要哈希两两相等（`unstable=0`），因此 golden 可作为强断言。

### 5.2 对拍容差（写死在测试里）

| 层级 | 口径 | 容差 |
| --- | --- | --- |
| 摘要哈希 | 所有数值先按 **12 位有效数字** 舍入，再整体 SHA-256 取前 32 位 | 等价相对容差 ≈ 5e-13；哈希相等即"逐位一致" |
| 轨迹首/中/末点 | `t`、`position`、`velocity`、`kineticEnergy`、`potentialEnergy` 逐字段 | `|Δ| ≤ 1e-12 × max(|期望|,1)` |
| 图表首/末点 | `x`、`y` 逐字段 | 同上 |
| 守恒量 | 初值/终值/最大偏差 | 同上；`conserved` 布尔严格相等 |
| `maxValues` | 逐键 | 同上 |
| 路由一致性 | `solveProblem(p)` vs `getModel(p.model).solveWithMeta(p)` | 除 `computationTime`/`timestamp` 两个时间戳字段外**严格 deepEqual** |

### 5.3 结果

[`solver-golden-parity.test.ts`](../../visualization/tests/accuracy/solver-golden-parity.test.ts)（7 例）全绿：

- 123 个场景的**摘要哈希与基线完全一致**（`drifted = []`）→ 轨迹、关键帧、图表、诊断、`extra` 全部未变；
- 轨迹条数/点数、图表键集合与点数逐场景相等；
- `solveProblem(p)` 与模型直调结果 deepEqual（路由层没有改动任何数值）；
- 每个场景的 `meta.solver` 与能力表 `metaLabel` 一致（`computed` 的 `em-combined-field` 除外）；
- 每个场景的模型都在路由表内，且路由算法 ∈ `native`。

---

## 6. 通用积分器最小集与「切换 solver」API

### 6.1 API

```ts
solveProblem(problem)                              // 与迁移前逐位一致（默认路由）
solveProblem(problem, { solver: 'rk4' })           // 显式切换（仅能力表 available 的模型）
solveProblem(problem, { solver: 'euler', substeps: 8 })
resolveSolveRoute(problem, { solver: 'rk4' })      // 只查路由，不求解
```

- 只允许 `projectile` / `uniform-linear` / `spring-oscillator` 三个模型切换 `euler` / `rk4`（能力表 `available`），其余模型一律抛 `SolverUnavailableError` 并附理由；
- 切换后的结果**仍是完整 `SimulationResult`**：`trajectories` 由所选积分器生成（`meta.solver='numerical'`），关键帧/图表/诊断/讲解取自原生参考解，并在 `warnings` 里显式写明这条口径 —— **本增量只切换轨迹真源**，不重算图表（图表重算属后续增量，见第 8 节）；
- 显式请求原生算法（如 `{solver:'analytical'}`）与省略参数完全等价。

### 6.2 误差对比证据（同机实测，`.scratch/wp07-inc1/integrator-error-evidence.json`）

抛体 `v₀=(12,8) m/s, h₀=10 m, g=9.8`，`duration=3 s`，`sampleCount=300`，对照测试内独立闭式解：

| 算法 | substeps | 轨迹点数 | max&#124;Δy&#124; (m) | max&#124;Δv_y&#124; (m/s) |
| --- | --- | --- | --- | --- |
| Euler | 1 | 248 | 1.21e-1 | 1.2e-13 |
| Euler | 2 | 248 | 6.05e-2 | 2.6e-13 |
| Euler | 8 | 248 | 1.51e-2 | 5.2e-13 |
| RK4 | 1 | 248 | **1.37e-13** | 1.2e-13 |
| 解析路径（参考） | — | 247 | 0 | 0 |

- Euler 误差随 substeps 线性下降（1→2→8：0.121 → 0.0605 → 0.0151，比值 ≈2），**一阶收敛**；
- RK4 在恒定加速度下**精确到机器精度**（`y‴=0`，四阶法的截断项为零），1.4e-13 m ≈ 双精度极限；
- 两条路径点数不同（247 vs 248）是**解析路径的落地截断语义**：解析解按落地时刻缩放采样点数，积分路径用 `y<groundY` 事件停止 —— 报告与测试都显式写明"按时刻对齐，不按点序号对齐"。

弹簧振子 `k=20 N/m, m=0.5 kg, L₀=1 m, x₀=1.2 m`（无阻尼、无重力），对照四支解析解：

| RK4 substeps | max&#124;Δx&#124; (m) |
| --- | --- |
| 1 | 2.96e-7 |
| 5 | 4.71e-10 |
| 20 | 1.84e-12 |

substeps ×4 → 误差 ÷625（≈4⁴），**四阶收敛**；佐证"通用积分器 + 解析解对照"这条对拍链路可用。

### 6.3 积分器自身的收敛阶与能量性质测试

[`solver-integrators.test.ts`](../../physics-core/tests/unit/solver-integrators.test.ts)（10 例）：

- 抛体 RK4 相对误差 < 1e-12；Euler 步长减半误差减半（比值锁定 1.8~2.2）；
- 简谐振动（1 Hz）RK4 子步 ×2 误差 ÷16（锁定 12~20），10 个周期后能量相对漂移 < 1e-9；Euler 同条件能量漂移 > 1e-3（教学对照：一阶法不适合振动能量读数）；
- `samples` / `dt` / `substeps` 非法值一律 `RangeError`；`stop` 事件截断后不再追加点。

---

## 7. 复现命令

```bash
# 0. 基线
git checkout fa8d487 && git apply /home/trae/shared/stage3/fix/merged-cumulative.patch
npm ci && npm run build:core

# 1. 能力表 / 路由 / 积分器单测
cd physics-core && npx vitest run tests/unit/solver-capabilities.test.ts tests/unit/solver-integrators.test.ts tests/unit/solver-router.test.ts

# 2. 123 场景 golden 对拍
cd visualization && npx vitest run tests/accuracy/solver-golden-parity.test.ts

# 3. 全量门禁
cd .. && npm run precheck

# 4. 重新生成迁移清单 / 能力表文档（需先 build:core）
node scripts/wp07-gen-solver-docs.mjs
```

---

## 8. 未做 / 边界 / 已知限制

| 项 | 状态 | 说明 |
| --- | --- | --- |
| UI 接入 | **本增量不做**（按任务要求） | 工作台仍只调用 `solveProblem(problem)`；切换 API 仅在引擎层与测试中可用 |
| 切换后图表/关键帧 | 取自原生参考解 | 本增量只把 `trajectories` 切到所选积分器；图表由轨迹二次派生的场景需要逐场景改（后续增量） |
| `uniform-accelerated` 的 Euler/RK4 | `planned`，不可选 | 加速度由私有 `extractAcceleration` 组合（重力/斜面/摩擦）；需先抽公开 `accelerationFor(problem)` 再登记右端函数 |
| `heat-transfer` | 混合算法模型 | 导热/对流解析 + 辐射 4 子步欧拉；`native=euler`，`notes` 说明，切 RK4 需重做基线（planned） |
| 3D / 组合实验台 | 不在本增量范围 | `boris3d.ts` / `composition.ts` 是模型注册表的平行扩展，不经过 `solveProblem`；能力表在文档中单列 |
| 自适应步长 / 辛积分通用器 | 未实现 | 只有 `simple-pendulum`/`orbital`/`forced-vibration` 的 velocity-Verlet 专用实现；通用辛积分列为 planned |
| 随机模型可复现性 | 已确认 | 123 场景双跑摘要哈希全等；仅 `brownian-motion`/`alpha-scattering`/`decay-statistics` 带随机性，随机源为确定性种子 |

---

## 9. 验证状态

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 依赖安装 | `npm ci` | 通过（324 包） |
| 引擎构建 | `npm run build:core` | 退出码 0 |
| 类型检查 | `npx tsc --noEmit -p physics-core/tsconfig.typecheck.json` + `cd visualization && npx tsc --noEmit` | 通过 |
| 引擎测试 | `cd physics-core && npx vitest run` | **1356 / 138 文件全过**（基线 1315 / 135，新增 41 例） |
| 前端测试 | `cd visualization && npx vitest run` | **2589 / 144 文件全过**（基线 2582 / 143，新增 golden 对拍 7 例） |
| 全场景 golden 对拍 | `solver-golden-parity.test.ts` | 123/123 摘要哈希一致；连跑 2 次结果相同（证据 `parity-run1/2.log`） |
| 门禁 | `npm run precheck` | **退出码 0**（11 层自检 11 PASS / 0 FAIL，日志 `precheck.log`） |
| 补丁可复现 | 干净 `fa8d487` worktree 上 `git apply --check` + `npm ci` + `build:core` + 4 个新测试 | `apply-check exit=0`；41 + 7 例全过（日志 `patch-applycheck.log`、`patch-verify.log`） |

> 数字以 `npm run count` 实跑为准；`README.md` 与 `docs/plan.md` 的统计标记已用 `npm run count:sync` 同步。

---

## 10. 交付物

| 文件 | 说明 |
| --- | --- |
| `WP07-INCREMENT1-REPORT.md` | 本报告 |
| `docs/wp07/SOLVER-MIGRATION-LIST.md` | 迁移清单：114 模型 → 当前算法（含源码行号证据）→ 建议 `SolverKind` → 适配理由 |
| `docs/wp07/SOLVER-CAPABILITY-TABLE.md` | 能力表：114×8 能力矩阵 + 逐类别/逐模型禁用理由 + 统计 |
| `physics-core/src/types/solver.ts` | `SolverKind` / `SolverCapability` / `DiscretizationClass` 声明 |
| `physics-core/src/solver/capabilities.ts` | 能力表与路由表单一真源 + 守卫 |
| `physics-core/src/solver/integrators.ts` | 通用 Euler / RK4 积分器 |
| `physics-core/src/solver/ode-models.ts` | 3 个模型的右端函数登记 + `integrateModelTrajectory` |
| `physics-core/src/solver/solver-router.ts` | 显式路由 + `SolveOptions` + `resolveSolveRoute` |
| `physics-core/tests/unit/solver-capabilities.test.ts` | 能力表不变量（17 例） |
| `physics-core/tests/unit/solver-integrators.test.ts` | 积分器精度/收敛阶/能量/守卫（10 例） |
| `physics-core/tests/unit/solver-router.test.ts` | 路由一致性 + 切换 API + 拒绝路径（14 例） |
| `visualization/tests/accuracy/solver-golden-parity.test.ts` | 123 场景 golden 对拍（7 例） |
| `visualization/tests/accuracy/fixtures/wp07-solver-golden.json` | 基线 golden（212 KB） |
| `wp07-inc1-cumulative.patch` | 相对 `fa8d487` 的累积补丁（含阶段 3 合并补丁 + 本增量，**排除证据目录**）：**125 文件 / +20951 / −2192** |
| `evidence/` | 证据目录（见下），与补丁分离存放 |

### 证据目录内容

| 文件 | 内容 |
| --- | --- |
| `evidence/wp07-solver-golden-baseline.json` | 改动前抓取的 123 场景基线摘要（原始 479 KB，含双跑稳定性字段） |
| `evidence/integrator-error-evidence.json` | 同机实测的积分器误差（Euler/RK4 vs 闭式解、弹簧振子 RK4 收敛） |
| `evidence/parity-run1.log` / `parity-run2.log` | golden 对拍连跑两次的完整输出（确定性证据） |
| `evidence/precheck.log` | 全量 `npm run precheck` 日志（退出码 0） |
| `evidence/patch-applycheck.log` | 干净 `fa8d487` 上的 `git apply --check` 结果与补丁统计 |
| `evidence/patch-verify.log` | 干净检出 + 应用补丁 + `build:core` 后运行 4 个新测试的输出 |
| `evidence/core-tests.json` / `viz-tests.json` | 两个包 `npm test` 的机器可读报告（测试计数真源） |
| `evidence/wp07-inc1-cumulative.patch.sha256` / `sha256sums.txt` | 交付物校验和 |
