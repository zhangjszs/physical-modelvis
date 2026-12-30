# golden 判据的确定性审计 — 18 个摘要漂移的根因与处置

> 仓库：`physical-modelvis`（PhysVis）
> 基线：`fa8d487` + WP07 增量 1 累积补丁（默认路由）
> 结论文件对应：[`WP07-INCREMENT1-REPORT.md`](./WP07-INCREMENT1-REPORT.md) 第 5 节
> 适用脚本：[`scripts/wp07-solver-golden.mts`](../../scripts/wp07-solver-golden.mts)

---

## 1. 结论（先给答案）

旧基线用「12 位有效数字舍入后取 SHA-256」当判据，评审看到 **18/123 场景摘要漂移**，且同一份基线在干净 `fa8d487` 上也漂移。逐层复现后根因确定：

**漂移与模型、随机数、时钟、迭代顺序、缓存都无关。18 个漂移全部由判据自身的 `round12()` 引起 —— 它调用 `Math.pow(10, d)`，而 V8 在 Node 22 → 26 之间改变了该函数在部分指数上的末位结果。**

三条独立证据：

| # | 实验 | 结果 |
| --- | --- | --- |
| A | Node 22 抓基线，Node 26 复算（同一份代码、同一份数据） | 恰好 **18 个场景摘要不同**，清单与评审观测一致（含 `projectile`、`em-combined`、`brownian-motion`） |
| B | 把 **Node 22 的数值投影**（同一份 JSON）分别喂给 Node 22 与 Node 26 的同一段 `round12` 代码 | 仍然 **同一批 18 个场景** 摘要不同 → 与物理计算无关，只与舍入函数有关 |
| C | 不经任何舍入的**原始数值投影**逐位比对 Node 22 / 24 / 26 | **118/123 逐位相同**，5 个场景最大相对差 ≤ **3.2e-16**（1 ulp 级），全部远小于任何容差 |

因此：**判据本身不确定**（评审判断正确），物理真值跨 Node 版本基本确定。处置是**换判据**，不是放宽阈值：新基线只存数值、逐点比较，`tol` 逐场景实测；旧判据被整段删除，且没有任何模型被排除。

---

## 2. 复现方法（三条命令）

```bash
# 前置：fa8d487 + 本增量补丁，npm ci && npm run build:core

# A. 历史判据在 Node 22 / 26 下的摘要（本脚本 --digest 复刻旧判据：12 位有效数字 + SHA-256）
npx tsx scripts/wp07-solver-golden.mts --digest /tmp/legacy-22.json
npx node@26 node_modules/tsx/dist/cli.mjs scripts/wp07-solver-golden.mts --digest /tmp/legacy-26.json
node -e "const a=require('/tmp/legacy-22.json'),b=require('/tmp/legacy-26.json');console.log(Object.keys(a).filter(k=>a[k]!==b[k]).length)"
# → 18

# B. 新判据在 Node 26 下也必须通过（基线是 Node 22 抓的）
cd visualization && npx node@26 ../node_modules/vitest/vitest.mjs run tests/accuracy/solver-golden-parity.test.ts
# → 9 tests passed

# C. 基线可复现（同环境重算与已提交基线逐字节一致）
npx tsx scripts/wp07-solver-golden.mts --check
# → 基线可复现：123 个场景一致
```

---

## 3. 机制：`Math.pow(10, d)` 在 V8 之间的末位差异

`round12()` 的实现是 `Math.round(v * 10^d) / 10^d`，其中 `d = 11 - floor(log10|v|)`。Node 22.23.4 与 26.15.1 的 `Math.pow(10, d)` 在下列指数上差 1 ulp：

| 指数 d | Node 22.23.4 | Node 26.15.1 |
| --- | --- | --- |
| `10^-5` | `0.000009999999999999999` | `0.00001` |
| `10^-4` | `0.00009999999999999999` | `0.0001` |
| `10^-17` | `9.999999999999999e-18` | `1e-17` |
| `10^-20` | `1.0000000000000001e-20` | `1e-20` |
| `10^-23` | `1.0000000000000001e-23` | `1e-23` |
| `10^-24` | `1.0000000000000001e-24` | `1e-24` |
| `10^-29` | `1.0000000000000001e-29` | `1e-29` |
| `10^23` | `1e+23` | `1.0000000000000001e+23` |
| `10^26` | `9.999999999999999e+25` | `1e+26` |
| `10^29` | `1.0000000000000001e+29` | `1e+29` |

这些指数恰好覆盖两类值：

- **近零值**（`|v| ≤ 1e-11`，`d ≥ 23`）—— 物理计算里的相消残差，例如抛体末点 `y = -7.105427357601002e-15`；
- **极大值**（`|v| ≥ 1e15`，`d ≤ -4`）—— 例如电磁波谱的波长轴 `3e16`。

`Math.round` 本身是精确运算，偏差完全来自这个乘数。示例（`projectile` 末点）：

```
value = -7.105427357601002e-15
Node 22: Math.round(v * 1e26) / 1e26 = -7.105427357600001e-15
Node 26: Math.round(v * 1e26) / 1e26 = -7.1054273576e-15      ← 末位不同 → SHA-256 全变
```

一个场景只要有**一个**数值落在这种指数上且恰好跨过舍入边界，32 位十六进制摘要就会整体不同 —— 这就是"18 个漂移"的完整机制。它与模型实现无关，也与补丁无关（所以干净 `fa8d487` 上同样漂移）。

---

## 4. 18 个漂移场景逐条审计

判定口径：把 **Node 22 的同一份数值投影**分别用两个 Node 的 `round12` 舍入，统计"舍入结果不同"的叶子（只统计 `|v| ≤ 1e-10` 与 `|v| ≥ 1e14` 这两类会经过非精确 10 的幂的叶子；其余指数的 `10^d` 两版本一致，不可能漂移）。

| # | 场景 | 模型 | `meta.solver` | round12 差异叶子/受检叶子 | 首个差异（原值 → Node 22 舍入 / Node 26 舍入） |
| --- | --- | --- | --- | --- | --- |
| 1 | `projectile` | `projectile` | analytical | 2 / 2 | `trajectories[0][991].position.y`：`-7.105427357601002e-15` → `-7.105427357600001e-15` / `-7.1054273576e-15` |
| 2 | `circular-motion` | `uniform-circular-motion` | analytical | 28 / 58 | `trajectories[0][100].acceleration.y`：`-1.102182119232618e-15` → `-1.10218211923e-15` / `-1.1021821192299999e-15` |
| 3 | `energy-conservation` | `uniform-accelerated` | analytical | 2 / 4 | `trajectories[0][500].position.y`：`-1.7763568394002505e-15` → `-1.7763568394000002e-15` / `-1.7763568394e-15` |
| 4 | `mechanical-wave` | `mechanical-wave` | analytical | 1 / 1004 | `trajectories[78][265].position.y`：`-1.0535676356486769e-15` → `-1.0535676356500002e-15` / `-1.05356763565e-15` |
| 5 | `galileo-incline` | `galileo-incline` | analytical | 1 / 1 | `conservedQuantities[0].maxDeviation`：`1.7763568394002505e-15` → `1.7763568394000002e-15` / `1.7763568394e-15` |
| 6 | `work-energy` | `uniform-accelerated` | analytical | 267 / 551 | `charts.energy_t.points[9].y`：`1.734723475976807e-18` → `1.73472347598e-18` / `1.7347234759800003e-18` |
| 7 | `electric-field` | `uniform-electric-field` | analytical | 4 / 21 | `trajectories[0][3].potentialEnergy`：`-2.0250000000000004e-12` → `-2.0250000000000004e-12` / `-2.025e-12` |
| 8 | `em-combined` | `em-combined-field` | numerical | 1 / 1 | `conservedQuantities[0].maxDeviation`：`6.1409888675936775e-15` → `6.1409888675900006e-15` / `6.14098886759e-15` |
| 9 | `magnetic-force` | `magnetic-force` | analytical | 24 / 203 | `trajectories[0][3].t`：`1.072068493037517e-12` → `1.0720684930400002e-12` / `1.07206849304e-12` |
| 10 | `mutual-inductance` | `mutual-inductance` | analytical | 21 / 40 | `trajectories[0][150].position.y`：`-1.4089627996560444e-15` → `-1.4089627996600002e-15` / `-1.40896279966e-15` |
| 11 | `em-wave-communication` | `em-wave-communication` | analytical | 5 / 8 | `charts.wave_t.points[200].y`：`-1.133107779529596e-15` → `-1.1331077795300002e-15` / `-1.13310777953e-15` |
| 12 | `em-spectrum` | `em-spectrum` | analytical | 17 / 69 | `trajectories[0][4].position.x`：`30000000000000000` → `30000000000000004` / `29999999999999996` |
| 13 | `parallel-plate-capacitor` | `parallel-plate-capacitor` | analytical | 1 / 13 | `maxValues.epsilon0`：`8.8541878128e-12` → `8.8541878128e-12` / `8.854187812799999e-12` |
| 14 | `electrostatic-induction` | `electrostatic-induction` | analytical | 1 / 1 | `conservedQuantities[0].tolerance`：`1e-12` → `1.0000000000000002e-12` / `1e-12` |
| 15 | `efield-lines` | `electric-field-lines` | analytical | 15 / 747 | `extra.fieldLines[4].points[2].x`：`2.4492935982947064e-18` → `2.4492935982899998e-18` / `2.44929359829e-18` |
| 16 | `brownian-motion` | `brownian-motion` | numerical | 1 / 3 | `maxValues.theoreticalMSD`：`4.3947422604976445e-12` → `4.3947422605e-12` / `4.394742260499999e-12` |
| 17 | `photoelectric` | `photoelectric` | analytical | 1 / 4 | `maxValues.h_over_e`：`4.135667696923859e-15` → `4.135667696920001e-15` / `4.13566769692e-15` |
| 18 | `black-body` | `black-body` | analytical | 132 / 589 | `trajectories[0][39].position.y`：`1.0239180697219127e-18` → `1.0239180697199999e-18` / `1.02391806972e-18` |

> 这 18 个场景的**物理数值**在 Node 22 与 26 之间：16 个逐位相同（漂移纯属判据），2 个（`em-spectrum`、`black-body`）另有 ≤2.1e-16 的 1 ulp 差异（见第 5 节），但两者即使物理完全一致也会因 `round12` 而漂移 —— 证据 B 已证明。

**"随机数 / 时钟 / 迭代顺序 / 缓存"专项排查**（评审要求逐个查清）：

| 候选来源 | 排查结果 | 证据 |
| --- | --- | --- |
| 随机数 | 引擎内 **无** `Math.random`；4 个随机模型全部是固定种子的确定性伪随机（`brownian-motion` sin-hash、`radioactive-decay` sin-hash、`alpha-scattering` mulberry32(hashSeed)、`decay-statistics` LCG 42） | `grep -rn "Math.random" physics-core/src` 仅命中注释；[`brownian-motion.ts:62-79`](../../physics-core/src/models/brownian-motion.ts#L62-L79)、[`alpha-scattering.ts:27`](../../physics-core/src/models/alpha-scattering.ts#L27)、[`decay-statistics.ts:29-32`](../../physics-core/src/models/decay-statistics.ts#L29-L32) |
| 时钟 | 结果里只有 `meta.timestamp` / `meta.computationTime` 两个时间戳字段，已从对拍口径排除；模型 `solve()` 不读时钟 | [`base.ts:277-289`](../../physics-core/src/models/base.ts#L277-L289) |
| 迭代顺序 | 123 个场景同进程连续求解两次，全部字段逐位相同（脚本每次抓取都跑该检查，`repeat=0`） | 基线 `amp.repeat` 全为 0 |
| 缓存 | 模型层无任何缓存（无 `Map`/`WeakMap` 记忆化）；`solveProblem` 每次重新计算 | `grep -n "new Map()\|new WeakMap()" physics-core/src/models/*.ts` 无命中 |
| Problem id 带时间戳 | 123 个场景的 `buildProblem` 都写 `id: \`x-${Date.now()}\``，但引擎**不读** `problem.id` | `grep -rn "problem.id" physics-core/src` = 0 命中 |

因此 **没有"确实非确定性"的模型需要排除**，也没有种子/时钟需要额外钉死（原本就是定值）。唯一被"固定"的是判据本身：整段 `round12` + 哈希从测试里删除。

---

## 5. 物理真值跨 Node 版本的 1 ulp 差异（5 个场景）

| 场景 | 模型 | 最大相对偏差 | 位置 |
| --- | --- | --- | --- |
| `em-spectrum` | `em-spectrum` | 2.08e-16 | `charts.spectrum_curve.points[18].x`（波长轴 ~4.7e1） |
| `black-body` | `black-body` | 2.07e-16 | `trajectories[0][6].position.x`（~1.29e12） |
| `light-control-switch` | `light-control-switch` | 3.15e-16 | `trajectories[0][35].position.x` |
| `liquid-crystal` | `liquid-crystal` | 1.11e-16 | `trajectories[0][0].position.y` |
| `adiabatic-compression` | `adiabatic-compression` | 2.23e-16 | `charts.y_t.points[21].y` |

同源（`Math.pow` 末位变化）直接进入物理量，量级 ≤ 3.2e-16。新判据对每个场景逐个实测容差（下限 1e-12），覆盖该差异 4 个数量级以上。

---

## 6. 新判据：逐点数值容差

基线与测试都不再做任何舍入或哈希：

| 项 | 口径 |
| --- | --- |
| 采样点 | 每条轨迹、每个图表序列取 9 个等距点（含**首/中/末**），字段 `t/x/y/vx/vy/ax/ay/ke/pe`；全部关键帧；全部守恒量与 `maxValues` |
| 比较 | `|Δ| ≤ tol × max(|期望|, 1)`（`tol` 逐场景） |
| `tol` 来源 | `clamp(1000 × max(重复求解偏差, 1 ulp libm 扰动偏差), 1e-12, 1e-6)`，实测值存进基线 `amp` 字段 |
| 结构不变量 | 轨迹/图表条数与点数、图表键集合、`rangeCheck`、告警/错误/讲解步数、`meta.solver`、`meta.model` —— **严格相等** |
| 路由一致性 | `solveProblem(p)` 与 `solveWithMeta(p)` 除两个时间戳字段外逐位相同 |

容差分布（123 场景，基线内 `class` 字段）：

| 分类 | 判据 | 场景数 |
| --- | --- | --- |
| `bit-stable` | 重复求解与 1 ulp libm 扰动下偏差均为 0（纯 IEEE 四则运算链） | 48 |
| `bounded` | 实测放大 0 < amp ≤ 1e-9，`tol = 1000×amp` | 73 |
| `capped` | 实测放大 > 1e-9，`tol` 截到上限 1e-6，基线内带 `reason` | 2（`radioactive`、`geiger-counter`） |

关于"是否等于放宽阈值"：

- 旧判据在 `Math.round` 边界上是**零容差**的（1 ulp 即整串哈希失效），且**判据自身不确定**，任何容差都无从谈起；
- 新判据的 `tol` 由实测放大倍数 ×1000 得出，不是拍脑袋放宽：`bit-stable` 的 48 个场景容差就是下限 1e-12（≈ 双精度 1 ulp 的 4500 倍），而对 1 ulp 敏感的 `radioactive`/`geiger-counter` 才放宽到 1e-6，并写明原因（sin-hash 采样 + 符号比较会放大扰动）。
- 断言数量与覆盖**增加**了：旧测试 7 例，新测试 9 例，且从"3 个点 + 哈希"扩到"每条序列 9 个点 + 全部关键帧 + 全部守恒量 + 结构不变量 + 路由逐位一致"。

---

## 7. 遗留与边界

| 项 | 说明 |
| --- | --- |
| 跨 V8 的 1 ulp 物理差异 | 无法在引擎层消除（`Math.pow` 是 V8 实现细节，改写公式会改变读数真源）；由逐场景容差覆盖，实际最大 3.2e-16 |
| `radioactive` / `geiger-counter` 的 1e-6 容差 | 由 sin-hash 采样与 `Math.sin(seed*s*0.3) > straightness` 的符号比较决定；若未来 libm 改变导致比较翻转，整条路径会变，测试会明确报错而不是静默通过 |
| 旧基线文件 | `evidence/wp07-solver-golden-baseline.json`（v1，含哈希）仅作历史证据保留，测试不再读取 |
