# WP07 增量 1 — golden 判据修复后 delta 复核

> 角色：独立验收（只读，未改业务代码）
> 对象：`physical-modelvis` @ `fa8d487` + `wp07-inc1-fix/wp07-inc1-cumulative.patch`（127 文件，sha256 `4dd430fa…069316`，与交付 `evidence/wp07-inc1-cumulative.patch.sha256` 一致）
> 环境：Node **26.7.0**（另用系统 Node **22.23.4** 交叉复现）、Linux x86_64、干净克隆 → `git apply`（exit 0）→ `npm ci`（exit 0）→ `build:core`（exit 0）
> 上一轮结论：PARTIAL（golden 哈希判据不可复现、precheck exit 1）
> 本轮结论：**PASS（增量 1 通过）**，可进入自由实验台增量；仅余 3 处非阻塞文档精度问题

---

## 0. 结论总表

| # | 复核项 | 判定 | 依据 |
| --- | --- | --- | --- |
| 1 | 旧哈希判据删除、schema 2 逐点容差、48/73/2 与 reason、容差实现为 `clamp(1000×1ulp,1e-12,1e-6)` 且未被放大 | **PASS** | 测试里 `createHash` 命中 0；123 场景独立审算 0 处超容差；实测漂移最大 1.68e-16，仅占容差 1.7e-4 |
| 2 | 确定性 / Node 22、26 复核 | **PASS** | 进程内重复、跨进程、vitest 与 node 直跑四种方式结果逐字节相同；**本机 Node 26.7.0 与 22.23.4 各自 9/9 通过**（非引用他人证据） |
| 3 | precheck / 3947 / count / 9 例断言 / 无删模型无 skip / 报告更正 | **PASS** | 自跑 `precheck` exit 0；core 1356 + viz 2591 = **3947**；count 校验 ✅；9 个 golden 用例；`physics-core/src` 与 core 测试逐字节未变 |
| 4 | 最终判定与放行 | **PASS** | 见 §5 |

---

## 1. 修复范围（delta 与上一版补丁）

以「同一 `fa8d487` + 上一版补丁」与「同一 `fa8d487` + 本版补丁」两棵树比较，本版只改：

```
M docs/plan.md, README.md
A docs/wp07/GOLDEN-DETERMINISM.md
M docs/wp07/{SOLVER-MIGRATION-LIST.md, WP07-INCREMENT1-REPORT.md}
M scripts/wp07-gen-solver-docs.mjs
A scripts/wp07-solver-golden.mts          （基线抓取 + 灵敏度测量单一真源）
M visualization/tests/accuracy/fixtures/wp07-solver-golden.json   （schema 1 → 2）
M visualization/tests/accuracy/solver-golden-parity.test.ts       （365 行，无哈希）
```

`diff -r old/physics-core/src new/physics-core/src` → **完全相同**；`physics-core/tests` → **完全相同**。

→ 修复轮**没有触碰引擎与既有测试**，因此上一轮"引擎数值逐位不变"的结论继续成立（模型注册数仍 114、123 场景不变、无删模型）。证据：[scope-delta-fix-vs-old.txt](evidence/scope-delta-fix-vs-old.txt)

---

## 2. 核验项 1：新判据与容差

### 2.1 旧哈希判据已彻底删除

| 检查 | 结果 |
| --- | --- |
| `solver-golden-parity.test.ts` 中 `createHash` / `round12` 调用 | **0 处** |
| 测试内 `Math.pow(10, …)` | 仅出现在解释"旧判据为何失效"的**注释**里（第 18 行） |
| 残留"哈希 ≈ 5e-13 等效"表述 | **无**；改为"逐点数值容差，没有哈希" |
| fixture `schema` | `2`；`tolerance.policy = clamp(1000 × max(repeat, libmUlp), 1e-12, 1e-6)` |

### 2.2 实现与口径一致

`scripts/wp07-solver-golden.mts`：

```ts
const TOL_FLOOR = 1e-12;
const TOL_CAP = 1e-6;
const dominant = Math.max(amp.repeat, amp.libm);
const tol = Math.min(TOL_CAP, Math.max(TOL_FLOOR, dominant * 1000));   // ← 与 policy 字符串一致
class: ampWorst === 0 ? 'bit-stable' : ampWorst > 1e-9 ? 'capped' : 'bounded'
```

`ampWorst > 1e-9` ⇒ `dominant×1000 > 1e-6` ⇒ `tol` 必被截到 `1e-6`，与 `capped` 语义自洽；capped 场景 `reason` 写"1 ulp libm 扰动放大 X，超过容差上限，tol 截到 1e-6"。

### 2.3 分类与 reason 一致性

| class | 数量 | 判定 |
| --- | --- | --- |
| `bit-stable` | **48** | 与交付声明一致 |
| `bounded` | **73** | 一致 |
| `capped` | **2** | `radioactive`、`geiger-counter`，`amp.libm = 3.59e-9`，`tol = 1e-6`，各有非空 `reason` |

校验：2 个 capped 均有 reason；无"非 capped 却写截断原因"的记录。容差档位分布：`1e-12` 104 个（下限）、其余 19 个按实测放大倍数上浮（最大非 capped 为 `orbital` 2.1e-7）。

### 2.4 容差是否被放大到失去判据意义（独立审算 123 场景）

用 fixture 自带的 9 点采样索引，逐字段（`t/x/y/vx/vy/ax/ay/ke/pe`、关键帧、图表 x/y、守恒量、maxValues）复算本次实测偏差：

| 指标 | 结果 |
| --- | --- |
| 超出容差的场景 | **0 / 123** |
| 与本机结果**逐位相同**的场景 | **119 / 123** |
| 有非零偏差的场景 | 4（`black-body` 1.68e-16、`light-control-switch` 1.26e-16、`adiabatic-compression` 1.22e-16、`liquid-crystal` 1.11e-16，均为 Node 22 基线 vs Node 26 复现的 1 ulp 级） |
| 最大 `实际偏差 / tol` | **1.7e-4**（black-body）→ 容差只用了 0.017% |
| `实际偏差/tol > 1%` 的场景 | 0 |

抽查 10 个场景（含 2 个 capped），绝对容差与信号量级对比：

| 场景 | class | tol | 实测最大相对偏差 | 信号量级 | 绝对容差 |
| --- | --- | --- | --- | --- | --- |
| `radioactive` | capped | 1e-6 | 0 | ~1.0e3（计数） | 1.0e-3（≈0.001 计数） |
| `geiger-counter` | capped | 1e-6 | 0 | ~1.0e3（计数） | 1.0e-3（≈0.001 计数） |
| `projectile` | bounded | 1.0e-10 | 0 | 2.2e2 | 2.2e-8 |
| `spring` | bounded | 1.8e-12 | 0 | 5.0 | 8.9e-12 |
| `circular-motion` | bounded | 1.7e-12 | 0 | 1.9e1 | 3.1e-11 |
| `mechanical-wave` | bounded | 1e-12 | 0 | 1.3e1 | 1.3e-11 |
| `em-combined` | bounded | 1e-12 | 0 | 1.2e3 | 1.2e-9 |
| `circuit` | bit-stable | 1e-12 | 0 | 1.2e2 | 1.2e-10 |
| `brownian-motion` | bit-stable | 1e-12 | 0 | 5.0e2 | 5.0e-10 |
| `heat-transfer` | bit-stable | 1e-12 | 0 | 4.0e3 | 4.0e-9 |
| `alpha-scattering` | bit-stable | 1e-12 | 0 | 1.8e2 | 1.8e-10 |

结论：两个 capped 场景的绝对容差（1e-3）**远小于 1 个计数的分辨率**，仍能捕获任何 ≥1 count 的真实回归；其余场景绝对容差 1e-11~1e-8，相当于 1e-12~1e-15 相对量级。判据未失去意义。证据：[tolerance-audit.txt](evidence/tolerance-audit.txt)、[tol-audit.cjs](evidence/tol-audit.cjs)

---

## 3. 核验项 2：确定性（本机自复现，不引用他人证据）

| 方式 | 结果 |
| --- | --- |
| 同一进程内两次 `solveProblem`（123 场景，含随机模型） | **123/123 逐字节相同**（`unstable=[]`） |
| 两个独立 node 进程各跑一遍 | `cmp` **逐字节相同** |
| vitest 内求解 vs node 直连 dist 求解 | **逐字节相同** |
| Node 26.7.0 跑 `solver-golden-parity` | **9/9 passed**（[parity-node26.7.0.log](evidence/parity-node26.7.0.log)） |
| Node 22.23.4（fixture 抓取所用版本）跑同一测试 | **9/9 passed**（[parity-node22.23.4.log](evidence/parity-node22.23.4.log)） |

交付的跨版本证据我也核过：`evidence/raw-numeric-node22/24/26.json` 仅 5 个场景（`em-spectrum`、`black-body`、`light-control-switch`、`liquid-crystal`、`adiabatic-compression`）不同，量级 ≤3.2e-16，与 `GOLDEN-DETERMINISM.md` 第 5 节逐条一致。

> **注意（非阻塞）**：`npx tsx scripts/wp07-solver-golden.mts --check` 在本机 Node 26.7.0 上 exit 1，报"基线不可复现：5 个场景与现有基线不同"——因为 `--check` 是**逐字节**比对，跨 Node 版本的 1 ulp 差异必然触发。报告 §9 表格写"基线可复现 … 123 个场景一致"应限定为"同 Node 版本"；`GOLDEN-DETERMINISM.md` 第 2 节已正确写成"同环境重算与已提交基线逐字节一致"，建议报告对齐。（[golden-check-node26.txt](evidence/golden-check-node26.txt)）

---

## 4. 核验项 3：门禁、计数与报告更正

### 4.1 precheck（本次在 Node 26.7.0 上自跑）

```
npm run precheck  →  PRECHECK_EXIT=0
build:core / typecheck / lint / format:check / check:docs / sweep:test / test / test:bridge
/ count:check / build:viz / check:bundle / check:publish / selfcheck  全部通过
✅ 文档测试数与实跑一致 (13 个数字, 3 处标记)
```

| 项 | 实测 | 文档声明 |
| --- | --- | --- |
| physics-core | 1356 passed / 138 files | 1356 / 138 ✅ |
| visualization | **2591 passed** / 144 files | 2591 / 144 ✅ |
| 合计 | **3947** | 3947 ✅ |

（上一版 viz 2589 = 7 例 golden；本版 9 例 → 2591，总数 3945 → 3947，与 README `<!-- test-count -->` 与 `docs/plan.md` 三处标记同步。）证据：[precheck-summary.txt](evidence/precheck-summary.txt)、[precheck-full.log](evidence/precheck-full.log)

### 4.2 golden 断言与测试卫生

| 检查 | 结果 |
| --- | --- |
| golden 断言数 | **9**（元数据完整 / 轨迹 9 点 / 关键帧 / 图表 / 守恒量与诊断 / 结构不变量 / 路由逐位一致 / metaLabel / 路由表） |
| 新增 `it.skip` / `describe.skip` / `.only` / `xit` | **0** |
| 删除的 `it(` / `describe(` | 0 |
| 删除的 `expect(` | 17 行——与**上一版补丁完全相同**（pendulum/projectile playback-store 的帧步长钳制语义更新），本轮未新增任何删除 |
| `physics-core/src/models` 变更文件 | 4 个（`circuit` / `force-composition` / `photoresistor` / `sound-waveform`），与上一版相同，全部属阶段 3 累积内容；注册模型仍 114 |

### 4.3 报告更正核对

| 上一轮问题 | 本版 | 判定 |
| --- | --- | --- |
| 复现步骤"先打 stage3 再打本补丁"导致二次打补丁失败 | 改为"补丁已含阶段 3，干净 `fa8d487` 只打这一个补丁"（§7/§9 并显式说明旧写法错误）；实测 `git apply` exit 0 | ✅ |
| "`meta.solver` 仅 9 处 numerical" | 改为"静态 7 处 + `em-combined-field` 1 处动态"，并列出 7 个模型名（与源码 `grep makeMeta('numerical')` 7 处一致） | ✅ |
| 113 / 114 口径未说明 | 交付形态行写明"引擎注册 114；123 场景覆盖 113；`collision-inelastic` 已注册但无场景直接使用" | ✅ |

---

## 5. 最终判定

**增量 1：PASS。** 上一轮的唯一致命项（golden 判据不可复现 → precheck 红）已修复且经本机双 Node 版本独立复现：判据从"自身不确定的哈希"换成"逐场景实测、逐点比较的显式容差"，容差有实测来源（1 ulp 灵敏度 ×1000）、有上下限、有分类与 reason，且实测漂移仅占容差 0.017%，未被放大到失去判据意义。引擎代码与既有测试在修复轮零改动，数值不变结论继续成立，测试数、文档计数、precheck 全部自洽。

**可以进入自由实验台增量。** 建议（不阻塞）在增量 2 开工前顺手清掉 3 处文档精度问题：

1. 报告 §9"基线可复现 123 一致"补上"同 Node 版本"限定（`--check` 是逐字节比对，跨版本必然 5 场景不同）；
2. `README.md:17` 的"113 个模型"建议标注为"113 个场景模型（引擎注册 114）"，与报告口径统一；
3. `scripts/wp07-solver-golden.mts` 头注释提到的 `degenerate` 分类实际叫 `capped`，统一命名。

## 6. NOT_TESTED（本轮仍未覆盖）

| 项 | 说明 |
| --- | --- |
| GitHub CI / Pages 部署 / CI 内浏览器探针 | 本环境无远端 CI 与部署权限；本地 precheck 已绿 |
| Playwright / 真浏览器视觉与交互 | 无浏览器环境；本增量无 UI 改动 |
| 3D 与组合实验台路径（`boris3d` / `fields3d` / `composition`） | 不在增量 1 范围 |
| 其它 OS / CPU / Node 大版本 | 仅 Linux x86_64 + Node 22.23.4 / 26.7.0 双版本 |
| `collision-inelastic` 运行时契约 | 默认参数不触发；仅静态核对（继承 `metaLabel='analytical'`） |
| 性能（`meta.computationTime`） | 对拍剔除时间戳，未比较耗时 |
| 交付 `evidence/` 其余日志逐条真实性 | 仅核了 sha256、golden-check、parity、raw-numeric、precheck.exit（均与本次自跑一致） |
