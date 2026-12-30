# WP07 增量 1（求解器架构）独立验收复审报告

> 角色：独立验收（只读，未改动业务代码）
> 被审对象：`physical-modelvis` @ `fa8d487` + `wp07-inc1-cumulative.patch`（sha256 `faa48ee4…6a117fba`，与交付 evidence 自述一致）
> 复核环境：Node **26.7.0**（另用 26.0.0 交叉验证）、npm 11.19.0、Linux x86_64、5 核
> 复核方式：干净克隆 → `git apply`（exit 0）→ `npm ci`（exit 0）→ `npm run build:core`（exit 0）→ 全量 precheck / 独立脚本复算
> 结论：**PARTIAL**（架构与实现通过，交付门禁不可复现，不接受"绿色交付"）

---

## 0. 结论总表

| # | 核验项 | 判定 | 一句话依据 |
| --- | --- | --- | --- |
| 1 | 补丁范围 / 无证据目录 / `SimulationResult` 零改动 | **PASS** | 相对上一阶段增量仅 solver + 能力表 + 测试 + 文档；四个契约类型文件与基线 sha256 完全相同 |
| 2 | 模型数 114 vs 113 口径 | **PASS** | 差异 = `collision-inelastic`，注册表在 `fa8d487` 就是 114，非新增实验/模型 |
| 3 | 123 场景 golden 123/123 全等 | **FAIL（不可复现）** | 实测 **105/123**，18 个摘要漂移；同 18 个在基线树上也漂移 |
| 4 | 能力表 114×8 完整 + 标签≠算法抽查 | **PASS** | 912 格 0 缺口、0 空理由；5 处标签差异逐处对得上源码 |
| 5 | 积分器收敛阶 / 抛体机器精度 / 异常 | **PASS** | 独立复算 RK4≈4.0 阶、Euler≈1.0 阶；按时刻对齐抛体 RK4 误差 3.6e-13 m |
| 6 | precheck / 测试数 / 无删断言 / 引擎数值不变 | **PARTIAL** | precheck **退出码 1**（唯一失败=golden 对拍）；1356+2589=3945 与文档一致；引擎逐位不变 |

**是否可进入自由实验台增量：有条件可以。** 架构、能力表、积分器、契约边界都已独立验证成立，增量 2 的**设计**可以启动；但进入增量 2 **之前**必须先修掉本报告 §3.4 的两个交付问题（golden 判据不可复现、文档口径），否则增量 2 会把一条红的主干测试继续往上叠。

---

## 1. 核验项 1：补丁范围与契约 — PASS

### 1.1 真实增量边界（剔除累积补丁中的上一阶段工作）

累积补丁本身 **125 文件 / +20951 / −2192**，其中 108 文件属于上一阶段（stage3 fix 累积补丁）。以「`fa8d487` + `stage3/fix/merged-cumulative.patch`」为前一状态做**树对树**比较，增量 1 的真实改动只有：

```
docs/plan.md                       （测试数行）
README.md                          （测试数行）
docs/wp07/{model-solver-audit.json, SOLVER-CAPABILITY-TABLE.md,
           SOLVER-MIGRATION-LIST.md, WP07-INCREMENT1-REPORT.md}
physics-core/src/types/solver.ts
physics-core/src/solver/{capabilities,integrators,ode-models,solver-router}.ts
physics-core/src/errors/index.ts   （+SolverUnavailableError）
physics-core/src/index.ts          （导出）
physics-core/tests/unit/{solver-capabilities,solver-integrators,solver-router}.test.ts
scripts/wp07-gen-solver-docs.mjs
visualization/tests/accuracy/{fixtures/wp07-solver-golden.json, solver-golden-parity.test.ts}
```

→ 与"只含 solver 抽象、能力表、积分器、测试与文档"一致。原始证据：[scope-delta-vs-prev-stage.txt](evidence/scope-delta-vs-prev-stage.txt)

### 1.2 无证据目录

补丁内不存在 `evidence/` 路径（仅 `docs/wp07/WP07-INCREMENT1-REPORT.md` 第 10 节以文字引用外部 `evidence/`，属文档说明，可接受）。补丁中亦无 `.scratch/`、`/tmp` 产物。

### 1.3 `SimulationResult` 契约零改动

| 文件 | base sha256(前16) | inc1 sha256(前16) |
| --- | --- | --- |
| `types/result.ts` | 15fe099801786432 | 15fe099801786432 |
| `types/problem.ts` | d8385b6e22ec93a3 | d8385b6e22ec93a3 |
| `types/common.ts` | 6edf76857118fac0 | 6edf76857118fac0 |
| `types/chart-registry.ts` | dbb9eebddc49577a | dbb9eebddc49577a |

`meta.solver` 仍是 `'analytical' | 'numerical'`；`em-combined-field` 仍按 problem 二选一（源码 `em-combined-field.ts:297,352` 的 `makeMeta(solver)`）。新增的 `SolverKind` 是**并列**的第二套算法枚举，未并入 `SimulationResult`。

### 1.4 文档/证据瑕疵（不阻塞，但需修）

| 问题 | 证据 |
| --- | --- |
| WP07 报告写的复现步骤是"先 apply `stage3/fix/merged-cumulative.patch`，再 apply 本累积补丁"，按此会**二次打补丁失败** | 交付 `evidence/patch-verify.log` 通篇"已经存在于工作区中/补丁未应用"；正确步骤是"干净 `fa8d487` + 本累积补丁"（本次实测 apply exit 0） |
| `evidence/patch-applycheck.log` 统计 +20937，实测 `git apply --stat` 为 +20951（差 14 行） | 该日志可能来自更早的补丁版本 |
| `evidence/precheck.log` 自述退出码 0，本次实测 **退出码 1** | 见 §6 |

---

## 2. 核验项 2：114 vs 113 口径 — PASS

结论：**多出来的一个是 `collision-inelastic`；它不是新增实验，也不是模型目录被改**。

| 观测 | 数值 |
| --- | --- |
| `listModels()` 注册实例数（`fa8d487` 基线树） | **114** |
| `listModels()` 注册实例数（inc1 树） | **114**（与基线逐项相同） |
| `ModelType` 联合 / `physics-core/src/models/index.ts` | 补丁**未改动** |
| 123 场景默认参数下实际被求解的不同模型 | **113** |
| 唯一"注册但 123 场景默认参数未覆盖"的模型 | **`collision-inelastic`** |

机理：`visualization/src/scenes/scenes/mechanics/collision.ts:7` 声明 `model: 'collision-elastic'`，但同一文件 `:83` 在恢复系数 `e < 0.99` 时把 `buildProblem` 的 `model` 切成 `collision-inelastic`。因此：

* **113** = 场景声明/默认参数实际跑的模型数（WP01 审计与 README「113 个模型」的口径）；
* **114** = 引擎注册模型数（本增量能力表必须全覆盖的口径）。

两者都自洽，但**当前文档没有说明这层口径差**：`README.md:17` 写 113，`solver-capabilities.test.ts` 硬断言 114。建议在 README/报告里写成"113 个场景模型（另有 1 个 `collision-inelastic` 仅由碰撞场景参数分支触达）"。原始证据：[model-count-trace.txt](evidence/model-count-trace.txt)

---

## 3. 核验项 3：123 场景 golden — **FAIL（不接受"123/123 全等"）**

### 3.1 实测结果

| 树 | 摘要哈希与 fixture 相等 | 漂移场景 |
| --- | --- | --- |
| `fa8d487`（纯基线） | 100/123 | 23 |
| `fa8d487` + stage3-merged | 105/123 | 18 |
| `fa8d487` + stage3-fix | 105/123 | 18 |
| `fa8d487` + stage3-fix + **本增量** | **105/123** | **18** |

18 个漂移场景：`projectile, circular-motion, energy-conservation, mechanical-wave, galileo-incline, work-energy, electric-field, em-combined, magnetic-force, mutual-inductance, em-wave-communication, em-spectrum, parallel-plate-capacitor, electrostatic-induction, efield-lines, brownian-motion, photoelectric, black-body`。

在交付树上直接跑该测试的结果：

```
tests/accuracy/solver-golden-parity.test.ts (7 tests | 1 failed)
  × 每个场景的结果摘要哈希与基线完全一致（轨迹/关键帧/图表/诊断/extra）
  ✓ 轨迹首/中/末点与图表首末点数值一致（相对容差 1e-12）
  ✓ solveProblem(p) 与 getModel(p.model).solveWithMeta(p) 逐位一致
  ✓ meta.solver 标签与能力表 metaLabel 一致
  ✓ 每个场景的模型都在路由表内
```

日志：[golden-drift-inc1.txt](evidence/golden-drift-inc1.txt)、[viz-suite-clean.log](evidence/viz-suite-clean.log)

### 3.2 这不是本增量引入的数值回归

* 以 `fa8d487 + stage3-fix` 的引擎与 inc1 引擎跑**同一份 123 个 problem**，逐位比较：**0 个差异叶**（[engine-compare-prevfix-vs-inc1.txt](evidence/engine-compare-prevfix-vs-inc1.txt)）。
* 相对 `fa8d487` 的差异只出现在 5 个场景（`force-composition, sound-waveform, circuit, photoresistor, bulb-vi`），全部来自累积补丁里的**上一阶段**模型改动（[engine-compare-base-vs-inc1.txt](evidence/engine-compare-base-vs-inc1.txt)）。
* 那 18 个漂移在**任何一棵可用树**上都存在（含未打任何补丁的 `fa8d487`），因此与 WP07 无关。

### 3.3 但 fixture 本身无法在本机复现（判 FAIL 的直接原因）

* fixture 与其交付证据 `evidence/wp07-solver-golden-baseline.json` 的 123 条 `digestSha` **完全一致**（123/123），说明 fixture 忠实于作者那次抓取；
* 用与测试**同一套** `round12 → canon → sha256[:32]` 算法（并另用 vitest 真跑）都得到同样 18 条不一致；
* 逐字段定位：18 个场景里 fixture 保存的"轨迹首/中/末点、图表首末点、守恒量、maxValues、告警/错误数"与实测**逐字段相等**，不一致只出现在**整体哈希**（`trajectories.sha`、部分 `charts.series.*.sha`、个别 `keyframes.sha`）；
* 投影计算本身精确等于解析式（`max|y−解析|=0`），端点/中点也逐一相等；Node 26.0.0 与 26.7.0 结果**逐字节相同**（排除 Node 版本因素）。

判定：测试注释宣称的"12 位有效数字舍入 ≈ 5e-13 相对容差，足以吸收 IEEE 末位差异"在本次复现中**被证伪**——哈希层比它自己声明的更脆。该测试在交付树上为红，因此 `precheck` 必红。

### 3.4 容差口径（应写清的部分）

| 层 | 现状实现 | 本次复现表现 |
| --- | --- | --- |
| 摘要哈希 | 数值按 12 位有效数字舍入后整体 SHA-256 取前 32 位；注释称"等价相对容差 5e-13、可吸收末位差异" | ❌ 18/123 不成立；哈希对整条轨迹的**内部点**敏感，而测试只抽样首/中/末点，二者证据力不对等 |
| 数值抽样 | 轨迹首/中/末点 + 每图首末点，`|Δ| ≤ 1e-12·max(|期望|,1)`（|期望|<1 退化为绝对 1e-12） | ✅ 全部通过（但这只覆盖 3 个轨迹点/系列两端点） |
| 路由一致性 | `solveProblem(p)` vs `getModel(p.model).solveWithMeta(p)`，剔除 `computationTime`/`timestamp` 后 `toEqual` | ✅ 全部通过 |
| meta 契约 | `result.meta.solver === getCapability(model).metaLabel`（`computed` 除外） | ✅ 通过（默认参数下 113 个模型） |

**修复建议（二选一，推荐 A+B 组合）**：A) 在交付/CI 同一宿主上重抓 fixture 并在 CI 里加"base vs HEAD 双引擎逐位比较"替代环境敏感哈希；B) 把摘要判据改为显式逐点容差（如全轨迹 `|Δ|≤1e-12·max(|x|,1)` + 结构/键集合比较），并在测试注释中删除"哈希等价 5e-13"的说法。

---

## 4. 核验项 4：能力表 114×8 — PASS

独立脚本 [cap-audit.cjs](evidence/cap-audit.cjs) 的输出（[capability-audit.txt](evidence/capability-audit.txt)、矩阵 [capability-matrix.json](evidence/capability-matrix.json)）：

```
模型数 114   算法数 8   单元格 912
缺口（既不可用也无理由） 0
空理由 0
能力表条目 114  去重模型 114  路由表条目 114
可用单元格 120 = 114 个 native + 3 个可切换模型各 +2（projectile / uniform-linear / spring-oscillator）
禁用单元格 792；不同禁用理由文案 81 条
native 分布：analytical 104 / boris(+analytical) 1 / rk4 1 / symplectic 3 / adaptive 1 / euler 2 / discrete-event 2
metaLabel 分布：analytical 106 / numerical 7 / computed 1
```

禁用理由的物理机理：791 条走"类别级模板 + 逐条显式覆盖"，段落均为机理叙述（如"电场+磁场耦合下显式欧拉不保证回旋半径与能量守恒，轨迹会随步数螺旋发散"）。**14 格**走的是 `planned` 通用回退（"原理可行但本增量未实现/未验证"）——属迁移状态说明而非物理机理，语义正确但与"机理"措辞有差，建议报告注明数量。

### 4.1 「meta.solver 标签 ≠ 实际算法」抽查（5 处，全部对得上源码）

| 模型 | 能力表 | 源码核对 | 结论 |
| --- | --- | --- | --- |
| `vertical-circle` | `native=['rk4']`，`metaLabel='analytical'` | `vertical-circle.ts:346` 写死 `makeMeta('analytical')`；真正的推进在 `vertical-circle-integrator.ts:61 rk4Step` + 子步（`:39-41`） | ✅ 标签确实 ≠ 算法 |
| `mechanical-wave` | `native=['adaptive']`，`metaLabel='analytical'` | `mechanical-wave.ts:54-55` `selectTrackedIndices` 按 `λ/8` 自适应选点 | ✅ 差异属实（adaptive 指空间采样） |
| `heat-transfer` | `native=['euler']`，`metaLabel='numerical'` | `heat-transfer.ts:71-77,143-148` 辐射支路显式欧拉 + `radSubSteps` 子步 | ✅ 混合算法登记正确 |
| `electric-field-lines` | `native=['analytical']`，`notes` 注明 extra 欧拉 | `electric-field-lines.ts:240-253` 沿弧长 `ds` 显式欧拉追踪场线 | ✅ 主结果解析、extra 欧拉，标注准确 |
| `em-combined-field` | `metaLabel='computed'`，`native=['boris','analytical']` | `em-combined-field.ts:297,352` 按 problem 传入 solver | ✅ 二元标签随 problem 变化 |

另做**全量静态核对**：113 个字面量 `makeMeta('...')` 的模型，其取值与能力表 `metaLabel` **0 处不一致**；`collision-inelastic` 继承 `CollisionModel` 的 `makeMeta('analytical')`，与表一致。

文档-代码一致性：`node scripts/wp07-gen-solver-docs.mjs --check` **退出 0**（能力表与迁移清单/能力表文档无漂移）。

瑕疵：报告文字"`meta.solver` 仅 9 处 `'numerical'`"与源码不符（字面量 7 处 + `em-combined-field` 条件 1 处）。

---

## 5. 核验项 5：积分器独立复算 — PASS

方法：独立脚本（[integrator-check.cjs](evidence/integrator-check.cjs)、[integrator-check2.cjs](evidence/integrator-check2.cjs)），解析解在脚本内自写，不借用模型公式。日志：[integrator-convergence.txt](evidence/integrator-convergence.txt)、[integrator-api-error.txt](evidence/integrator-api-error.txt)

### 5.1 收敛阶（简谐 `x″=−ω²x`，ω=2π，输出节拍 20 ms，substeps 1→32）

```
euler  4.58e-1 → 1.21e-2   观测阶 1.12 → 1.01
rk4    2.92e-6 → 1.56e-12  观测阶 4.37 → 4.05
```

### 5.2 API 级（`spring-oscillator`，对原生解析轨迹逐点最大位置误差）

```
euler 6.63e-2 → 3.90e-3  阶 1.05 → 1.01
rk4   3.69e-9 → 5.60e-14 阶 4.00 → 4.01
```

→ RK4 接近四阶、Euler 一阶，**成立**。

### 5.3 抛体：机器精度**只在按时刻对齐时**成立

| 比较方式 | 最大位置误差 |
| --- | --- |
| 按同一 `t` 对解析式 | **3.63e-13 m**（相对 8.6e-15）≈ 机器精度 ✅ |
| 按点序号与 native 轨迹对齐 | **2.02e-2 m** ❌（假差异） |

原因：native 轨迹按落地时刻 `tLand` 重缩放采样（dt=3.048686e-3 s），通用积分器按 `duration/samples` 采样（dt=3.050000e-3 s），两网格错位。能力表 `notes` 已声明"按时刻对齐而非按点序号"，但**报告第 7 节的"机器精度"表述必须补上这个前提**，否则会被误读为点序号对拍也成立。`uniform-linear` 同网格，euler/rk4 与解析差 2.1e-14（浮点噪声级，非逐位 0）。

### 5.4 不适配算法

9 组组合全部抛 `SolverUnavailableError`（`code=SOLVER_UNAVAILABLE`，消息内含逐条禁用理由），包含未知算法名 `bogus`；`em-combined-field` 显式 `boris` 正常返回 `numerical`；切换后 `meta.solver` 正确置为 `numerical` 并追加"图表/关键帧仍取解析参考"告警。

---

## 6. 核验项 6：门禁与统计 — PARTIAL

### 6.1 precheck

```
npm run precheck  →  PRECHECK_EXIT=1
失败点：visualization/tests/accuracy/solver-golden-parity.test.ts（1 failed / 2589）
前置步骤（build:core / typecheck / lint / format:check / check:docs / sweep:test）全通过
后续步骤单独执行：test:bridge=0、build:viz=0、check:bundle=0、selfcheck=0（L0–L6 全 PASS）
```

日志：[precheck-full.log](evidence/precheck-full.log)（96 KB）

### 6.2 测试数与文档一致性

| 项 | 实测（clean 重跑） | 文档声明 | 判定 |
| --- | --- | --- | --- |
| physics-core | 1356 passed / 138 files | 1356 / 138 | ✅ |
| visualization | 2589 total（2588 passed + **1 failed**）/ 144 files | 2589 / 144 | ✅ 数量对得上，但有 1 红 |
| 合计 | 3945 | 3945 | ✅ |
| `npm run count:check` | `❌ 存在失败测试 (core 0 / viz 1)`，**拒绝统计** | 期望 exit 0 | ❌ 因红测试阻断 |

（第一次 precheck 里 viz 显示 2590/145 是我为取 problem 样本临时加的 dump 测试文件所致，已删除后重跑；仓库本身是 2589/144。）证据：[test-counts.txt](evidence/test-counts.txt)

### 6.3 无删断言 / skip / 放宽阈值

* 补丁内**无** `it.skip` / `describe.skip` / `.only` / `xit` / `todo` 新增；
* `physics-core/tests` 相对基线**删除行数 = 1**（仅 diff 头一行），即 **0 行删断言**；
* visualization 侧 17 行被替换的 `expect` 全部位于 `pendulum/projectile-playback-store.test.ts`（上一阶段"单帧最大 50 ms 钳制"语义变更），断言被改成新语义的**精确值**（`toBeCloseTo(0.05, 10)`），不是放宽；
* 新增断言 867 行，收敛阶用区间锁（RK4 比值 12~20、Euler 1.8~2.2），分布用 `toEqual` 锁定（104/1/1/3/1/2/2）。

### 6.4 physics-core 既有数值结果

* stage3-fix 引擎 vs inc1 引擎，123 个 problem：**0 个差异叶**（逐位相同）。
* 相对 `fa8d487`：5 个场景有差异（force-composition / sound-waveform / circuit / photoresistor / bulb-vi），全部由累积补丁里的**上一阶段**模型改动引起（这些模型文件在本增量 delta 中未出现），不属增量 1 的数值变更。
* `npm run selfcheck`（L0 常数 4 / L1 守恒与解析解 46 / L2 场景契约 5 / L3 渲染公式 26 / L4 公式面板 6 / L5 路由 6 / L6 参数范围 7）全 PASS。

---

## 7. 判定

* **增量 1：PARTIAL。** 架构、能力表、积分器、契约边界、范围控制都经独立复算成立；但交付自带的 **golden 对拍在干净环境不可复现（105/123）**，导致 `precheck` 退出码 1、`count:check` 无法统计，"123/123 全等 + precheck 通过"的交付结论不成立。
* **能否进入自由实验台增量：可以启动设计与拆解，但不能把当前状态当作绿色基线合入。** 前置修复清单：
  1. 重抓 golden 基线（在交付/CI 同宿主）或改用显式逐点容差判据，并删除"哈希=5e-13 等效"的错误表述；
  2. 修 WP07 报告第 10 节复现步骤（不得先打 stage3 补丁）、更新 applycheck 统计、把"9 处 numerical"改为 7+1；
  3. 统一 113/114 口径（README 与能力表测试）；
  4. 补 `collision-inelastic` 的运行时（非默认参数）契约覆盖，或显式声明它不在 golden 覆盖范围；
  5. 在报告中写明"抛体 RK4 机器精度"以按时刻对齐为前提、`planned` 回退 14 格的数量。

---

## 8. NOT_TESTED 清单

| 未验证项 | 原因 |
| --- | --- |
| GitHub CI 与 Pages 生产预览、CI 内浏览器探针（`verify-playback-consistency` / `wp05-3d` / `wp06-ui`） | 本环境无远端 CI/部署权限，且本地 precheck 已红 |
| Playwright / VNC 真浏览器交互与视觉 | 无浏览器环境；本增量无 UI 改动（切换 API 尚无界面） |
| 3D 与组合实验台路径（`boris3d.ts` / `fields3d.ts` / `composition.ts`） | 明确不在增量 1 范围，未核验其数值 |
| 其它 OS/CPU/Node 大版本上的 golden 复现 | 仅在 Linux x86_64 + Node 26.0.0 / 26.7.0 上验证（二者逐字节相同） |
| `collision-inelastic` 运行时 `meta.solver` | 默认参数不触发；仅做静态核对（继承 `analytical`） |
| 性能回归（`meta.computationTime`） | 对拍刻意剔除时间戳，未做性能比较 |
| 交付 `evidence/` 目录内容真实性（除 golden 基线与 sha256 外） | `precheck.log` 自述 exit 0 与本次实测 exit 1 冲突，其余日志未逐条复核 |
| 增量 1 之上的增量 2 设计（自由实验台） | 超出本次验收范围 |

---

## 9. 复现命令

```bash
# 1) 干净基线 + 累积补丁
git clone <repo> inc1 && cd inc1 && git checkout fa8d487
git apply --check /path/wp07-inc1-cumulative.patch   # exit 0
git apply          /path/wp07-inc1-cumulative.patch
npm ci && npm run build:core

# 2) 门禁
npm run precheck                        # PRECHECK_EXIT=1（solver-golden-parity）

# 3) golden 漂移定位（本报告脚本）
node evidence/check-golden.cjs <engine-results.json>
# 4) 引擎逐位比较（base / stage3-fix / inc1 三棵树）
node evidence/run-engine.cjs <tree>/physics-core/dist/index.js out.json
node evidence/compare.cjs a.json b.json
# 5) 能力表 114×8
node evidence/cap-audit.cjs
# 6) 收敛阶与异常
node evidence/integrator-check.cjs && node evidence/integrator-check2.cjs
```
