# WP07 增量 2 报告 — Experiment Definition 契约 + 自由实验台力学最小闭环

> 仓库：`physical-modelvis`（PhysVis）
> 基线：`fa8d487 fix(optics): clarify demonstration timing and place labels at ray origins`
> 交付形态：**一个**相对 `fa8d487` 的累积补丁 `wp07-inc2-cumulative.patch`（含增量 1 + 增量 2 + 增量 1 的三处文档精度修正），在干净基线上只打这一个补丁即可复现（见第 8 节）
> 范围：**引擎与配置层**。本增量**不做 UI**（渲染层只产出与框架无关的图元）
> 规模口径沿用增量 1：引擎注册 **114** 个模型；123 个场景覆盖其中 113 个，`collision-inelastic` 已注册但当前无场景使用

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| `ExperimentDefinition` 契约 | 落地 9 个导出类型族，显式分离 Experiment / PhysicalModel / Config / Solver / SimulationResult / Playback / RenderingAdapter / MeasurementSystem / TeachingContent；见 [`EXPERIMENT-DEFINITION-CONTRACT.md`](./EXPERIMENT-DEFINITION-CONTRACT.md) |
| 自由实验台力学闭环 | 物体（质量/半径/初速）、重力、弹簧（胡克 + 轴向阻尼）、全局线性阻尼、地面（法向冲量 + 摩擦 + 恢复系数）、物体碰撞、约束（`pin` / `horizontal-guide`）、8 件测量工具全部落地 |
| 参数 JSON 保存/恢复 | `ConfigCodec`：稳定键序遍历 → `serialize`/`deserialize` 往返幂等，`hash` 为 16 位十六进制指纹；6 份示例配置见 [`experiment-examples/`](./experiment-examples)，schema 见 [`free-lab-config.schema.json`](./free-lab-config.schema.json) |
| 同一实验切换 solver | `analytical`（默认）/ `euler` / `rk4` 三档；其余 5 个算法族一律 `SolverUnavailableError` 并带具体理由 |
| 误差对比 API | `compareSolvers(config, { substeps })`：参考解**只能是**解析闭式解，不可用时直接抛错（拒绝自证）；输出逐点误差、误差排序、实测收敛阶 |
| 实测精度 | 弹簧振子：Euler 阶数 1.059→1.007，RK4 4.006→4.001；同档 RK4 比 Euler 好 **5.9×10⁵ 倍**（substeps=1） |
| 测试 | 新增 **45 例**（3 个文件）；引擎 1401 / 前端 2591 / 合计 **3992**，全过 |
| 123 个实验 | 未改一行模型与场景：能力表仍 114 条、`SimulationResult` 字段未动、golden 9 例对拍通过 |
| 门禁 | `npm run precheck` **退出码 0**（见第 7 节）；未删测试、未降阈值 |
| 与现有契约的冲突 | **无阻塞冲突**。为不改契约放弃了两件事，见第 6 节（不新增 `ModelType`、不做 UI） |

---

## 2. 交付物

| 交付物 | 路径 | 说明 |
| --- | --- | --- |
| 本报告 | `docs/wp07/WP07-INCREMENT2-REPORT.md` | — |
| 契约文档 | [`docs/wp07/EXPERIMENT-DEFINITION-CONTRACT.md`](./EXPERIMENT-DEFINITION-CONTRACT.md) | 八层职责/依赖方向/配置字段/解析分支/误差 API/扩展指南 |
| 配置 schema | [`docs/wp07/free-lab-config.schema.json`](./free-lab-config.schema.json) | 由 `FREE_LAB_CONFIG_CODEC.jsonSchema` 生成，测试锁定二者一致 |
| 配置示例 | [`docs/wp07/experiment-examples/`](./experiment-examples) | 自由落体 / 抛体 / 弹簧振子 / 阻尼振动 / 摩擦滑行 / 弹性碰撞（6 份，均被测试载入并求解） |
| 契约类型 | [`physics-core/src/experiment/types.ts`](../../physics-core/src/experiment/types.ts) | 456 行，含逐层"不做什么"与取舍理由 |
| 自由实验台实现 | [`physics-core/src/experiment/free-lab/`](../../physics-core/src/experiment/free-lab) | 12 个文件、约 3 100 行 |
| 通用向量积分器 | [`physics-core/src/solver/vector-integrator.ts`](../../physics-core/src/solver/vector-integrator.ts) | Euler / RK4 on `number[]`，与增量 1 的单体积分器交叉验证 |
| 误差对比 API | [`physics-core/src/experiment/compare.ts`](../../physics-core/src/experiment/compare.ts) | `compareSolvers` |
| 测试 | [`free-lab-analytic.test.ts`](../../physics-core/tests/accuracy/free-lab-analytic.test.ts)（9）、[`free-lab-solver-compare.test.ts`](../../physics-core/tests/accuracy/free-lab-solver-compare.test.ts)（9）、[`experiment-contract.test.ts`](../../physics-core/tests/unit/experiment-contract.test.ts)（27） | 45 例 |
| 证据生成器 | [`scripts/wp07-free-lab-evidence.mjs`](../../scripts/wp07-free-lab-evidence.mjs) | 产出 `free-lab-convergence.{json,md}` |

---

## 3. 契约设计

### 3.1 八层分离与四条硬边界

需求要求的 8 个关注点各自成为独立类型族（外加支撑"参数 JSON 往返"的 Config 层，共 9 个）。层间依赖是**单向**的：

```
ExperimentDefinition
  ├─ PhysicalModelDescriptor        （纯声明，无下游依赖）
  ├─ ConfigCodec                    → 只依赖 types/common + errors
  ├─ SolverBinding                  → 只依赖 ConfigCodec 输出 + ExperimentSimulation
  ├─ PlaybackDescriptor             → 只读 ExperimentSimulation + config
  ├─ RenderingAdapter               → 只读 config + ExperimentSimulation + PlaybackFrame
  ├─ MeasurementSystem              → 只读 config + ExperimentSimulation
  └─ TeachingContent                （纯数据）
```

四条硬边界（`experiment-contract.test.ts` 锁定）：

1. **Solver 不认识 Rendering** —— 换算法后画面仍可画；渲染只吃 `ExperimentSimulation`。
2. **Measurement 只读** —— 工具是 `(config, simulation, t) → 读数` 的纯函数；测试比对调用前后轨迹 JSON 逐字节相同。
3. **Playback 不积分** —— 回放只在既有轨迹上插值；`tick/seek` 返回新的不可变状态，同一调用序列在任何机器上重放一致。
4. **SimulationResult 层只读既有契约** —— `toSimulationResultParts` 只产出 `Pick<SimulationResult, 'trajectories' | 'charts'>` 与 `{ solver }`，**不**构造完整 `SimulationResult`。

### 3.2 关键取舍：为什么不做第 115 个模型

`SimulationResult.meta.model` 的类型是 `ModelType` —— 一个 114 个字面量的联合。让自由实验台产出 `SimulationResult`，就得往 `ModelType` 加值，进而：

- 能力表要求"每个 `ModelType` 有且仅有一条能力记录"，114 → 115 会波及增量 1 的全枚举测试与两份生成文档；
- golden 对拍按 123 个场景枚举，多出来的模型没有场景，会引入"登记了但对拍不到"的灰区。

因此自由实验台走**平行通道**（与 `physics/composition.ts` 的 3D 组合实验台同构）：不注册、不进能力表、不参与 golden 对拍；需要与既有渲染/图表通道对接时用 `toSimulationResultParts` 投影。代价是 `meta.model` 由调用方决定（本增量没有调用方，故留空）。

---

## 4. 自由实验台力学闭环

### 4.1 器材 → 方程

| 器材 | 参数 | 方程 / 处理 | 实现位置 |
| --- | --- | --- | --- |
| 物体 | 质量 `m`、半径 `r`、初始位置/速度 | `m·a = ΣF` | [`dynamics.ts`](../../physics-core/src/experiment/free-lab/dynamics.ts) |
| 重力 | 开关 + `g` | `a = (0, −g)` | 同上 |
| 弹簧 | `k`、原长 `L₀`、轴向阻尼 `b`、锚点 | `F = −(k(|r−A|−L₀) + b·v∥)·û` | 同上 |
| 全局阻尼 | 系数 `c` | `F = −c·v`（线性阻力） | 同上 |
| 地面 | 高度 `y`、摩擦 `μ`、恢复系数 `e` | 位置钳制 + 法向冲量 `−(1+e)m·v_n` + 摩擦冲量 `≤ μ·J_n` | [`numerical.ts`](../../physics-core/src/experiment/free-lab/numerical.ts) |
| 碰撞 | 恢复系数 `e` | 法向冲量 `j = −(1+e)v_rel,n/(1/m₁+1/m₂)`，等值反向 ⇒ 动量严格守恒 | 同上 |
| 约束 | `pin` / `horizontal-guide` | 每步投影（`pin` 冻结位置与速度，导轨冻结 `y` 与 `v_y`） | 同上 |
| 测量工具 | 8 件 | 位置/速率/秒表/弹簧测力计/支持力/摩擦/能量/动量 | [`measurement.ts`](../../physics-core/src/experiment/free-lab/measurement.ts) |

### 4.2 事件模型的三个刻意选择

1. **事件放在内部步边界**：分辨率 = `dt/substeps`，写进 `ExperimentEvent.resolution`（解析分支为 0）。加密子步会同时降低截断误差与事件误差 —— 这条性质在第 5 节实测里得到验证（也解释了摩擦滑行"四阶退化为一阶"）。
2. **摩擦冲量双上限**：`min(μJ_n, m|v_t|)`。既保证贴地滑行的等效减速度恰为 `μg`，又保证冲量不会过冲导致物体反向。
3. **约束力不进入力模型**：`pin`/导轨的反力不写进右端函数，而是每步投影 —— 否则 RK4 的中间级会在"半接触"状态下取到不存在的力。

### 4.3 解析分支（参考真值）

| 分支 | 适用配置 | 闭式解 |
| --- | --- | --- |
| `static` | 全部物体被 `pin` 固定 | 位置恒定 |
| `free-2d` | 单物体、不接触地面、无弹簧 | 水平匀速（阻尼时指数衰减）+ 竖直匀变速 |
| `axis-1d` | 单物体、单弹簧、运动在轴线上 | `m·s̈ = −k(s−L₀) − b·ṡ + m·a∥`，按 γ vs ω₀ 分无阻尼/欠阻尼/临界/过阻尼四支 |
| `friction-slide` | 单物体贴地滑行、无弹簧、无全局阻尼 | `a = −μg`，`t* = v₀/(μg)`，`s = v₀²/(2μg)` |
| `two-body-impulse` | 两体在水平导轨上一维碰撞（一端可为固定支座） | 匀速直线 + 瞬时冲量，碰撞时刻 `t* = gap/相对速度` |

前提不满足时返回可读理由（例："弹簧轴线不竖直且重力不为零：重力垂轴分量会让物体离开轴线（非线性）"），由上层抛 `SolverUnavailableError`。**不做"能算就算"的近似** —— 解析解一旦掺近似，作为参考真值的价值就没了。

---

## 5. 求解器切换与误差对比（实测）

生成命令：`node scripts/wp07-free-lab-evidence.mjs`（证据 `free-lab-convergence.json` / `free-lab-convergence.md`）。

### 5.1 弹簧振子（解析分支 `axis-1d`，ω = 2 rad/s）

| 算法 | substeps | 步长 h (s) | 最大位置误差 (m) | 实测阶 |
| --- | --- | --- | --- | --- |
| euler | 1 | 5.236e-2 | 3.570e-2 | — |
| euler | 2 | 2.618e-2 | 1.714e-2 | 1.059 |
| euler | 4 | 1.309e-2 | 8.395e-3 | 1.030 |
| euler | 8 | 6.545e-3 | 4.155e-3 | 1.015 |
| euler | 16 | 3.272e-3 | 2.067e-3 | 1.007 |
| rk4 | 1 | 5.236e-2 | 6.083e-8 | — |
| rk4 | 2 | 2.618e-2 | 3.786e-9 | 4.006 |
| rk4 | 4 | 1.309e-2 | 2.361e-10 | 4.003 |
| rk4 | 8 | 6.545e-3 | 1.474e-11 | 4.002 |
| rk4 | 16 | 3.272e-3 | 9.207e-13 | 4.001 |

### 5.2 阻尼振动（`axis-1d`，γ = 0.2 s⁻¹）

| 算法 | substeps=1 | 2 | 4 | 8 | 16 | 阶数区间 |
| --- | --- | --- | --- | --- | --- | --- |
| euler | 7.740e-3 | 3.779e-3 | 1.867e-3 | 9.279e-4 | 4.626e-4 | 1.035 → 1.004 |
| rk4 | 9.855e-10 | 6.154e-11 | 3.845e-12 | 2.398e-13 | 1.588e-14 | 4.001（末档 3.917，已触浮点底） |

### 5.3 抛体（`free-2d`，常加速度）

| 算法 | substeps=1 | 2 | 4 | 8 | 16 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| euler | 1.568e-1 | 7.840e-2 | 3.920e-2 | 1.960e-2 | 9.800e-3 | 阶数恒为 1.000 |
| rk4 | 1.602e-13 | 3.166e-13 | 7.712e-13 | 1.154e-12 | 3.178e-12 | 已在浮点底，误差随 substeps **不再**下降 |

**这是预期的**：常加速度下 RK4 的截断误差恒为零，剩下的只有浮点舍入，"阶数"因此没有意义（表中会看到负值）。测试对抛体只断言 `rk4 误差 < 1e-12 且 euler 误差 > 1e-3`，不断言阶数。

### 5.4 摩擦滑行（`friction-slide`）

| 算法 | substeps=1 | 2 | 4 | 8 | 16 | 阶数 |
| --- | --- | --- | --- | --- | --- | --- |
| euler | 2.001e-2 | 1.000e-2 | 5.001e-3 | 2.500e-3 | 1.250e-3 | 恒为 1.000 |
| rk4 | 2.001e-2 | 1.000e-2 | 5.001e-3 | 2.500e-3 | 1.250e-3 | 恒为 1.000 |

**重要发现（如实记录）**：带离散事件的配置里，四阶方法**退化为一阶**，且与 Euler 逐位相同。原因是连续段（恒定减速度）被两种方法都精确积分，误差完全来自"静止事件"被定位到内部步边界的时刻偏差 —— 该偏差正比于 `h`，与积分器阶数无关。这条性质决定了：

- 误差对比必须在**光滑配置**（弹簧振子）上验证阶数，不能拿碰撞/摩擦配置宣称"RK4 四阶"；
- 想提高事件精度只有两条路：加密 `substeps`，或做事件定位（求根）—— 后者属后续增量。

### 5.5 三条可证伪结论

| 结论 | 证据 |
| --- | --- |
| 同一配置切换算法后，误差排序稳定为 `rk4 ≪ euler` | `ranking = [rk4(1), euler(2)]`，各档 substeps 均成立 |
| Euler 一阶、RK4 四阶 | 光滑配置实测阶数 1.059→1.007 与 4.006→4.001 |
| 事件主导时阶数塌到一阶 | 摩擦滑行两种算法均 1.000（§5.4） |

---

## 6. 与现有契约的冲突分析

结论：**无阻塞冲突**，无需修改 `SimulationResult` / `ModelType` / 能力表 / 模型注册表。有两处**有意不做**：

| 冲突点 | 若强行做的代价 | 本增量处理 |
| --- | --- | --- |
| 让自由实验台产出完整 `SimulationResult` | 必须给 `ModelType` 加值 → 能力表 114→115、增量 1 的全枚举测试与两份生成文档同步改动、golden 场景数出现灰区 | 用 `toSimulationResultParts` 投影 `trajectories`/`charts`/`meta.solver`；`meta.model` 不伪造 |
| 把自由实验台直接接进工作台 UI | 需要新增场景注册、路由、渲染适配器与 3D 器材，超出"引擎与配置层"范围，且会拉长回归面 | 渲染层只产出 `RenderScene` 图元（`circle/line/polyline/arrow/text/marker`），Canvas/Three 适配留待后续增量 |

已知边界（写在契约文档 §7，均有测试或显式断言兜底）：无滚动/静摩擦阈值；三体及以上碰撞无解析解；未接入自适应步长/辛积分/Verlet/事件驱动；解析分支只支持单弹簧。

---

## 7. 验证

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 引擎构建 | `npm run build:core` | 通过（`tsc` 无错误、无 `any` 逃逸） |
| 引擎测试 | `npm run test:core` | **1401 / 141 文件全过**（基线 1356 / 138；新增 45 例 / 3 文件） |
| 前端测试 | `npm run test:viz` | **2591 / 144 文件全过**（与基线一致，未受影响） |
| 类型检查 | `npx tsc --noEmit -p physics-core/tsconfig.typecheck.json` | 通过（含测试文件） |
| lint / format | `npm run lint` / `npm run format:check` | 通过 |
| 测试数同步 | `npm run count:sync` | README 与 `docs/plan.md` 标记已回写为 1401 / 2591 / 3992 |
| 文档链接 | `npm run check:docs` | 通过（含本报告与契约文档的新链接） |
| 门禁 | `npm run precheck` | **退出码 0**（日志 `precheck.log`） |
| 补丁可复现 | 干净 `fa8d487` worktree 单次 `git apply` + `npm ci` + `build:core` + 3 个新测试文件 | 见 `patch-verify.log` |

引擎新增测试分布：

| 文件 | 例数 | 覆盖 |
| --- | --- | --- |
| `tests/accuracy/free-lab-analytic.test.ts` | 9 | 自由落体、抛体、简谐、阻尼衰减、摩擦滑行、弹性/非弹性碰撞、能量与动量守恒、解析不可用即抛错 |
| `tests/accuracy/free-lab-solver-compare.test.ts` | 9 | 误差排序、实测收敛阶、参考解独立性、未接入算法抛错、两套积分器同源、数值摩擦交叉验证、逐位可复现 |
| `tests/unit/experiment-contract.test.ts` | 27 | 八层齐备、配置往返/指纹/非法配置、示例 JSON 全部可跑、schema 单源、回放/渲染/测量/教学四层契约、既有契约未被破坏 |

需求 → 测试的覆盖对照：

| 需求条目 | 测试 |
| --- | --- |
| 八层契约、旁挂新增不推倒 123 实验 | `experiment-contract.test.ts`「八层分离」组（7 例） |
| 器材闭环（物体/质量/初速/重力/弹簧/阻尼/地面/摩擦/碰撞/约束/测量） | `free-lab-analytic.test.ts` 全部 9 例 + 契约测试的渲染/测量组 |
| JSON 保存/恢复、配置可复现 | 契约测试「配置层」组（7 例，含 6 份示例往返） |
| 同一实验切换 solver + 误差对比 API | `free-lab-solver-compare.test.ts` 全部 9 例 |
| 不适配算法抛 `SolverUnavailableError` | 两份测试各有一组（解析不可用 / 5 个未接入算法） |
| 不得用被测求解器自证预期值 | `compareSolvers` 只接受解析参考解；解析不可用时抛错（测试含"拒绝"字样断言） |

---

## 8. 复现步骤

```bash
# 1. 干净基线与补丁
git clone <repo> && cd physical-modelvis
git checkout fa8d487
git apply wp07-inc2-cumulative.patch      # 单次应用，不叠加 stage3/增量1 补丁

# 2. 依赖与引擎构建（前端消费 physics-core/dist）
npm ci
npm run build:core

# 3. 本增量测试
cd physics-core
npx vitest run tests/accuracy/free-lab-analytic.test.ts \
               tests/accuracy/free-lab-solver-compare.test.ts \
               tests/unit/experiment-contract.test.ts
cd ..

# 4. 误差对比证据（可重新生成）
node scripts/wp07-free-lab-evidence.mjs .scratch

# 5. 全量门禁
npm run precheck
```

---

## 9. 验证状态一览

| 项目 | 状态 |
| --- | --- |
| 引擎构建 / 类型检查 / lint / format | ✅ 通过 |
| 引擎测试 1401 / 前端测试 2591 / 合计 3992 | ✅ 全过 |
| `precheck` | ✅ 退出码 0 |
| 123 个实验 golden 对拍（9 例） | ✅ 通过（本增量未触碰模型与场景） |
| 能力表 114 条 / `SOLVER_KINDS` 8 个 | ✅ 未变 |
| 干净基线单次打补丁复现 | ✅ 见 `patch-verify.log` |
| GitHub CI / Pages 部署 | ⏳ 推送后由 CI 给出（本地无法替代） |
| UI 落地 | ❌ 本增量明确不做（见 §6） |

---

## 10. 后续增量建议

1. **接 UI**：用 `RenderingAdapter` 的图元驱动 Canvas 2D，把参数面板绑到 `PhysicalModelDescriptor.parameters`（含 `exclusiveMin` 的质量/刚度）。
2. **事件定位**：对触地/碰撞做步内求根，把事件误差从 `O(h)` 降到机器精度，届时"碰撞/摩擦配置下的四阶"才成立。
3. **辛积分接入**：`horizontal-guide` + 无阻尼配置本质是哈密顿系统，加 velocity-Verlet 后可与 RK4 做长期能量漂移对比（当前 `symplectic` 的禁用理由已为此留出位置）。
4. **多体碰撞**：目前三体及以上只能数值求解；若要解析对照，需要按"碰撞序列"分段并处理同时接触，工作量显著。
5. **静摩擦阈值**：贴地滑行停止后，若要演示"斜面不下滑"，需要引入最大静摩擦与切向力求解。
