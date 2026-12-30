# 第三阶段 Delta 复核报告 · C12 与关键帧越界修复（只读）

- 被测补丁：`/home/trae/shared/stage3/fix/merged-cumulative.patch`（**108 文件**）
- 基线：`fa8d487`；对照版：`/home/trae/shared/stage3/merged/merged-cumulative.patch`（上一版，106 文件）
- 复现方式：两棵隔离 worktree（`/tmp/fix-tree`、`/tmp/old-tree`）分别应用新/旧补丁，`fa8d487` 本体未改动
- 运行环境：Node v22.23.4 / Playwright Chromium（3D=ANGLE+SwiftShader）

---

## 1. 结论

| 项目 | 结论 |
| --- | --- |
| 补丁 apply / 交付面 | **PASS**（`git apply --check` 与 `git apply` 均退出码 0；108 = 46 新增 + 62 修改；无 `deliverables/`、`evidence/`、`.rej`） |
| Delta 范围 | **PASS**（相对上一版只多 2 个新文件 + 8 个改动文件，其中 6 个新增测试；无 physics-core、无 skip、无阈值放宽） |
| C12 2D 板书截图导出 | **PASS（修复后行为正确）**；⚠️ 同时**撤回上一轮对该项的 FAIL 判定**：修复前在 2D 模式下导出同样是 `_board.png`，我上一轮是在 3D 模式下测试导致的误判（详见 §3.3） |
| 关键帧越界 | **PASS（真实修复，前后对照成立）** |
| 门禁 | **PASS**（precheck 退出码 0；**3897** 测试；count 一致；selfcheck 11/11；首屏与预发布体积未变） |
| **WP06 最终判定** | **PASS** |
| **第三阶段是否可进 WP07** | **可以进入**，无阻断项 |

---

## 2. Delta 范围核对（只多出 2 处修复 + 6 个测试）

文件集合：`106 → 108`，**只新增 2 个文件**，无删除：

```
+ visualization/src/analysis/analysisScreenshot.ts
+ visualization/tests/analysis/analysis-screenshot.test.ts
```

内容改动 8 个文件，逐文件归类如下（逐文件 `git hash-object` 比对两棵树得到，见 `evidence/delta/delta-files.txt`）：

| 文件 | 归属 | 改动性质 |
| --- | --- | --- |
| `visualization/src/analysis/analysisScreenshot.ts` | C12 | 新增：按 `data-render-mode` + 画布来源判定截图对象，三种原因文案 |
| `visualization/src/components/analysis/AnalysisWorkbench.tsx` | C12 | 改：改用 `resolveScreenshotTarget()`，文件名 `_board.png`/`_chart.png` 与提示由来源决定 |
| `visualization/src/components/workbench/SceneStage.tsx` | C12 | 改：舞台暴露 `data-render-mode="2d" | "3d"` |
| `visualization/tests/analysis/analysis-screenshot.test.ts` | C12 测试 | 新增 4 个用例 |
| `visualization/tests/analysis/analysis-workbench.test.tsx` | C12 测试 | 新增 1 个用例 |
| `visualization/src/scenes/teachingFlow.ts` | 关键帧 | 新增「关键帧超出时长」判定与提示文案 |
| `visualization/src/components/guidance/ClassroomScriptPanel.tsx` | 关键帧 | 改：列表标注实际时刻、定位提示改为真实落点 |
| `visualization/tests/guidance/classroom-script-panel.test.tsx` | 关键帧测试 | 新增 1 个用例 |
| `README.md` / `docs/plan.md` | 计数 | `3891 → 3897`（viz 2576/142 → 2582/143） |

**6 个新增测试**：`analysis-screenshot.test.ts` 4 个 + `analysis-workbench.test.tsx` 1 个 + `classroom-script-panel.test.tsx` 1 个 = **总测试 3891 → 3897**，与 `count:check` 一致。

**范围外零改动**：`physics-core/**` 0 文件；`scripts/**`、`.github/**`、`check-bundle-size.mjs` 0 改动（因此不存在阈值放宽）；`it.skip/todo/only` 两棵树均为 **0**；新增 delta 内**没有**删除任何 `expect(...)` 行。

---

## 3. C12：2D 板书截图导出

### 3.1 修复后实测（真实页面点击 + 打开产物）

脚本：[verify-c12.cjs](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts/verify-c12.cjs)，结果：[results-fix.json](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/c12/results-fix.json)

| 检查 | 实测 | 判定 |
| --- | --- | --- |
| 2D 模式导出文件名 | `projectile_board.png` | PASS |
| PNG 合法性 | 签名 `89504e470d0a1a0a`，IDAT 可 inflate，有 IEND，**826×413** 与板画布 `826×413` 完全一致（`data-render-mode=2d`） | PASS |
| 提示文案 | 「已导出 2D 板书截图」 | PASS |
| 与图表导出字节不同 | board `826×413 / sha 164b3e275a…` ≠ chart `640×400 / sha c85da1575d…` | PASS |
| 3D 模式导出 | `projectile_chart.png` 640×400，提示「已导出分析图表截图（3D 画布未开启 preserveDrawingBuffer，无法直接截取）」 | PASS |
| console / page error | 0 | PASS |

产物可直接打开：[fix-export-2d.png](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/c12/fix-export-2d.png)（2D 板书）、[fix-export-3d.png](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/c12/fix-export-3d.png)（图表回退）。

多场景复跑（同脚本）：单摆 `simple-pendulum_board.png 826×413`、全息照相 `hologram_board.png 826×413`，均与各自板画布同尺寸；α 散射在同一路径下也可打开分析面板（该次批跑超时是我的脚本在切场景后点击过早，手工复探 `has workbench=1` 正常，非产品问题）。

### 3.2 回退提示是否"只在应当回退时出现"

| 分支（`analysisScreenshot.ts:30-36`） | 条件 | 提示 | 本轮验证 |
| --- | --- | --- | --- |
| `board` | `mode !== '3d'` 且 `.canvas-wrapper canvas` 有效 | 「已导出 2D 板书截图」 | **运行时 PASS**（抛体/单摆/全息） |
| `chart`（3D） | `mode === '3d'`（或存在 3D 画布） | 「3D 画布未开启 preserveDrawingBuffer…」 | **运行时 PASS**（抛体 3D） |
| `chart`（无板画布） | 非 3D 模式但取不到有效板画布 | 「当前画面未检测到可截取的 2D 板书画布」 | 单测覆盖（`analysis-screenshot.test.ts:64`）；真实 UI 不可达（2D 必有板画布），记 **NOT_TESTED（UI 路径）** |

判定：**不再恒真**，三种原因分别可达/可解释，且 3D 原因只在 3D 时出现。

### 3.3 重要更正：上一轮 C12 FAIL 是误判（撤回）

用**同一脚本**在修复前的树上执行，并显式切到 2D 模式：

| 树 | 2D 模式实测 | 3D 模式实测 |
| --- | --- | --- |
| 修复前（旧补丁） | `projectile_board.png` 826×413，「已导出 2D 板书截图」**（正常）** | `projectile_chart.png` 640×400 + preserveDrawingBuffer 原因 |
| 修复后（新补丁） | `projectile_board.png` 826×413（同上） | 同上 |

DOM 探针（`evidence/delta/dom-mode-probe.txt`）解释了原因：

```
3D 模式: has3dStage=true,  has3dCanvas=true,  hasWrapper=false, canvas 826x690
2D 模式: has3dStage=false, has3dCanvas=false, hasWrapper=true,  canvas 826x413
```

即 **2D 模式下 `.projectile-3d-stage` 根本不存在**，旧守卫 `if (document.querySelector('.projectile-3d-stage')) return null` 在 2D 下并不会误判；而进入场景时默认是 **3D 器材模式**，此时回退导出图表本就是**正确行为**。

我上一轮验收在该场景直接点「导出截图」，没有先切 2D，把"3D 下正确回退"误判成了"2D 分支恒不可达"，据此给出的 WP06 = PARTIAL 与"C12 死代码"结论**作废**。

对本次补丁的评价：C12 改动是**行为等价的健壮性重构**（显式 `data-render-mode`、精确原因文案、4 个回归测试），没有引入回归；其中"常驻 3D 容器"的注释与实际 DOM 不符（2D 时容器已卸载），但新判据（模式 + 画布来源 + 画布尺寸校验）本身更严谨，可保留。

---

## 4. 关键帧越界：真实修复（前后对照）

脚本：[verify-keyframe.cjs](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts/verify-keyframe.cjs)

| | 修复前（旧补丁） | 修复后（新补丁） |
| --- | --- | --- |
| 列表文案 | `落地 t = 2 s 势能最小，动能最大。` | `落地 t = 2 s（超出时长，实际 1.43 s） 势能最小，动能最大。` |
| 点击「定位」后提示 | 「已定位到 t = 2 s」**（与实际不符）** | 「关键帧 t = 2 s 超出本段时长 1.43 s，已定位到 t = 1.43 s」 |
| store `currentTime` | 1.4285714285714286 s | 1.4285714285714286 s |
| 判定 | FAIL | **PASS** |

夹取行为与物理一致（`tGround = 1.4286 s`），且不再出现「已定位到 t = 2 s」的虚假声明。上一轮 24 节扫描中仅此 1 节存在该问题，其余 23 节未受影响。

---

## 5. 门禁（新补丁）

`npm ci` → `npm run build:core` → `npm run precheck`：**退出码 0**。日志：[fix-precheck.log](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/gate/fix-precheck.log)

| 层 | 结果 |
| --- | --- |
| typecheck / lint / format / docs / sweep | PASS |
| 单元测试 | core **1315 / 135** + viz **2582 / 143** = **3897**（上一版 3891，+6 与 delta 相符） |
| count:check | `visualization: 2582 tests passed (143 files)` / `Total: 3897`，与实测一致 |
| build:viz + check:bundle | 首屏 15.5/70 kB；`vendor-recharts 117.0/120 kB`；`GraphPanel 3.2/20 kB`（与上一版完全相同，未放宽） |
| check:publish | `packed 582.2/976.6 kB`、`unpacked 2795.0/4882.8 kB`（未变） |
| selfcheck | **11 层 11 PASS / 0 FAIL** |
| diff 审查 | 0 处 `skip/only`；delta 内 0 行删除 `expect`；无门禁脚本改动；`physics-core` 0 文件 |

---

## 6. 最终判定

| 项 | 判定 |
| --- | --- |
| 补丁 108 文件 apply / 交付面 | PASS |
| Delta 仅含 2 处修复 + 6 测试 | PASS |
| C12（2D 板书导出 / 3D 回退原因） | PASS（同时撤回上一轮误判） |
| 关键帧越界（机械能守恒） | PASS |
| 门禁（3897 / count / selfcheck / 无删断言） | PASS |
| **WP06** | **PASS** |
| **第三阶段 → WP07** | **可以进入**，无阻断项 |

**遗留（不阻断）**

- 3D 场景仍回退导出图表（WebGL 未开 `preserveDrawingBuffer`）：设计限制，已在提示中说明。
- 「未检测到可截取的 2D 板书画布」分支真实 UI 不可达，仅单测覆盖。
- `vendor-recharts` 117.0/120 kB，余量 3 kB，recharts 升级需同步调预算。

**NOT_TESTED（不计 PASS）**：远端 CI/Pages 部署、生产构建产物的浏览器验收、真实 GPU、触屏真机、上述"无板画布"UI 路径、Node 26 运行时。

---

## 7. 复现

```bash
git worktree add --detach /tmp/fix-tree fa8d487
cd /tmp/fix-tree && git apply /home/trae/shared/stage3/fix/merged-cumulative.patch
npm ci && npm run build:core && npm run precheck        # 退出码 0，3897 tests，selfcheck 11/11

cd visualization && npx vite --port 3000 --strictPort --host 127.0.0.1

# C12（2D/3D 两模式）、多场景、关键帧
NODE_PATH=/tmp/fix-tree/node_modules TAG=fix BASE_URL=http://127.0.0.1:3000/ node verify-c12.cjs
NODE_PATH=/tmp/fix-tree/node_modules TAG=fix BASE_URL=http://127.0.0.1:3000/ node verify-keyframe.cjs
NODE_PATH=/tmp/fix-tree/node_modules BASE_URL=http://127.0.0.1:3000/ node verify-c12-multi.cjs
# 对照（旧补丁树，端口 3100）
NODE_PATH=/tmp/fix-tree/node_modules TAG=old FORCE_2D=1 BASE_URL=http://127.0.0.1:3100/ node verify-c12.cjs
```

## 8. 证据

| 路径 | 内容 |
| --- | --- |
| [evidence/delta/old-patch-files.txt · fix-patch-files.txt · delta-files.txt](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta) | 106/108 文件清单与逐文件 delta（8 改 + 2 新增） |
| [evidence/delta/c12/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/c12) | 修复前/后两树导出的 `_board.png`、`_chart.png` 与结果 JSON |
| [evidence/delta/keyframe/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/keyframe) | 修复前后关键帧提示与 currentTime 对照 JSON |
| [evidence/delta/dom-mode-probe.txt](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/dom-mode-probe.txt) | 2D/3D 模式舞台 DOM 探针（判定上一轮误判的直接证据） |
| [evidence/delta/gate/fix-precheck.log](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/evidence/delta/gate/fix-precheck.log) | precheck 全量日志（3897 / count / bundle / publish / selfcheck） |
| [scripts/](computer:///workspace/physical-modelvis-r9lozunh/deliverables/stage3-review/scripts) | 本轮新增脚本：verify-c12 / verify-c12-multi / verify-keyframe / probe-dom |
