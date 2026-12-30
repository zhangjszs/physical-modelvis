# WP07 增量 2 · Delta 复核报告（fix 版）

> 对象：`/home/trae/shared/stage4/wp07-inc2-fix/wp07-inc2-cumulative.patch`（**158 文件**，+28797/−2194，`sha256sums.txt` 9/9 OK）
> 基线：干净 `fa8d487`（独立 worktree `/tmp/fix2`），`git apply --check` 通过 → `npm ci` → `npm run build:core`
> 形态：**只读**。业务代码零改动；所有复算/变异在仓库外临时目录执行
> 环境：Node v22.23.4、npm 10.9.9 ｜ 日期：2026-12-30
> 证据：[evidence/](./evidence) ｜ 复跑脚本：[scripts/](./scripts)

---

## 0. 结论

| 复核项 | 判定 | 一句话 |
| --- | --- | --- |
| **D1** "逐位/14 点/2.22e-16/阶 1.000/≤2 ulp" | **PASS** | 四项数字全部与实测一致；"2 ulp"是位模式距离且实测正好 2，不是放水；仅断言写法可更严谨（见 §1.3） |
| **D2** 渲染边界变异 | **PASS** | 变异后**恰好 3 例转红**（全在新文件），还原后 35 例全绿 |
| **D4** 未知字段 | **PASS** | 默认严格拒绝并一次列出 5 条路径；`ignore` 返回 `ignoredPaths` + 告警；文档已改"变更检测，不是签名" |
| **D5** 范围 | **PASS（附注）** | 158 = 127 + 31 ✅；三个目录"旧交付→新交付"差异 **0** ✅。`f96db72` 不在本浅克隆，用等价口径验证；vs `fa8d487` 仍有 7 个前序文件（报告已披露为 WP02 修复） |
| **D6** 弹跳漂移 | **PASS** | 数值逐项复现（含 rk4 在 substeps=8 处抬升的"不单调"）；告警文案与测试断言同口径 |
| **门禁** precheck / 4002 / count / 断言 | **FAIL** | 4002 ✅、count ✅、无删断言 ✅、**但 `npm run precheck` 退出码 = 1**（新增证据脚本的 lint + prettier） |

**增量 2 最终判定：PARTIAL** —— 五项技术缺陷**全部真实补齐且如实**（内容层面 PASS），唯一未过的是交付门禁：补丁自带的证据脚本 `scripts/wp07-inc2-fix-evidence.mjs` 过不了本仓的 lint/format:check，`precheck` 非 0，CI 会红（CI 单独跑 lint 与 format:check，[ci.yml](file:///tmp/fix2/.github/workflows/ci.yml)）。

**能否进 UI 增量：可以（1 项必修 + 2 项建议）** —— 阻塞点与 UI 无关，是两行代码；修完重跑 `precheck` 到 0 即可放行（不建议以 CI 红态进入）。

---

## 1. D1：RK4 vs Euler 在摩擦滑行上的差异

### 1.1 逐项对照（摩擦滑行 `m=2, v₀=4, μ=0.2, g=9.8, 3 s, 300 采样 → 301 点`）

| 声明 | 实测 | 结论 |
| --- | --- | --- |
| 索引 0/1 逐位相同 | 前两点 `Object.is` 全等 | ✅ |
| 从索引 2 起 **14/301** 点不同 | 不同点索引 `2,5,9,14,20,27,35,44,54,65,77,90,104,112`，共 **14** | ✅ |
| 最大差 **2.22e-16** | `2.220446e-16` | ✅ |
| 阶数 **1.000±0.01** | Euler `1.000047/1.000094/1.000188/1.000106`，RK4 同值 | ✅（最大偏离 1.9e-4） |
| 误差 12 位一致 | substeps 1/2/4/8/16 两算法 `maxPositionError` 相对差 `0.00e+0` | ✅ |

### 1.2 "2 ulp"的理由是否成立

我用 **IEEE-754 位模式有序映射**算了逐分量 ulp 距离：**最大值 = 2**（索引 3，`x=0.11941200000000002` vs `0.11941199999999999`，绝对差 `2.776e-17` = 该量级 1.05 ulp；另有分量达 2 ulp）。所以"≤2 ulp"是**实测上界**而不是事后找的宽容差，判据成立。

### 1.3 唯一可挑的地方（建议，非阻塞）

测试断言是 `expect(maxAbsDiff).toBeLessThanOrEqual(2 * Number.EPSILON)`，即 **2 ulp @1.0 的绝对上界**（4.44e-16）。对 `|x| ≥ 1` 的分量这等价于 ≤2 ulp；但对 `|x| < 1` 的分量会相对更松（例：x≈0.119 处 2 ulp = 5.3e-17，而断言允许到 4.44e-16 ≈ **16.7 ulp**）。

- 现状**不构成掩盖**：实测最大就是 2 ulp，离 16.7 ulp 的余量从未被用到；且该断言仍能拦住"退回逐位相同"或"误差放大到 1e-15"这类回归。
- 若要严格对齐文案"≤2 ulp"，建议改成逐分量 `ulpDistance(a,b) <= 2` 断言（实测可通过），或把文案写成"2 ulp @1.0"。**建议项**。

---

## 2. D2：渲染边界变异复跑

新增 [free-lab-boundaries.test.ts](file:///tmp/fix2/physics-core/tests/unit/free-lab-boundaries.test.ts)（6 例）。我按上轮同样手法把渲染改回"只接受 analytical"：

```ts
// physics-core/src/experiment/free-lab/rendering.ts（变异，仅用于复核）
if (simulation.meta.solver !== 'analytical') throw new Error('MUTATION: 只有解析解才能渲染');
```

| 阶段 | 结果 |
| --- | --- |
| 变异后（`free-lab-boundaries` + `experiment-contract`） | **3 failed / 32 passed**；失败的正是三条渲染边界用例：`euler 结果可出图…`、`rk4 结果可出图…`、`渲染边界可证伪：若渲染层绑定具体算法则本用例失败` |
| 还原后 | **35 passed / 0 failed**（29 contract + 6 boundaries） |

上轮的"边界 1 不可证伪"已闭环：日志 [d2-mutation.log](./evidence/d2-mutation.log)。

---

## 3. D4：未知字段

一次性注入 5 条未知字段（根级 / 对象 / 数组元素 / 嵌套环境 / 弹簧锚点）：

| 场景 | 实测 |
| --- | --- |
| 默认（严格） | `ExperimentConfigError`，`code=EXPERIMENT_CONFIG_INVALID`，**一次列出全部 5 条**：`mystery`、`bodies[0].massHack`、`springs[0].anchor.z`、`environment.gravity.accel`、`time.fps` |
| `{ unknownFields: 'ignore' }` | `readFreeLabConfigText` 返回同 5 条 **`ignoredPaths`** + 1 条告警（含"不进入配置指纹"） |
| 未知字段改值（1→2） | 指纹**不变**（`§` 只覆盖已建模字段） |
| 已建模字段改值（mass 1→1.01） | 指纹**改变**（变更检测仍有效） |
| 默认配置 / 6 份示例 JSON | `unknownFreeLabFields(...)` 均为 `[]` |

文档已改为准确口径：[EXPERIMENT-DEFINITION-CONTRACT.md §2.5](file:///tmp/fix2/docs/wp07/EXPERIMENT-DEFINITION-CONTRACT.md) 明写"**指纹是变更检测，不是签名**"，并给出"未知字段被丢弃后指纹不变"的边界说明表。修复前"指纹会拒绝篡改"的错误表述已消失。

---

## 4. D5：范围

| 判据 | 实测 |
| --- | --- |
| 158 = 127 + 31 | `inc1-fix` 补丁 127 文件；fix 补丁 158；只在 fix 中出现的 **31** ✅ |
| models / scenes / physics 三目录零差异 | `f96db72` 不在本浅克隆（`git cat-file` 无此对象），改用**等价口径**：旧交付树（`fa8d487` + 上轮 patch）→ 新交付树，三个目录 `diff -rq` 均为 **0** ✅ |
| 相对 pristine `fa8d487` | 仍有 **7 个文件**（`circuit/force-composition/photoresistor/sound-waveform` + `classroomScripts/cavendish/force-composition` 场景）——报告 §2.1 已如实披露为"前序已验收 WP02 修复"，并说明 `127 = 108 pre-WP07 + 19 增量 1` |
| 增量 2 自身差分 | 17 个文件（12 改 + 2 新测试/脚本 + docs/README/plan） |

即：**"增量 2 不碰模型/场景"这一条现在是可核验的差分事实**，不再是"用重抓的 golden 掩盖"（上轮 D5 的核心问题已解决）。仅剩文档口径细节：报告表格同时出现"增量 2 小计 35 个文件"与"127 + 31 = 158"，两者分别指"含改动的差分文件数"和"仅新增文件数"，建议补一句说明以免读者对不上。

---

## 5. D6：`e=1` 弹跳能量漂移

用仓库同款 `bounceConfig`（m=1、r=0.2、y₀=5、g=9.8、e=1、4 s / 400 采样）复跑：

| solver | substeps=1 | 2 | 4 | 8 | 16 |
| --- | --- | --- | --- | --- | --- |
| Euler drift (J) | 3.3906 | 1.2225 | 0.6235 | 0.4431 | 0.2337 |
| RK4 drift (J) | 0.98 | 0.0244 | 0.0244 | **0.1433** | 0.0838 |

- 与交付证据 `evidence/free-lab-boundaries.md` 的表逐位一致；
- **"不单调"成立**：RK4 在 substeps=8 处漂移反而上升到 0.1433 J（Euler 单调下降），根因是触地事件被量化到内部步边界后"命中步数"随 h 变化；
- 测试断言与实测同口径：最粗档 `|末−E₀|/E₀` 实测 Euler **6.92%**、RK4 **2.0%**，断言 `<10%` ✅；加密 16 倍后 drift 比实测 Euler **14.5×**、RK4 **11.7×**，断言 `≥3×` ✅；
- 告警文案已同步："…提高 substeps 通常可减小（**含碰撞/触地的配置因事件时间量化，不保证单调**）"，与"不单调"结论一致，未再声称单调收敛。

---

## 6. 门禁与回归

| 项 | 实测 | 判定 |
| --- | --- | --- |
| **`npm run precheck`** | **EXIT=1**：`eslint` 在 `scripts/wp07-inc2-fix-evidence.mjs:79` 报 **1 error**（`no-useless-assignment`，`let strictMessage = '';` 初值未被使用）；`prettier --check` 同文件 **格式不通过** | **FAIL** |
| 交付的 `precheck.log` | 显示 `EXIT=0`、19 warnings、**不含**该脚本任何输出 → **日志早于脚本加入，属陈旧证据** | 需重跑 |
| 其余门禁（逐项跑） | typecheck ✅、check:docs（57 文件 0 断链）✅、sweep:test（289 文件 0 空转）✅、core **1411** ✅、viz **2591** ✅、test:bridge ✅、count:check ✅、build:viz ✅、check:bundle ✅、check:publish ✅、selfcheck **11/11** ✅ | PASS |
| 测试总数 | **4002**（1411 / 142 文件 + 2591 / 144 文件），`count:check` 与 README/plan 13 个数字 3 处标记一致 | PASS |
| 删断言 / skip / 放宽 | 两个被改测试文件**只有新增行**（`it` 36→40、`expect` 167→187，删除行 **0**），另新增 `free-lab-boundaries.test.ts`（6 例 / 31 条 `expect`）；全仓 `.skip/.only/.todo/.fails` = **0**；Euler 0.9–1.15、RK4 3.8–4.25、摩擦停止距离 <1% 等旧阈值原样保留 | PASS |

**最小修复验证**：仅把 `let strictMessage = '';` 改成 `let strictMessage;`，`eslint` 单文件退出码即 **0**；再 `prettier --write` 该文件即可让 `precheck` 归零。两处都在**证据脚本**里，不触及 `physics-core` / `visualization` 任何产品代码与测试断言。

> 该失败在**第二次全新 `npm ci`** 的检出（`/tmp/fix3`）上复现：`npm run lint` → `✖ 20 problems (1 error, 19 warnings)`，`prettier --check "scripts/**/*.{mjs,cjs,js}"` → 1 文件不合规。非本机缓存或环境差异。

---

## 7. 遗留与建议

| 编号 | 级别 | 内容 | 处置 |
| --- | --- | --- | --- |
| R1 | **必修** | `precheck` 退出码 1（新增证据脚本 lint + prettier）；CI 会红 | 改 1 行 + `prettier --write`，重跑 precheck 到 0，刷新 `evidence/precheck.log` |
| R2 | 建议 | D1 断言用 `2 * Number.EPSILON` 绝对界（=2 ulp@1.0），对 `|x|<1` 相对偏松 | 改逐分量 ulp 距离断言（实测 2 可过），或文案写"2 ulp @1.0" |
| R3 | 建议 | 报告表格"增量 2 小计 35"与"127+31=158"并列易误读 | 补一句"35 = 31 新增 + 4 修改；127 已含这 4 个修改文件" |
| R4 | 说明 | `f96db72` 不在本浅克隆，无法执行原命令 | 已用等价口径（旧交付→新交付）验证为 0；建议报告注明等价验证方法 |

其余上轮缺陷（D1 表述、D2 可证伪性、D3 退化锁定、D4 未知字段、D5 范围声明）**均已修复并有测试/文档落地**：D1 的数字写进测试与报告、D2 有 3 条渲染边界用例、D3 的阶数断言（1.000±0.01）同时锁住退化、D4 双模式 + 文档口径、D5 差分可核验。

---

## 8. NOT_TESTED

| # | 未测项 | 原因 |
| --- | --- | --- |
| 1 | 浏览器 / Playwright / 前端渲染 | 本增量无 UI |
| 2 | `scripts/verify-*.cjs` 冒烟（3D / render / guidance / ocr / playback） | 不在 precheck 内，未执行 |
| 3 | GitHub CI 实跑、Pages 生产预览 | 无远端权限 |
| 4 | Node 24 / 26 跨版本逐位一致 | 本机仅 v22.23.4（D1 的"14/301"在其它 V8 上可能有别，测试未锁点数，属正确的设计取舍） |
| 5 | 3D / 组合实验台路径 | 与增量 2 无关 |
| 6 | 前序 WP02 的 4 个模型修复物理正确性 | 只确认"不再由增量 2 引入"，修复本身未复核（属前序验收范围） |
| 7 | `precheck` 失败后的完整重跑 | 需先接受 R1 修复，本次按只读原则未改脚本 |

---

## 9. 证据索引

| 文件 | 内容 |
| --- | --- |
| [precheck.log](./evidence/precheck.log) | 全门禁实跑：lint 1 error → `EXIT=1` |
| [gate-lint-format.txt](./evidence/gate-lint-format.txt) | eslint / prettier 原文 + 最小修复验证 |
| [test-counts.txt](./evidence/test-counts.txt) | 1411 + 2591 = 4002，count:check 一致 |
| [selfcheck.log](./evidence/selfcheck.log) | 其余门禁（含 selfcheck 11/11） |
| [d2-mutation.log](./evidence/d2-mutation.log) | 渲染边界变异：3 红 → 还原 35 绿 |
| [d1-d6.txt](./evidence/d1-d6.txt) | D1 差异分布/ulp 距离/阶数、D6 十秒弹跳漂移表 |
| [d6-bounce.txt](./evidence/d6-bounce.txt) | D6 仓库同款 bounceConfig 复现表（含"不单调"） |
| [d4.txt](./evidence/d4.txt) | D4 严格拒绝 5 路径 / ignore ignoredPaths / 指纹口径 |
| [scope.txt](./evidence/scope.txt) | 158=127+31、三目录 0 差异、vs fa8d487 的 7 个前序文件 |
| [assertions.txt](./evidence/assertions.txt) | 断言只增不删（247→255）、skip=0、旧阈值保留 |
| [scripts/](./scripts) | 可复跑脚本：`delta-d1-d6.mjs`、`delta-d4.mjs`、`d6-bounce.mjs`、`d2-mutation.sh` |

> 复跑校验：在**另一份全新检出**（`fa8d487` + 同一补丁 + `npm ci` + `build:core`）上执行 `REPO=<检出目录> node scripts/delta-*.mjs`，三份输出与 `evidence/` 中保存的 `d1-d6.txt`、`d4.txt`、`d6-bounce.txt` **逐字节一致**（指纹同为 `4e495d1602a0ca92`）。
