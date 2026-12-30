# WP07 增量 2 · 最终 delta 复核（fix2）

> 对象：`/home/trae/shared/stage4/wp07-inc2-fix2/wp07-inc2-cumulative.patch`（**158 文件，+28822 / −2194**，`sha256sums.txt` 4/4 OK）
> 基线：干净 `fa8d487` 独立 worktree（`/tmp/fix4`）→ `git apply` → `npm ci` → `npm run build:core`
> 形态：**只读**；`precheck` 由我自己跑（不看交付日志）；业务代码零改动
> 环境：Node v22.23.4 / npm 10.9.9 ｜ 2026-12-30

---

## 0. 结论

| 复核项 | 判定 | 要点 |
| --- | --- | --- |
| **1. 自跑 `precheck` 到 0；eslint/prettier 对该脚本均 0；无 ignore/删脚本** | **PASS** | 我本机 `PRECHECK_EXIT=0`；`eslint`/`prettier --check` 单文件均 `EXIT=0`；`eslint.config.mjs` 的 ignores 只有 node_modules/dist/coverage/.scratch/*.config.*，无 `scripts` 豁免；脚本仍在且是**重构**（129→140 行，新增 `describeStrictOutcome()`），三条证据文件仍照写 |
| **2. 交付 `evidence/precheck.log` 是否为修复后重生成** | **PASS（有边界）** | 与 fix1 旧日志**不是同一份**（规范化后 666 行差异、1413→1315 行）；新日志 `✖ 19 problems (0 errors, 19 warnings)` + `All matched files use Prettier code style!`，覆盖 lint 与 format:check 两个阶段；另有 `fix2-lint.log` 定向执行该脚本 `EXIT=0 / EXIT=0` |
| **3. D1 改为逐分量位模式 ulp、断言 `maxUlp ≤ 2`；实测 14/301、首差 2、最大 2 ulp** | **PASS** | 断言实现为 `DataView.getBigInt64` 位模式距离、逐分量求 `maxUlp`、`expect(maxUlp).toBeLessThanOrEqual(2)`；我复算 **14/301、首差索引 2、最大绝对差 2.220446e-16、最大 ulp 距离 2** |
| **4. 127+31=158 与"增量 2 小计 35"口径自洽；+28822/−2194** | **PASS** | 报告 §2.1 增了"两个口径别混用"引用块，解释 4 个文件重复计数；`+28822/−2194` 与 `git apply --stat` 完全一致；fix1→fix2 实测只动 **3 个文件**，158 未膨胀 |
| **5. 干净检出：自由实验台 55/55、4002、count 一致、golden 9/9、无删断言/放宽** | **PASS** | 55 = 9+11+29+6 全过；1411 + 2591 = **4002**；`count:check` 13 个数字 3 处标记一致；golden **9/9**；252 个测试文件 **无一处 expect 减少**，`.skip/.only/.todo/.fails` = **0** |

**增量 2 最终判定：PASS。**
**能否进 UI 增量：可以**（无阻塞项；下列 N1/N2 为文案级建议，不影响准入）。

---

## 1. 门禁（我自己跑，不看交付日志）

```
$ cd /tmp/fix4 && npm run precheck
> build:core → typecheck → lint → format:check → check:docs → sweep:test → test → test:bridge
  → count:check → build:viz → check:bundle → check:publish → selfcheck
✖ 19 problems (0 errors, 19 warnings)          ← lint（0 error，与 fix1 的 1 error 相比已清）
All matched files use Prettier code style!     ← format:check
 Test Files  142 passed (142)  /  Tests  1411 passed (1411)     ← physics-core
 Test Files  144 passed (144)  /  Tests  2591 passed (2591)     ← visualization
✅ 文档测试数与实跑一致 (13 个数字, 3 处标记)
✅ 发布 dry-run 检查通过   ✅ 全部物理自检通过
PRECHECK_EXIT=0
```

| 定向检查 | 结果 |
| --- | --- |
| `npx eslint scripts/wp07-inc2-fix-evidence.mjs` | `EXIT=0` |
| `npx prettier --check scripts/wp07-inc2-fix-evidence.mjs` | `All matched files use Prettier code style!`，`EXIT=0` |
| ignore 逃逸 | 无 `.eslintignore`；`eslint.config.mjs` ignores = `node_modules/**`、`**/node_modules/**`、`**/dist/**`、`**/coverage/**`、`.scratch/**`、`**/*.config.*`；`.prettierignore` = dist/node_modules/`*.md` |
| 是否删脚本 | 未删。与 fix1 版对比：`let strictMessage = ''` + 两处赋值 → `describeStrictOutcome()` 函数（返回值），另有 prettier 换行与文件末尾补换行；**三条证据输出（`contract-invariants.log` / `config-roundtrip.log` / `solver-unavailable.log`）照旧写出**，未删任何检查行 |

## 2. 交付日志的新鲜度

| 判据 | 旧（fix1 包） | 新（fix2 包） |
| --- | --- | --- |
| 行数 | 1413 | 1315 |
| lint 结果 | `19 problems (0 errors, 19 warnings)` | 同 |
| format:check | `All matched files` | 同 |

- **不是复制**：归一化路径/耗时后两份日志仍有 **666 行差异**（测试执行顺序、用例清单排布不同），是两个独立 run。
- **逻辑闭环**：fix1 的树真实跑 precheck 必然输出 `20 problems (1 error, ...)`；新日志是 `0 errors`，所以该 run 只可能发生在**脚本修好之后**的树上。
- **补强证据**：`evidence/fix2-lint.log` 定向执行 `eslint` + `prettier --check` 该脚本，`EXIT=0 / EXIT=0`。
- **边界（如实说明）**：`precheck.log` 内不含"被检查文件名"清单（eslint 只打印有问题的文件），因此单看该日志无法**正面**证明该脚本被 lint；这一点由"0 error 反推 + 定向日志 + 我自己的独立 run"三者共同成立，我判定 PASS。

## 3. D1：逐分量 ulp

### 3.1 断言实现（[free-lab-solver-compare.test.ts](file:///tmp/fix4/physics-core/tests/accuracy/free-lab-solver-compare.test.ts#L282-L308)）

```ts
const buffer = new DataView(new ArrayBuffer(8));
const ulpDistance = (p: number, q: number): number => {
    if (p === q) return 0;
    buffer.setFloat64(0, p);
    const a = buffer.getBigInt64(0);
    buffer.setFloat64(0, q);
    const b = buffer.getBigInt64(0);
    return Number(a > b ? a - b : b - a);
};
// 逐分量（position.x/y、velocity.x/y）取最大
expect(maxUlp).toBeLessThanOrEqual(2);
```

真正的 float64 位模式距离、逐分量、上界 2 —— 与要求的形态一致，旧的 `2 * Number.EPSILON` 绝对界已被**替换**（不是并列保留）。

### 3.2 我复算的实测值

| 声明 | 实测 | 结论 |
| --- | --- | --- |
| 索引 0/1 逐位相同 | `Object.is` 全等 | ✅ |
| 从索引 2 起 14/301 点不同 | 14 个：`2,3,4,5,6,29,30,31,32,33,34,35,36,58` | ✅ |
| 首差索引 2 | 2 | ✅ |
| 最大绝对差 2.22e-16 | `2.220446e-16` | ✅ |
| 最大 2 ulp | `maxUlp = 2`（索引 3，`x=0.11941199999999999` vs `0.11941200000000002`，该量级 `ulp=2.65e-17`） | ✅ |
| 阶数 1.000±0.01 | `1.000047 / 1.000094 / 1.000188 / 1.000106`，Euler 与 RK4 同值 | ✅ |

### 3.3 是否变成变相放水

**没有。** 理由：
1. 实测 `maxUlp = 2`，若收紧到 `≤1` 测试就会红 —— 2 是"能过的最紧整数界"，不是事后找的宽界；
2. 同一用例里另有两条更硬的断言：`maxPositionError` 两算法到 **12 位小数一致**、收敛阶 **1.000±0.01**（四阶不占优），任一条被破坏都会红；
3. 旧绝对的 `2·EPSILON` 界在 `|x|<1` 的分量上其实**更松**（例：x≈0.12 处 2 ulp 仅 5.3e-17，旧界允许到 4.4e-16 ≈ 16.7 ulp），所以这次是把口径**改严**而非放宽。

### 3.4 残留文案不一致（N1/N2，不影响判定）

- **N1**：三处措辞互不一致 —— 测试内联注释写"实测最大 ulp 距离 = 2（**对应绝对差 2.22e-16**）"，但 2 ulp 实际出现在 `x≈0.1194`（绝对差 2.78e-17），而 2.22e-16 是 **1 ulp @1.0**；文件头注释与报告 D1 行仍写"**最大 1 ulp**"。建议统一为"最大绝对差 2.22e-16（=1 ulp@1.0）；最大 ulp 距离 2（出现在 x≈0.12）"。
- **N2**：ulp 界是相对判据，在 `|x|≈3.2 m` 处 2 ulp = 8.9e-16，绝对上比旧的 4.4e-16 略松；但实测未用到任何余量（最大 2 ulp 落在小量级分量），且相对口径本身是"只差机器精度"的正确表述。

## 4. 范围口径

- `git apply --stat`：**158 files changed, 28822 insertions(+), 2194 deletions(-)** —— 与报告 §2.1 完全一致。
- 报告 §2.1 表格：前序 108 + 增量 1 新增 19 = **127**；增量 2 新增 31 + 修改已验收 4（`README.md`、`docs/plan.md`、`index.ts`、`errors/index.ts`）= **35**；并集 **158 = 127 + 31**；并附"两个口径别混用"说明，解释了那 4 个文件为何只在 35 里计、不重复计进 158。**自洽。**
- 实测反证：fix1 交付树 → fix2 交付树，全树只有 **3 个文件**差异（`WP07-INCREMENT2-REPORT.md`、`free-lab-solver-compare.test.ts`、`scripts/wp07-inc2-fix-evidence.mjs`）。即本次修复没有把 158 撑大，也未新增第 4 个改动面。
- `f96db72` 在本浅克隆仍不可达，故报告里那 4 条 `git diff f96db72 HEAD` 命令我无法逐字执行；**等价口径**（fix1 交付树 → fix2 交付树）已验证 models/scenes/physics 三目录 0 差异。

## 5. 回归

| 项 | 实测 |
| --- | --- |
| 自由实验台 | **55/55**：`free-lab-analytic`(9) + `free-lab-solver-compare`(11) + `experiment-contract`(29) + `free-lab-boundaries`(6) |
| 全量 | **4002** = physics-core **1411**（142 文件）+ visualization **2591**（144 文件），0 失败 |
| count 一致 | `npm run count:check` → `✅ 文档测试数与实跑一致 (13 个数字, 3 处标记)` |
| golden | `visualization/tests/accuracy/solver-golden-parity.test.ts` → **9/9 passed** |
| 无删断言 | 252 个测试文件逐一比对 `fa8d487`：**expect 数量下降的文件 = 0**；唯一被改的测试文件是 `free-lab-solver-compare.test.ts`，改动全为新增实现 + 收紧断言 |
| 无 skip / 放宽 | `.skip/.only/.todo/.fails` 全仓 **0**；Euler 0.9–1.15、RK4 3.8–4.25、摩擦停止距离 <1%、弹跳 ≤10% / ≥3× 等阈值原样 |

## 6. NOT_TESTED

| # | 未测 | 原因 |
| --- | --- | --- |
| 1 | 浏览器 / Playwright / 前端像素 | 本增量无 UI |
| 2 | `scripts/verify-*.cjs` 五件套 | 不在 precheck 内，未执行 |
| 3 | GitHub CI 与 Pages 生产预览 | 无远端权限 |
| 4 | Node 24 / 26 跨版本 ulp 分布 | 本机 v22.23.4；测试刻意只锁上界不锁"必有点差异"，属正确取舍 |
| 5 | 3D / 组合实验台 | 与增量 2 无关 |
| 6 | 前序 WP02 四个模型修复的物理正确性 | 只确认增量 2 未再改动它们 |

## 7. 证据

| 文件 | 内容 |
| --- | --- |
| [my-precheck.log](./evidence/my-precheck.log) | 我自跑的全量 precheck（1322 行，`PRECHECK_EXIT=0`） |
| [gate-summary.txt](./evidence/gate-summary.txt) | 各阶段与关键判据摘录 |
| [gate-targeted.txt](./evidence/gate-targeted.txt) | 该脚本 eslint/prettier 单跑、ignore 配置、全树 3 文件差异 |
| [d1-ulp.txt](./evidence/d1-ulp.txt) | D1 实测（14/301、首差 2、maxUlp 2）与断言源码 |
| [regression.txt](./evidence/regression.txt) | 55/55 与 golden 9/9 实跑输出 |
| 包内 `evidence/precheck.log`、`fix2-lint.log` | 交付方生成的门禁日志（本报告 §2 已交叉验证其新鲜度） |
