# Experiment Definition 契约（WP07 增量 2）

> 代码真源：[`physics-core/src/experiment/types.ts`](../../physics-core/src/experiment/types.ts)
> 配置 schema：[`free-lab-config.schema.json`](./free-lab-config.schema.json)（由 `FREE_LAB_CONFIG_CODEC.jsonSchema` 生成，测试锁定二者一致）
> 示例配置：[`experiment-examples/`](./experiment-examples)
> 参考实现：自由实验台（[`physics-core/src/experiment/free-lab/`](../../physics-core/src/experiment/free-lab)）

本契约解决一个问题：**"实验"目前被压在一个模型类 + 一个场景对象里**，模型类同时承担参数解析、公式求值、图表、教学文案。一旦要让学生自己搭器材（自由实验台）、自己选算法（求解器切换），这些关注点必须拆开，否则每加一种器材就要改模型注册表与场景路由。

拆法是**旁挂新增**：

- 不改 `SimulationResult`、`ModelType`、能力表、模型注册表 —— 现有 123 个实验与 114 条能力记录一行不动；
- 新层放在 `physics-core/src/experiment/`，与既有 `physics/composition.ts`（3D 组合实验台）同构：**不是第 115 个模型，而是一条平行通道**。

---

## 1. 八层总览

| # | 层 | 类型（单一真源） | 职责 | 明确不做 |
| --- | --- | --- | --- | --- |
| 1 | Experiment | `ExperimentDefinition<C>` / `ExperimentMeta` | 把八层绑成一个可寻址、可版本化、可存档的实验 | 不含物理公式 |
| 2 | PhysicalModel | `PhysicalModelDescriptor` | 声明状态量、自由度、参数范围、不变量 | 不执行求解 |
| 3 | Config | `ConfigCodec<C>` | 参数 JSON 保存/恢复、校验、指纹 | 不碰数值 |
| 4 | Solver | `SolverBinding<C>` | 算法可用性判定、求解、**独立**参考解 | 不碰渲染 |
| 5 | SimulationResult | `ExperimentSimulation` | 逐体轨迹、图表、事件、守恒量诊断 | 不改 `SimulationResult` 契约 |
| 6 | Playback | `PlaybackDescriptor<C>` / `PlaybackController` | 时间轴推进与取帧（纯逻辑） | 不积分、不绘制 |
| 7 | RenderingAdapter | `RenderingAdapter<C>` / `RenderScene` | 配置 + 结果 → 与框架无关的图元 | 不含 React / Canvas / Three |
| 8 | MeasurementSystem | `MeasurementSystem<C>` / `MeasurementTool` | 测量工具与读数 | 不改写轨迹 |
| 9 | TeachingContent | `TeachingContent` | 目标 / 结论 / 易错点 / 追问 / 检查点 | 不参与计算 |

（需求里的八项对应表格第 1、2、4、5、6、7、8、9 行。第 3 行 Config 是本增量新增的支撑层 —— "参数可 JSON 保存/恢复"需要独立的编解码层，否则序列化逻辑会散进求解器与渲染层。）

### 1.1 依赖方向（谁只能 import 谁）

```
ExperimentDefinition
  ├─ PhysicalModelDescriptor   (types.ts 内部，无下游依赖)
  ├─ ConfigCodec               → 只依赖 types/common（ValidationResult）与 errors
  ├─ SolverBinding             → 只依赖 ConfigCodec 的输出类型 + SimulationResult 层
  │     └─ ExperimentSimulation → 只依赖 types/result（TrajectoryPoint / ChartSeries 结构）
  ├─ PlaybackDescriptor        → 只读 ExperimentSimulation + ConfigCodec 输出
  ├─ RenderingAdapter          → 只读 ConfigCodec 输出 + ExperimentSimulation + PlaybackFrame
  ├─ MeasurementSystem         → 只读 ConfigCodec 输出 + ExperimentSimulation
  └─ TeachingContent           → 无依赖（纯数据）
```

四条硬边界（都有测试锁定）：

1. **Solver 不知道 Rendering**：换算法后画面必须仍可画，所以渲染只吃 `ExperimentSimulation` —— 这也是"切换算法后图表仍然可信"的结构性保证。
2. **Measurement 只读**：测量工具是 `(config, simulation, t) → 读数` 的纯函数，不允许回写轨迹，否则"读数与轨迹打架"无法在类型层排除。
3. **Playback 不积分**：回放只在已有轨迹上插值；重算必须显式走 `solver.solve`，避免"拖时间轴把物理也拖变了"。
4. **SimulationResult 层只读既有契约**：不新增 `ModelType`、不改 `meta.solver` 的二元标签语义。

---

## 2. Config 层：JSON 保存 / 恢复 / 指纹

### 2.1 结构版本

`schemaVersion` 与内容版本分离：

| 字段 | 位置 | 含义 |
| --- | --- | --- |
| `contractVersion` | `ExperimentDefinition.contractVersion` | 八层结构的版本（`experiment-definition/1`） |
| `meta.version` | `ExperimentMeta.version` | 实验内容版本 |
| `schemaVersion` | `FreeLabConfig.schemaVersion` | **配置 JSON 结构**版本（`1`） |

`deserialize` 遇到不认识的 `schemaVersion` 直接抛 `ExperimentConfigError`，不静默丢字段。

### 2.2 字段与默认值

| 路径 | 类型 | 必填 | 默认 | 约束 |
| --- | --- | --- | --- | --- |
| `bodies[].id` | string | 否 | `b<i>` | 全局唯一，重复即报错 |
| `bodies[].mass` | number | **是** | — | > 0（无安全默认值） |
| `bodies[].radius` | number | 否 | `0` | ≥ 0，用于碰撞/触地判定 |
| `bodies[].position` | `{x,y}` | **是** | — | 有限数 |
| `bodies[].velocity` | `{x,y}` | 否 | `{0,0}` | 有限数 |
| `springs[].body` / `anchor` | string / `{x,y}` | **是** | — | `body` 必须存在于 `bodies` |
| `springs[].stiffness` / `naturalLength` | number | **是** | — | ≥ 0（弹力方向由伸长量决定） |
| `springs[].damping` | number | 否 | `0` | ≥ 0（轴向线性阻尼） |
| `constraints[].kind` | `'pin' \| 'horizontal-guide'` | **是** | — | 同一物体最多一个约束 |
| `environment.gravity.value` | number | 否 | `9.8` | ≥ 0；开启重力却给 0 视为配置错误 |
| `environment.damping.coefficient` | number | 否 | `0` | ≥ 0 |
| `environment.ground.y` | number | 否 | `0` | 有限数 |
| `environment.ground.friction` | number | 否 | `0` | ≥ 0 |
| `environment.ground.restitution` | number | 否 | `0` | `[0,1]` |
| `collisions.restitution` | number | 否 | `0.6` | `[0,1]` |
| `time.duration` | number | **是** | — | > 0 |
| `time.sampleCount` | number | **是** | — | ≥ 2 的整数（点数 = `sampleCount + 1`，与引擎既有采样口径一致） |

表单式 schema 见 [`free-lab-config.schema.json`](./free-lab-config.schema.json)。

### 2.3 可复现性口径

| 机制 | 实现 | 为什么这样做 |
| --- | --- | --- |
| 稳定键序 | `stableStringify`：对象键字典序、数组保序、递归 | `JSON.stringify(obj, keys)` 只排顶层，嵌套会漏 |
| 数值表示 | `String(n)`（ECMAScript 最短往返） | `toFixed` / `Math.pow(10,d)` 在 V8 跨版本末位可能不同，见 [`GOLDEN-DETERMINISM.md`](./GOLDEN-DETERMINISM.md) |
| 配置指纹 | FNV-1a 双通道（`Math.imul` + 32 位整数），输出 16 位十六进制 | 零依赖（引擎不能在浏览器里 `import node:crypto`），纯整数运算跨引擎一致 |
| 往返幂等 | `normalize(normalize(x)) === normalize(x)` | `deserialize(serialize(c))` 与 `c` 深相等，指纹相同 |
| 结果可重放 | `SolverRunRequest.timestamp` 可显式固定 | 默认用当前时刻；固定后同一配置两次求解逐位一致（测试锁定） |

示例（`experiment-examples/spring-oscillator.json` 的规范化输出节选）：

```json
{"bodies":[{"color":"#f59e0b","id":"slider","label":"滑块","mass":1,"position":{"x":0.5,"y":0},"radius":0.02,"velocity":{"x":0,"y":0}}],"collisions":{"enabled":false,"restitution":0},"constraints":[],"environment":{"damping":{"coefficient":0,"enabled":false},"gravity":{"enabled":false,"value":0},"ground":{"enabled":false,"friction":0,"restitution":0,"y":0}},"schemaVersion":1,"springs":[{"anchor":{"x":0,"y":0},"body":"slider","damping":0,"id":"spring","label":"弹簧","naturalLength":0.3,"stiffness":4}],"time":{"duration":3.141592653589793,"sampleCount":120},"title":"弹簧振子：k = 4 N/m、L₀ = 0.3 m、振幅 0.2 m"}
```

### 2.4 错误口径

`ExperimentConfigError`（`code = 'EXPERIMENT_CONFIG_INVALID'`）一次性携带**全部**问题（`issues: {field, reason}[]`），字段路径精确到 `bodies[1].id`，供参数面板逐条高亮。与 `ParameterOutOfRangeError`（单参数）分工不同。

### 2.5 未知字段策略与指纹的作用边界

**策略**（`ConfigReadOptions.unknownFields`，默认 `'reject'`）：

| 模式 | 行为 | 为什么 |
| --- | --- | --- |
| `reject`（默认，严格） | 抛出 `ExperimentConfigError`，一次列出全部未建模字段路径（如 `bodies[0].mystery`、`bodies[0].position.z`、`time.fps`） | 跨版本/跨设备保存恢复时，残留字段或 UI 私有字段很容易混进来；宁可让用户看到"这个字段没人认识"，也不要带着无效字段算出"看起来对、其实少东西"的结果 |
| `ignore`（显式） | 忽略并**原样报出**被丢弃的路径：`readFreeLabConfigText(text, { unknownFields: 'ignore' })` → `{ config, ignoredPaths, warnings }`，`warnings` 可直接并入 `ExperimentSimulation.warnings` | 不允许静默丢数据；调用方必须能用一条告警把"我忽略了什么"讲清楚 |

白名单在 `free-lab/config.ts` 的 `CONFIG_FIELDS` 里逐字段列出；新增字段必须同时登记，否则会被当成未知字段拒掉 —— 这条不变量由测试 `unknownFreeLabFields(defaultFreeLabConfig()) === []` 与"6 份示例配置均无未知字段"共同兜底。

**指纹（`configHash`）的作用边界**：

| 能做 | 不能做 |
| --- | --- |
| 同一配置（含键序不同）恒等；任一**已建模**参数变化即变 | ❌ 不是签名：无密钥，任何人可构造同长度的"合法"指纹 |
| 存档去重、回放对齐、"这份配置和我上次跑的一样吗" | ❌ 不能防篡改：改 JSON 里的物理参数会改指纹，但攻击者直接改指纹也没人校验 |
| 跨 Node/V8 版本一致（纯 32 位整数运算） | ❌ 不覆盖未建模字段（`ignore` 模式下这些字段不进指纹，测试已锁定） |

因此 `configHash` 的正确定位是"**已建模字段的变更检测**"，鉴权/防篡改/来源校验一律不归它管。

---

## 3. Solver 层：显式路由与切换

### 3.1 可用性判定

| 算法族 | 自由实验台 | 说明 |
| --- | --- | --- |
| `analytical` | ✅（默认） | 仅当配置落在 §3.2 的四个精确分支内；否则给出具体理由 |
| `euler` | ✅ | 一阶，仅作对照/误差教学 |
| `rk4` | ✅ | 固定步长四阶 |
| `boris` | ❌ | 不含带电粒子与电磁场，半步 kick-rotate-kick 没有作用对象 |
| `symplectic` | ❌（后续增量） | 需先与 Euler/RK4 共享同一右端函数再开放 |
| `verlet` | ❌（后续增量） | 约束用投影法处理，位置式 Verlet 语义重复 |
| `adaptive` | ❌（后续增量） | 误差对比依赖固定输出节拍与可枚举 `substeps` |
| `discrete-event` | ❌（后续增量） | 当前事件在内部步边界判定，非事件驱动推进 |

不可用一律抛 `SolverUnavailableError`（`code = 'SOLVER_UNAVAILABLE'`，`details.reason` 必非空），**不做静默降级**。

### 3.2 解析分支（闭式解，零离散误差）

| 分支 | 适用配置 | 闭式解 |
| --- | --- | --- |
| `static` | 全部物体被 `pin` 固定 | 位置恒定 |
| `free-2d` | 单物体、不接触地面、无弹簧 | 水平匀速（或线性阻尼指数衰减）+ 竖直匀变速 |
| `axis-1d` | 单物体、单弹簧、运动全程在弹簧轴线上 | `m·s̈ = −k(s−L₀) − b·ṡ + m·a∥`，按 γ vs ω₀ 分无阻尼/欠阻尼/临界/过阻尼四支 |
| `friction-slide` | 单物体贴地滑行、无弹簧、无全局阻尼 | `a = −μg` 恒定，`t* = v₀/(μg)`、`s = v₀²/(2μg)` |
| `two-body-impulse` | 两体在水平导轨上的一维碰撞（一端可为固定支座） | 匀速直线 + 瞬时冲量；碰撞时刻由相对位移/相对速度精确求出 |

任一前提不满足即返回 `ok: false` 与可读理由（例："弹簧轴线不竖直且重力不为零：重力垂轴分量会让物体离开轴线（非线性）"）。**不做"能算就算"的近似**——解析解一旦偷偷用了近似，它作为参考真值的价值就没了。

### 3.3 数值分支（Euler / RK4）

连续部分（重力 + 胡克弹力 + 线性阻尼）交给通用向量积分器 [`solver/vector-integrator.ts`](../../physics-core/src/solver/vector-integrator.ts)；离散部分在**每个内部步之后**施加：

| 事件 | 模型 | 单调性保证 |
| --- | --- | --- |
| 触地 | 位置钳制到 `地面 y + 半径`；法向冲量 `J_n = −(1+e)·m·v_n`（`v_n<0` 时）；切向冲量 `|J_t| ≤ μJ_n` 且不超过把切向速度归零所需 | 摩擦冲量不会过冲反向 |
| 物体碰撞 | 法向冲量 `j = −(1+e)·v_rel,n /(1/m₁+1/m₂)`，`pin` 视为无限质量；位置按逆质量比例分离 | 动量严格守恒（冲量等值反向） |
| 约束 | `pin` 每步投影回初值且速度归零；`horizontal-guide` 每步把 `y`、`v_y` 投影回初值 | 约束力不进入力模型 |

事件时间分辨率 = 内部步长 `h = dt/substeps`，写进 `ExperimentEvent.resolution`（解析分支为 `0`）。

#### 3.3.1 事件主导 ⇒ 阶数退化为一阶（重要）

带离散事件的配置（摩擦滑行、弹跳、碰撞）里，**四阶方法只表现出一阶**：

- 连续段（恒定减速度 / 零加速度）被 Euler 与 RK4 都**精确**积分，截断误差为零；
- 误差全部来自"事件被定位到内部步边界"的时刻偏差，该偏差 ∝ `h`，与积分器阶数无关；
- 实测（`friction-slide`，301 采样点）：两种算法阶数均为 `1.0000x`，最大位置误差到 12 位小数完全相同。

**口径更正（早前版本写成"两者逐位相同"，不成立）**：逐点比对显示，索引 0、1 逐位相同，**从索引 2 起出现差异**，301 点中 14 点不同，最大绝对差 `2.22e-16`（= 1 ulp @ 1.0）；差异来自冲量在两条路径上的末位舍入，被逐步累积到 ulp 级，比物理误差小 14 个数量级。正确表述是"**误差一致、轨迹只差机器精度**"。测试断言：两种算法阶数落在 `1.000 ± 0.01`，逐点最大差 `≤ 2 ulp`。

推论：**不要用事件主导配置宣称"RK4 四阶"**；阶数验证必须用光滑配置（弹簧振子 / 抛体）。

#### 3.3.2 完全弹性弹跳（`e = 1`）的能量行为

从 5 m 静止下落、`restitution = 1`（`E₀ = m·g·y₀ = 49 J`，配置无解析解，解析分支抛 `SolverUnavailableError`）：

| 算法 | substeps=1 | 2 | 4 | 8 | 16 |
| --- | --- | --- | --- | --- | --- |
| Euler 最大能量漂移 (J) | 3.391 | 1.223 | 0.623 | 0.443 | 0.234 |
| RK4 最大能量漂移 (J) | 0.980 | 0.0244 | 0.0244 | 0.143 | 0.0838 |

- **量级 O(h)**：触地只在内步边界判定，物体届时已穿透 `δ ∝ h`，冲量按那一刻的速度算，每次反弹都带 O(h) 偏差 → 加密子步总体能压低漂移（Euler 14.5 倍）。
- **不单调**：`δ ∈ [0,h)` 是相位，RK4 在 substeps=2 与 4 上几乎相同、8 反而略升。故代码里的告警只能写"通常可减小（含碰撞/触地的配置因事件时间量化，不保证单调）"，也不能向用户承诺"加密一定更准"。
- **诊断与告警是合同的一部分**：`conservedQuantities` 中「系统总机械能」必须为 `conserved: false`（`maxDeviation` ≫ `tolerance`），且 `warnings` 必带 `非耗散配置下机械能漂移 … J 超过容差 …`。测试逐条断言，避免将来把这条告警"优化"掉。

#### 3.3.3 能量图口径：UI 必须用默认 `substeps = 1`

能量图（`charts.energy_t`）与诊断（`diagnostics.energy`）取自**同一次**求解，测试按 10 位小数断言"图末点 = 诊断末值"。因此：

1. 想让能量图和默认读数一致 → **不传** `substeps`（等价于传 1）；
2. 确要提精度 → 显式传 `substeps` 并**在图上标注**（提高后 `energy_t` 本身会变，测试断言 `substeps=8 ≠ 1`）；
3. 解析分支不积分，`substeps` 只记录不生效（`meta.substeps` 仍记请求值），此时 `warnings` 必带 `解析分支不使用 substeps（本次 substeps=N 未生效…）`。

### 3.4 切换 API

```ts
runFreeLab(config, { solver: 'rk4', substeps: 4 })   // 求解
freeLabAvailability(config, 'analytical')            // 判定（返回 branch 或 reason）
compareSolvers(config, { substeps: [1, 2, 4, 8, 16] }) // 误差对比
```

`ExperimentDefinition.result.solverLabel(kind)` 把算法族映射回既有 `meta.solver` 二元标签（`analytical` → `'analytical'`，`euler/rk4` → `'numerical'`）。

---

## 4. 误差对比 API 的独立性约束

`compareSolvers` 的参考解**只能是解析闭式解**：

- 参考解由 `solveAnalytical` 独立算出，与被测算法不共享右端函数；
- 解析条件不满足时**直接抛 `SolverUnavailableError`**（理由含"拒绝用被测数值解自证误差"），绝不退化成"用 RK4 加密当参考"；
- 指标定义：

| 指标 | 定义 |
| --- | --- |
| `maxPositionError` | 各体各采样点位置欧氏距离的最大值 (m) |
| `rmsPositionError` | 同一批点的均方根 (m) |
| `finalPositionError` | 末点位置误差（跨体取最大） |
| `maxSpeedError` | 速率误差最大值 (m/s) |
| `maxEnergyError` | 与参考解相比的总机械能误差最大值 (J) |
| `observedOrder` | `log₂(e_prev/e_cur)`，首档为 `null` |
| `ranking` | 最粗 `substeps` 档下按 `maxPositionError` 升序，`rank 1` = 最优 |

---

## 5. 与既有契约的关系

| 既有契约 | 本增量是否改动 | 证据 |
| --- | --- | --- |
| `SimulationResult` 字段 | **不改** | `toSimulationResultParts` 只产 `Pick<..., 'trajectories'\|'charts'>` + `{solver}` |
| `meta.solver` 二元标签 | **不改** | `solverLabel` 映射，测试断言 `'analytical' \| 'numerical'` |
| `ModelType` / 模型注册表 | **不改** | `listModels()` 仍 114，`getModel('free-lab-mechanics')` 抛错 |
| 求解器能力表 | **不改** | `CAPABILITIES.length === 114`，`SOLVER_KINDS.length === 8` |
| 图表键协议 | **不改** | 自由实验台图表键 ⊆ 既有 `ChartKey` 词汇（`x_t/y_t/v_t/a_t/energy_t/ke_t/pe_t/p_t/v1_t/v2_t`） |

---

## 6. 扩展指南

| 想加什么 | 只改哪里 | 不要改 |
| --- | --- | --- |
| 新器材（如滑轮） | `free-lab/config.ts`（字段+校验）、`dynamics.ts`（受力）、`rendering.ts`（图元） | 渲染层不得读 solver 内部状态 |
| 新测量工具 | `free-lab/measurement.ts` 增加一个 `MeasurementTool` | 不得回写轨迹 |
| 新算法族（如 Verlet） | `solver/vector-integrator.ts` + `simulation.ts` 的 `UNSUPPORTED_REASONS` 移除该项 + 能力判定 | 不得让 `analytical` 参考解依赖它 |
| 新解析分支 | `analytical.ts` 增加 builder + 前提检查 | 不得放宽既有四项前提 |
| 教学内容改版 | `free-lab/teaching.ts` | 无需触碰数值代码 |

---

## 7. 已知边界（本增量有意不做）

1. **不做 UI**：渲染层只产出 `RenderScene` 图元，Canvas/Three 适配留给后续增量。
2. **不做滚动/静摩擦阈值**：触地滑行按动摩擦 `μN` 直接减速到 0，不考虑静摩擦滞回。
3. **不做多体碰撞解析**：三体及以上碰撞的顺序与冲量耦合无闭式解，一律走数值分支。
4. **不做自适应步长**：`adaptive` 会让"同一节拍下比较精度"失去可比性。
5. **`meta.model` 不伪造**：自由实验台不是 `ModelType`，需要一个显式的场景/型号标识才能进 `SimulationResult`；本增量选择不动既有契约。
6. **不做事件定位（步内求根）**：触地/碰撞只判定到内部步边界，因此事件段的误差是 `O(h)`、能量漂移**不随 `substeps` 单调下降**（§3.3.1–3.3.2）。要拿到"事件段的四阶"，需要把事件时刻解到机器精度，属后续增量。
7. **不做未知字段的语义迁移**：`ignore` 只丢弃并告警，不做"旧字段名 → 新字段名"的自动映射；结构性变更走 `schemaVersion` 显式拒绝。
