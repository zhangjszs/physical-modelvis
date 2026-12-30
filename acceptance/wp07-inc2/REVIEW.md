# WP07 增量 2 独立复审报告

> 复审对象：`physical-modelvis` · WP07 增量 2（Experiment Definition 契约 + 自由实验台力学闭环）
> 基线：`fa8d487 fix(optics): clarify demonstration timing and place labels at ray origins`
> 复审形态：**只读**。业务代码零改动；所有独立复算脚本、变异测试均在仓库外的临时目录执行（`/tmp/audit`、`/tmp/mut`、`/tmp/base`）
> 复审日期：2026-12-30 ｜ 环境：Node **v22.23.4**、npm 10.9.9、Linux 5 核
> 证据目录：[evidence/](./evidence)

---

## 0. 结论

| 判定项 | 结论 |
| --- | --- |
| **增量 2 本体**（29 个新文件 + 4 个共享文件） | **PASS** |
| **交付物整体**（`wp07-inc2-cumulative.patch`，156 文件） | **PARTIAL** —— 契约与力学闭环成立，但补丁范围混入了非 WP07 改动，导致报告两处表述与交付物不符（见 §7） |
| **能否进入 UI 增量** | **可以，附 5 条前置条件**（见 §9） |
| 阻塞级缺陷 | 0 |
| 需修正项 | 2 中（D1、D5）、3 低（D2、D3、D4）、1 观察（D6） |

一句话：**"契约 + 自由实验台"这层东西是真的、可证伪、物理算得对**；问题集中在外围——一条硬边界没有可证伪测试、一句"逐位相同"不成立、以及"未改一行模型"在交付物层面不成立。

---

## 1. 验收环境与可复现步骤

```bash
git checkout fa8d487 && git checkout -b wp07-inc2-acceptance
sha256sum -c /home/trae/shared/stage4/wp07-inc2/sha256sums.txt     # 9/9 OK
git apply /home/trae/shared/stage4/wp07-inc2/wp07-inc2-cumulative.patch
npm ci && npm run build:core
```

- 补丁校验：`sha256sums.txt` 9 项全部 OK；`git apply --check` 干净通过（无 fuzz），落地 **156 文件 / +27917 / −2194**。
- 依赖与构建：`npm ci` 退出 0，`npm run build:core` 退出 0，`physics-core/dist/experiment/` 产物齐备。

### 1.1 补丁构成（重要，见 §7）

对 `wp07-inc1-fix/wp07-inc1-cumulative.patch` 做文件级比对（[scope-delta.txt](./evidence/scope-delta.txt)）：

| 口径 | 文件数 |
| --- | --- |
| 累积补丁总数 | 156 |
| 增量 1 已包含 | 127 |
| **增量 2 新增** | **29**（`experiment/**` 15、3 个测试、docs/wp07 9、1 个证据脚本） |
| 两版共有但内容再次变动 | 4（`README.md`、`docs/plan.md`、`errors/index.ts`、`index.ts`） |
| 增量 1 有而增量 2 没有（被删除的） | 0 |

也就是说：**增量 2 的差分是干净且可界定的（33 个文件）**，但**交付物本身是"增量 1 + 增量 2"的累积包**，其中 127 个文件属于增量 1 及其夹带的其它工作。

---

## 2. 契约核验（请求项 1）

### 2.1 九个类型族确实分离

[types.ts](file:///workspace/physical-modelvis-1humw2ps/physics-core/src/experiment/types.ts) 共 30 个导出声明，按 9 个关注点分组，**没有任何"万能类型"**：Experiment(`ExperimentDefinition`/`ExperimentMeta`)、PhysicalModel(`PhysicalModelDescriptor`)、Config(`ConfigCodec`)、Solver(`SolverBinding`/`SolverAvailability`/`SolverRunRequest`)、SimulationResult(`ExperimentSimulation`+轨迹/事件/诊断)、Playback(`PlaybackDescriptor`/`PlaybackController`/`PlaybackState`/`PlaybackFrame`)、Rendering(`RenderingAdapter`/`RenderScene`/`RenderPrimitive`/`RenderStyle`)、Measurement(`MeasurementSystem`/`MeasurementTool`/`MeasurementContext`/`MeasurementValue`)、Teaching(`TeachingContent`)。

装配处在 [definition.ts](file:///workspace/physical-modelvis-1humw2ps/physics-core/src/experiment/free-lab/definition.ts)，八层 + Config 由 `FREE_LAB_DEFINITION` 一次性绑定；契约测试锁定 `Object.keys(...).sort()` 恰为这 10 个键（[experiment-contract.test.ts#L79-L96](file:///workspace/physical-modelvis-1humw2ps/physics-core/tests/unit/experiment-contract.test.ts#L79-L96)），少一层或多一层都会红。

### 2.2 层间单向依赖（我按 import 图逐文件核验，不采信文档）

`src/experiment/**` 的全部 import 只有 4 类来源：`types/common`、`types/result`、`types/solver`、`errors/index`、`units/constants`，以及**本目录内部**的 `config → dynamics → sampling → analytical/numerical → simulation → {playback, rendering, measurement}`。关键点：

| 检查 | 结果 |
| --- | --- |
| `types.ts` 是否只 `import type` | 是，三条全是 `import type`（纯类型，无运行期依赖） |
| `rendering.ts` 是否 import 求解器/积分器 | **否**，只 import `config` + `simulation.sampleBodiesAt` |
| `measurement.ts` 是否 import 求解器 | **否**，只 import `dynamics` 的纯计算函数 + `sampleBodiesAt` |
| `playback.ts` 是否 import 积分器 | **否**，只 import `sampleBodiesAt` |
| 是否反向 import（下层依赖上层） | 无 |
| 是否依赖模型注册表 `models/index` | 无（grep 结果仅注释里出现该词） |

结构上单向依赖成立。

### 2.3 四条硬边界：测试存在，但**只有三条能证伪**（D2）

文档 [EXPERIMENT-DEFINITION-CONTRACT.md#L47-L52](file:///workspace/physical-modelvis-1humw2ps/docs/wp07/EXPERIMENT-DEFINITION-CONTRACT.md#L47-L52) 声称"四条硬边界（都有测试锁定）"。我用**变异测试**验证这句话：在仓库副本 `/tmp/mut` 里逐个故意破坏边界，只跑 `experiment-contract.test.ts`（27 例），看是否真会红。

| 变异 | 破坏的边界 | 应失败的断言 | 实测 |
| --- | --- | --- | --- |
| M1 `measure()` 向 `simulation.tracks[0].points` push 一个点 | Measurement 只读 | `measure 不修改仿真结果` | **红（1 failed）** ✅ 可证伪 |
| M2 `frame()` 改为调用 `solveFreeLabNumerical` 自算（第二真源） | Playback 不积分 | `frame 与轨迹插值一致`、`按回放帧渲染时物体位置跟随时间轴` | **红（2 failed）** ✅ 可证伪 |
| M3 `buildScene()` 开头加 `if (simulation.meta.solver !== 'analytical') throw` | Solver 不认识 Rendering（"换算法后画面仍可画"） | 应有一条"数值解也能出图"的断言 | **全绿（27 passed）** ❌ **不可证伪** |
| M4 `toSimulationResultParts` 里补 `meta.model` | SimulationResult 只投影 | `不伪造 meta.model`（`Object.keys(parts.meta)` 恰为 `['solver']`） | **红（1 failed）** ✅ 可证伪 |
| M5 对照：把 `verlet` 塞进 `FREE_LAB_SOLVER_KINDS` | —（证明测试真的在跑） | `只接入 analytical/euler/rk4` | **红（1 failed）** ✅ |

日志：[mutation-m1.log](./evidence/mutation-m1.log) … [mutation-m5.log](./evidence/mutation-m5.log)，恢复后基线回到 27 passed（[mutation-m6.log](./evidence/mutation-m6.log)）。

根因：仓库里只有 `experiment-contract.test.ts` 用到自由实验台的 `buildScene`（grep 全仓确认），而该文件里所有 `buildScene` 调用的 `simulation` 都来自**默认解析解**。所以"换 solver 后渲染仍可用"这条边界实际处于**未被覆盖**状态。这不是代码缺陷（结构上 rendering 确实不依赖 solver），但"都有测试锁定"的说法不成立。

### 2.4 没有把自由实验台塞进 `ModelType`

| 检查 | 结果 |
| --- | --- |
| `ModelType` 成员数 | **114**（`types/problem.ts`，未被补丁改动） |
| `listModels().length` / `CAPABILITIES.length` | **114 / 114** |
| `SOLVER_KINDS.length` | 8 |
| `free-lab-mechanics` 是否在注册表/能力表 | **否**（契约测试用字符串集合比对，未用双重断言） |
| `types/result.ts`（`SimulationResult`）是否被改 | **否**（`git diff` 为空） |
| 投影产物 | `SimulationResultParts.meta` 只有 `{solver}`，注释明写"不伪造 `meta.model`"（[simulation.ts#L397-L405](file:///workspace/physical-modelvis-1humw2ps/physics-core/src/experiment/free-lab/simulation.ts#L397-L405)） |

能力表零污染，符合 AGENTS 的"每 `ModelType` 唯一能力记录"约束。

---

## 3. 力学闭环（请求项 2）

**方法**：全部预期值由我另行手写的闭式公式给出（参数取与仓库测试**不同**的值，避免"同 fixture 对答案"）。脚本 `/tmp/audit/audit.mjs`（57 项）与 `/tmp/audit/audit2.mjs`（11 项），输出：[independent-audit.json](./evidence/independent-audit.json)、[independent-audit2.txt](./evidence/independent-audit2.txt)。

| 场景 | 独立参考 | 实测偏差 | 结论 |
| --- | --- | --- | --- |
| 自由落体（g=9.81, y₀=45, m=3） | `y=y₀−½gt²`、`v=−gt` | 逐点 `0.0e+0`（完全一致） | PASS |
| 自由落体能量 | `E=mgy₀=1324.35 J` | 漂移 `2.3e-13 J` | PASS |
| 抛体（vx=12, vy=15, g=9.81） | `x=vx·t`、`y=vy·t−½gt²` | 逐点 `0.0e+0` | PASS |
| 弹簧简谐（k=8, m=0.5, L₀=0.4, x₀=0.7 ⇒ ω=4, T=π/2） | `x=L₀+A·cos(ωt)` | 逐点 `0.0e+0`；`x(T)=0.7`、`x(T/2)=0.1` | PASS |
| 简谐能量 | `½kA²=0.36 J` | 漂移 `2.2e-16 J` | PASS |
| 阻尼振动·欠阻尼（b=0.8, γ=0.8） | `e^{−γt}[u₀cos ω_d t + (γu₀/ω_d)sin ω_d t]` | `0.0e+0`；峰值比 0.277322728 vs 理论 0.277329256（离散采样，见下） | PASS |
| 阻尼振动·**临界**（γ=ω₀=4） | `(u₀+Bt)e^{−γt}` | `0.0e+0` | PASS（仓库测试未覆盖此支） |
| 阻尼振动·**过阻尼**（γ=12） | `a·e^{r₁t}+b·e^{r₂t}` | `1.1e-16 m` | PASS（仓库测试未覆盖此支） |
| 阻尼能量 | 单调不增 | 三支均满足 | PASS |
| 摩擦滑行（μ=0.3, g=9.8, v₀=5） | `a=μg=2.94`、`t*=1.70068`、`s=4.25170` | `t*`、`s` 逐位一致；逐点闭式 `0.0e+0` | PASS |
| 摩擦滑行（数值 euler/rk4） | 同上 | 停止距离 4.257953（+0.147%）；减速度 `2.940000000` | PASS |
| 非弹性碰撞（m₁=3,v=4;m₂=1;e=0.6） | `v₁′=2.4`、`v₂′=4.8`、`Δt=0.45`、`ΔE=½μ(1−e²)v²=3.84 J` | 全部 `≤1e-12` | PASS |
| 完全弹性碰撞（m₁=1,m₂=3,v=4） | `v₁′=−2`、`v₂′=2`、`E=8 J` | 全部一致 | PASS |
| 碰撞动量 | `p=12 → 12` | 一致 | PASS |
| 与钉死支座碰撞 | `v′=−e·v=−3`，支座不动 | 一致 | PASS |
| 非共线两体碰撞（Δy=0.1） | 接触间距 `√((r₁+r₂)²−Δy²)=0.173205`，`t*=0.206699` | 实测 0.20669872981077808 | PASS |
| 竖直弹簧+重力（k=200,m=2,g=9.8） | 平衡位置 `L₀−mg/k=0.402`，绕平衡简谐 | `0.0e+0`；能量漂移 `5.3e-15 J` | PASS |
| 线性阻尼终端速度（m=2,c=0.5） | `v_t=mg/c=39.2` | 解析 39.199988（`e^{−15}=3e-7` 尚未收敛，符合指数解）；RK4 同值 | PASS |
| `pin` 静态分支 | 位置不变、速度归零 | 一致 | PASS |
| 8 件测量工具（t=0，弹簧+重力+地面） | 手算 `F=kΔ=2 N`、`Ep=½kΔ²+mgh=6.08 J`、`Ek=2.25`、`E=8.33`、`p=3`、`N=mg=19.6`、`f=−μN=−4.9` | 读数全部吻合（弹簧力 `1.9999999999999996`） | PASS |

**最终 57 项中 55 PASS，2 项 FAIL 即 D1（"逐位相同"不成立）与 D4（未知字段注入未发现）**，两项都是"声明/口径"问题，不涉及物理数值错误。另有两处是**我的判据自纠**，在定稿前已修正：① 欠阻尼峰值比按 1e-9 判定过严，离散采样误差 2.4e-5，加密到 4000 点后单调收敛到理论值；② 我最初给了一个振幅跨越弹簧锚点的非法竖直弹簧配置，引擎按"轴向单位矢量翻转"正确拒绝（`SolverUnavailableError`），换参后 PASS。

**观察（D6）**：`e=1` 弹性弹跳在 10 s 内能量**增加** 1.2%（RK4, substeps=4）/ 2.1%（Euler）。根因是"位置钳制 + 冲量"的事件模型每步把物体上抬 `v·h` 而不扣对应动能，注入量随 `substeps` 单调下降（0.965 → 0.015 J，substeps 1→32）。**诊断层如实上报**：`conserved=false` 且附 warning（"非耗散配置下机械能漂移…提高 substeps 可减小"），未掩盖。属于已知事件模型特性，不阻塞，但 UI 增量若默认展示"弹跳能量守恒"，需默认 `substeps≥4` 或在图上标注。

---

## 4. JSON 保存/恢复（请求项 3）

| 判据 | 实测 | 结论 |
| --- | --- | --- |
| 往返幂等 | `serialize(deserialize(t)) === t` 逐字节（627 字符配置） | PASS |
| 键序无关 | 深逆序重排后的 JSON → 规范文本与指纹均相同 | PASS |
| 指纹格式/稳定性 | 16 位十六进制（如 `4e495d1602a0ca92`）；往返不变 | PASS |
| 跨进程可复现 | 两次独立 `node` 进程输出（指纹 + 规范文本 + 全部轨迹 + 全部图表）**逐字节相同**（sha256 前缀 `8e160c51…`） | PASS |
| 逐位可复现（同 timestamp） | 同配置两次 `runFreeLab(rk4, substeps=4)` 轨迹 JSON 逐字节相同 | PASS |
| `meta.configHash` 与指纹一致 | 一致 | PASS |
| 篡改已建模字段 | 改 `mass` → 指纹 `0e66361f…` → `871f68d3…` | PASS（可识别） |
| 篡改结构与物理值 | `mass=-2` → `ExperimentConfigError`（`bodies[0].mass`）；`schemaVersion=7` → 显式拒绝；"重力开但 g=0" → 跨字段拒绝 | PASS |
| **注入未知字段**（`bodies[0].massHack`、顶层 `injected`） | 指纹**不变**、`validate` 返回 `valid: true`（[W-CONFIG]，静默丢弃） | **未发现（D4）** |
| 示例 JSON | 6 份全部可载入、可求解，指纹与 `meta.configHash` 一致，再序列化稳定 | PASS |

**D4 的准确定位**：`hash` 是**指纹（FNV-1a）不是签名**，也没有"载入时比对期望指纹"的 API，因此它**无法"拒绝"任何篡改**——只能让"内容变化"变得可发现。当前实现里，"内容变化"对**已建模字段**成立；对**未知字段**不成立（`normalize` 静默丢弃，键序稳定后指纹自然不变）。要么在文档里把口径从"拒绝"降为"可发现"，要么在 `normalize` 里对未知键报 `issue`（会破坏"向前兼容"取舍，需明确决策）。

---

## 5. Solver 切换（请求项 4）

### 5.1 阶数（光滑配置：弹簧振子）

| 配置 | Euler 实测阶 | RK4 实测阶 | 同档误差比 |
| --- | --- | --- | --- |
| 测试 fixture（π s / 60 采样） | 1.1152 → 1.0148 | 4.0127 → 4.0017 | 7.88×10⁴（substeps=1） |
| 文档示例（`spring-oscillator.json`，π s / 120 采样） | 1.059 → 1.007 | 4.006 → 4.001 | **5.87×10⁵**（substeps=1） |

报告 §1"1.059→1.007 / 4.006→4.001 / 5.9×10⁵ 倍"我用交付的证据脚本 `scripts/wp07-free-lab-evidence.mjs` 复跑，**逐项复现**（[free-lab-convergence.md](./evidence/free-lab-convergence.md)），数字表述准确。Euler 一阶、RK4 四阶在光滑配置上**成立**。

参考解独立性：`compareSolvers` 只接受解析闭式解，不可用时抛 `SolverUnavailableError` 且理由含"拒绝用被测数值解自证误差"（三体配置实测抛错）。解析分支只消费 `springsOf/dragCoefficient/gravityAcceleration` 常量，**不共享右端函数**，自证风险已被掐断。

### 5.2 "摩擦滑行 RK4 退化为一阶且与 Euler 逐位相同"

| 分句 | 是否成立 | 证据 |
| --- | --- | --- |
| 退化为一阶 | **成立**：Euler/RK4 实测阶均恒为 `1.0000`，误差序列 2.001e-2 / 1.000e-2 / 5.001e-3 … 两端一致 | [free-lab-convergence.md](./evidence/free-lab-convergence.md) §摩擦滑行 |
| 与 Euler **逐位**相同 | **不成立**：从第 2 个采样点起 `Object.is` 比较即出现 1 ulp 差异（`x=0.099706` vs `0.09970600000000002`，相对差 2e-16），源于 RK4 的 `y + (h/6)(k₁+2k₂+2k₃+k₄)` 与 Euler 的 `y + h·k₁` 舍入路径不同（[vector-integrator.ts#L35-L48](file:///workspace/physical-modelvis-1humw2ps/physics-core/src/solver/vector-integrator.ts#L35-L48)） | audit.mjs 第 8 节 |
| 是否在文档中说明 | **在报告里说了，但用词过头**（[WP07-INCREMENT2-REPORT.md#L157](file:///workspace/physical-modelvis-1humw2ps/docs/wp07/WP07-INCREMENT2-REPORT.md#L157) "且与 Euler 逐位相同"）；**契约文档没提**（`EXPERIMENT-DEFINITION-CONTRACT.md` 全文无"退化/一阶"说明） | 见 D1 |

**D1（中）**：正确表述应是"**数值上等同（差异 ≤1 ulp），实测阶同为 1.000，误差序列在 4 位有效数字内一致**"。物理含义不变，但"逐位相同"是可被一行代码证伪的强声明，且这条性质**没有任何测试锁定**（D3：`free-lab-solver-compare.test.ts` 摩擦滑行只断言"停止距离 <1%"，[#L191-L213](file:///workspace/physical-modelvis-1humw2ps/physics-core/tests/accuracy/free-lab-solver-compare.test.ts#L191-L213)）。

### 5.3 不适配算法

`boris / symplectic / verlet / adaptive / discrete-event` 五个算法族一律 `SolverUnavailableError`（`code=SOLVER_UNAVAILABLE`），`details.reason` 均为**物理/适用条件**而非"没实现"（最长 40+ 字，例："本实验台不含带电粒子与电磁场，Boris 的半步 kick-rotate-kick 没有作用对象"）。`substeps: 0` / 非递增列表 → `RangeError`。全部 PASS。

---

## 6. 回归（请求项 5）

| 判据 | 实测 | 结论 |
| --- | --- | --- |
| 123 场景 golden | **增量 2 树**用 `wp07-solver-golden.mts --check` → "基线可复现：123 个场景一致"；vitest 对拍同样通过 | PASS（增量 2 差分零漂移） |
| golden 基线自身是否被增量 2 改写 | 否（fixture 在增量 1 已存在，增量 2 两版补丁间无变化） | PASS |
| 能力表 114 条 | `CAPABILITIES.length=114`、`listModels()=114`、`SOLVER_KINDS=8` | PASS |
| `SimulationResult` 字段 | `types/result.ts` 未被补丁触及；`meta.solver` 仍二元标签 | PASS |
| 测试总数 | core **1401**（141 文件）+ viz **2591**（144 文件）= **3992**，与 README/plan.md 的 `<!-- test-count -->` 一致 | PASS |
| `precheck` | **退出码 0**：typecheck / lint / format / check:docs / sweep:test / 全量测试 / test:bridge / count:check / build:viz / check:bundle / check:publish / selfcheck(11 层 11 PASS) 全过（[precheck.log](./evidence/precheck.log)） | PASS |
| 无 skip/only/todo | 对补丁新增行 + 33 个新测试文件全量扫描：**0 处** | PASS |
| 无删断言 | 被改的 6 个测试文件 `expect(` 由 235 → 262（**净增 27**）；4 个文件有行级删除，均为"把 1 条合并断言拆成 2–6 条"或断言对象改名，逐条核过，**没有净删除** | PASS |
| 无放宽阈值 | 删除的 `toBeLessThan/GreaterThan` 仅出现在 `m11-wave2-physics.test.ts`（薄片几何重画，4 条 → 4 条，量级相当），其余为标签拆分与播放帧上限（50 ms）带来的**预期值更新**，均有就地注释 | PASS（附注：属行为变更，见 D5） |
| 新增 45 例 | contract 27 + analytic 9 + solver-compare 9 = 45，实测通过 | PASS |

---

## 7. 范围与声明准确性（D5，中）

用 **pristine `fa8d487` worktree**（`/tmp/base`，独立 `build:core`）跑同一份 golden 脚本 `--capture`，再与交付 fixture 逐场景逐采样点比对：

| 场景 | 最大相对偏差 | 涉及模型 | 基线容差 |
| --- | --- | --- | --- |
| `force-composition` | **1.71（171%）** | `force-composition.ts`（+61/−…） | 1.3e-12 |
| `photoresistor` | **1.00（100%）** | `photoresistor.ts` | 1e-12 |
| `bulb-vi` | **9.86e-2** | `circuit.ts` | 1e-12 |
| `circuit` | **7.69e-2** | `circuit.ts` | 1e-12 |
| `sound-waveform` | 仅灵敏度元数据 `amp.param` 2e-16→4e-16，数值一致 | `sound-waveform.ts` | — |

同时 `--check` 在**增量 1 树**与**增量 2 树**上都是"123 个场景一致"。结论链条很清晰：

1. 这 4 个场景的数值变化**不是增量 2 引入的**（增量 2 差分不碰任何模型/场景）；
2. 它们由累积补丁里夹带的 4 个模型**修复**引入（代码注释写明动机：力合成扫描锚定、灯泡工作点内阻重复计入、光敏时间轴误把照度当秒、声波灵敏度）；
3. golden 基线是在**改后树**上重抓的，因此"golden 对拍通过"只能证明"与重抓点一致"，**不能再作为"行为未变"的证据**；
4. 但报告 §1 写的是"123 个实验：**未改一行模型与场景**"（[#L22](file:///workspace/physical-modelvis-1humw2ps/docs/wp07/WP07-INCREMENT2-REPORT.md#L22)）——对增量 2 差分成立，对**交付物**不成立。

同时，累积补丁还改动了 **65 个既有文件**（`visualization` 51、`physics-core` 8、`docs` 2、`scripts` 2、`.github/ci.yml` 1、`README.md` 1），涉及 `boardKit/boardLayout/chartAxes/analysis*/playbackPlan/webglCapability/stageInteraction` 等与 WP07 无关的工作项（含 `vite.config.ts`、CI 配置），均不在本增量的描述范围内。

**影响**：不影响增量 2 的物理与契约结论，但使"这个补丁能安全合入 main"的判断缺少依据——4 个模型的行为变更需要独立的验收（本次**未做**，见 §10）。**建议**：增量 2 单独出一个只含 33 个文件的补丁；或把夹带改动单列清单并在报告中声明。

---

## 8. 缺陷与风险清单

| 编号 | 级别 | 标题 | 复现 | 期望 |
| --- | --- | --- | --- | --- |
| D1 | 中 | "RK4 与 Euler 逐位相同"不成立（1 ulp） | `/tmp/audit/audit.mjs` §8 | 改为"数值等同（≤1 ulp）、阶同为 1.000"，或在契约文档 §3.3 补一句"事件主导配置下阶数退化" |
| D2 | 中 | 硬边界 1（换算法后仍可画）无可证伪测试 | 变异 M3：[mutation-m3.log](./evidence/mutation-m3.log) 全绿 | 加一条：对同一配置用 `euler/rk4` 的 `ExperimentSimulation` 调 `buildScene`，断言图元有限且物体位置跟随轨迹 |
| D3 | 低 | 摩擦滑行"退化"无测试锁定 | `free-lab-solver-compare.test.ts` 只断言停止距离 <1% | 加断言：`rk4` 与 `euler` 误差序列差 <1e-12、`observedOrder` 均 <1.05 |
| D4 | 低 | 未知字段注入既不报错也不改指纹 | audit.mjs §10"未知字段" | 明确口径（"可发现"≠"可拒绝"），或对未知键报 issue |
| D5 | 中 | 累积补丁范围混杂 + "未改一行模型"在交付物层面不成立 + 4 个场景数值改变且 golden 已重抓 | `/tmp/audit/golden-diff.mjs`，[scope-delta.txt](./evidence/scope-delta.txt) | 拆分补丁或单列夹带清单；4 个模型修复各自给出验收证据 |
| D6 | 观察 | `e=1` 弹跳每步能量注入（10 s +1.2%@substeps=4），诊断如实报警 | audit2.mjs（f） | UI 增量注意默认 `substeps` 与"能量守恒"教学表述 |

无 P0/阻塞项；无安全、无数据损坏、无既有 123 场景在**增量 2 差分内**的行为变化。

---

## 9. 能否进入 UI 增量

**可以。** 结论依据：契约分层与单向依赖成立（§2）、力学闭环独立复算全过（§3）、JSON 可复现且跨进程逐字节一致（§4）、算法切换与拒绝语义正确（§5）、precheck 绿（§6）。UI 增量消费的是 `FREE_LAB_DEFINITION`（rendering/playback/measurement 三层已可用且纯函数化），不存在"先修引擎才能画界面"的阻塞。

**前置条件（建议随 UI 增量一并处理，均非阻塞）**：

1. 补 D2 的"数值解也能渲染"断言——否则 UI 一旦接上算法切换，这条边界没网；
2. 修正 D1 表述，并在契约文档 §3.3 记录"事件主导配置阶数退化"；
3. 补 D3 的算法等价断言（防未来有人"优化"事件处理把退化变成不退化而无人察觉）；
4. 明确 D4 的口径（学生保存/分享配置时，未知字段是容忍还是报错）；
5. UI 若展示弹跳/碰撞能量，处理 D6（默认 `substeps` 或图上标注），并把"能量不守恒"的 warning 呈现成教学提示。

---

## 10. NOT_TESTED（本次未验证，不代表通过）

| # | 未测项 | 原因 |
| --- | --- | --- |
| 1 | 浏览器 / Playwright / UI 渲染 | 本增量无 UI；未启前端 |
| 2 | `scripts/verify-*.cjs` 冒烟（3D / render / guidance / ocr / playback-consistency） | 未在本次范围内执行（precheck 不含这些脚本） |
| 3 | GitHub CI 实际结果、Pages 生产预览探针 | 无远端权限，仅本地 precheck |
| 4 | Node 26 / 24 与 22 的跨版本逐位一致性 | 本机只有 v22.23.4；增量 1 附有 node22/24/26 证据，未复跑 |
| 5 | 3D 与组合实验台、123 场景的 3D rig 路径 | 与增量 2 无关 |
| 6 | 三体及以上碰撞数值解的正确性 | 无独立闭式参考，仅确认"解析分支正确拒绝、数值分支可跑" |
| 7 | 静摩擦滞回、滚动、非质点刚体 | 实现明示不做（契约 §7.2） |
| 8 | 弹簧越过锚点后的数值路径物理正确性 | 解析分支会拒绝；数值分支未构造独立参考 |
| 9 | 性能与长时长稳定性（>60 s、大批量采样） | 仅做 10 s 弹跳抽查 |
| 10 | 累积补丁夹带的 4 个模型修复（力合成/电路/光敏/声波）的物理正确性 | 只确认"数值相对 fa8d487 改变"，未独立复核修复本身（D5） |
| 11 | 8 件测量工具在**运动过程**（非 t=0）的逐帧读数 | 仅 t=0 与静止/滑行两态独立复算 |

---

## 11. 证据索引

| 文件 | 内容 |
| --- | --- |
| [core-tests.log](./evidence/core-tests.log) | 引擎 141 文件 / 1401 例通过 |
| [viz-tests.log](./evidence/viz-tests.log) | 前端 144 文件 / 2591 例通过 |
| [precheck.log](./evidence/precheck.log) | 全门禁，`EXIT=0`，selfcheck 11/11 |
| [independent-audit.json](./evidence/independent-audit.json) | 57 项独立复算（55 PASS；2 项 FAIL 即 D1、D4），脚本见 [scripts/audit.mjs](./scripts/audit.mjs) |
| [independent-audit2.txt](./evidence/independent-audit2.txt) | 边界情形 11 项（钉死支座碰撞、非共线碰撞几何、终端速度、弹跳能量、pin 静态），脚本见 [scripts/audit2.mjs](./scripts/audit2.mjs) |
| [free-lab-convergence.md](./evidence/free-lab-convergence.md) / [.json](./evidence/free-lab-convergence.json) | 交付脚本复跑出的收敛阶表（与报告数字一致） |
| [mutation-m0..m6.log](./evidence) | 四条硬边界 + 对照的变异测试（M3 未被发现），脚本见 [scripts/mutate-boundaries.sh](./scripts/mutate-boundaries.sh) |
| [scope-delta.txt](./evidence/scope-delta.txt) | 增量 2 差分文件清单 + 4 个被改模型 |
| [expected-diff.txt](./evidence/expected-diff.txt) | pristine `fa8d487` 与交付 fixture 的 golden 偏差（D5） |

> 复现提示：`scripts/*.mjs` 只读消费 `physics-core/dist`，可直接 `node acceptance/wp07-inc2/scripts/audit.mjs` 复跑；`mutate-boundaries.sh` 需在仓库副本（非工作区）内执行，脚本头部假定路径为 `/tmp/mut/physics-core`。

> 说明：`acceptance/` 为本次复审新增的未跟踪目录，不含任何业务代码改动（`git status` 仅显示该目录）。
