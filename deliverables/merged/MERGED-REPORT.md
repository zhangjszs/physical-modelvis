# 阶段 2 合并报告 · WP04（2D 板书体系）× WP05（3D 器材与交互）

> 仓库：`physical-modelvis`（PhysVis）
> 分支：`trae/agent-0ed75c0b15944453`（本地提交，未推送）
> 报告时间：2026-12-29
> 合并提交：`3f373a3 merge(wp05): 合并 3D 器材交互升级与 WP04 2D 板书体系`

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| WP05 补丁应用 | 22 改动 + 8 新增文件全部落地；仅 `README.md`、`docs/plan.md` 冲突（测试计数行） |
| 冲突处理 | 取并集后由 `npm run count:sync` 依实测重写，**无**源码/测试冲突，**无**删除测试，**无**放宽门禁 |
| `npm run build:core` | **退出码 0** |
| `npm run precheck` | **退出码 0**（lint / tsc / 3826 测试 / bundle / docs / 自检 11 层全 PASS） |
| 测试总数 | **3826**（core 1315 / 135 文件 + viz 2511 / 136 文件）：WP05 合并 3825 + 第二阶段 P2 回归 1 例 |
| WP05 33 例 | 4 个测试文件 **33/33 通过**（单独复跑确认） |
| 3D 浏览器验收 | **37 / 37 通过**（24 核心场景 smoke + 直接拖拽 + 20 轮上下文回收 + 40 次切场 + 上下文丢失恢复 + 读数坞 + 无 WebGL 负向回退） |
| 2D 浏览器验收 | 15 个精修场景、六档视口、深浅主题共 **66 次采集**；与 WP04 基准截图 **60/60 逐字节一致**，零回归 |
| 累积补丁 | `merged-cumulative.patch`：88 文件 / +11082 / −1997（含 P2 修复），**已在干净 `fa8d487` 工作树 `git apply` 通过** |

---

## 2. 基线与提交链

| # | 提交 | 内容 |
| --- | --- | --- |
| 0 | `fa8d487` | **stage1 基线**（任务书指定起点） |
| 1 | `1bb0efe` | 应用 WP02/WP03 累积补丁（作为 WP04/WP05 的公共基线） |
| 2 | `f3d6d81` | WP04：2D 板书布局与视觉语言统一（15 场景 + 168 测试） |
| 3 | `b94b13c` | WP04 交付物与前后截图入库（证据目录） |
| 4 | `3f373a3` | **WP05 合并**：3D 直接操作、测量真实化、渲染可靠性（27 文件 / +2824 / −334） |

合并使用 `git apply --reject`；`README.md`、`docs/plan.md` 生成 `.rej` 后按并集重解，`.rej` 已删除且未入库。

---

## 3. 冲突解决（摘要，详见 `conflict-resolution.md`）

唯一冲突是**测试计数标记行**，两侧数值都来自各自基线、均不适用于合并结果：

```
WP05 基线 viz 2309 + WP04 的 168 例 = 2477（WP04 侧）
                  + WP05 的  33 例 = 2510（合并实测）  → 1315 + 2510 = 3825 = 3792 + 33
```

因此既不采用 WP04 的 `2477/3792`，也不采用 WP05 补丁里的 `2342/3657`，改由 `npm run count:sync` 读取真实统计重写，`count:check` 在 precheck 中通过。**源码与测试零冲突**：WP05 未触碰 `visualization/src/rendering/**`、`boardLayout`、`boardKit`、`SimulationCanvas`，WP04 未触碰 `components/simulation3d/**`。

语义并集：2D 布局体系（WP04）+ 3D rig/工作台/store/样式增量（WP05）同时存在；WP04 的 168 例板书测试与 WP05 的 33 例 3D 测试全部保留。

---

## 4. 构建与门禁

### 4.1 命令与退出码

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm run build:core` | **0** | `tsc` 无输出 |
| `npm run precheck` | **0** | 见下 |

`precheck` 链（`build:core → typecheck → lint → format:check → check:docs → sweep:test → test → test:bridge → count:check → build:viz → check:bundle → check:publish → selfcheck`）全部通过：

- 测试：`physics-core: 1315 tests passed (135 files)` / `visualization: 2511 tests passed (136 files)` / `Total: 3826 tests passed`
- 首屏包体积：`14.6 kB / 预算 70 kB`（检查通过）
- 懒 chunk：`SimulationCanvas-DU2P8bcB.js: 107.3 kB / 预算 115 kB`、`webglCapability-w_NzZobk.js: 0.8 kB / 预算 60 kB`，51 个懒 chunk 全部达标
- 发布检查：`packed 582.2 kB / 上界 976.6 kB`、`unpacked 2795.0 kB / 上界 4882.8 kB`
- 物理自检：**11 层 11 PASS / 0 FAIL**（L9 跨场景 696 例）

### 4.2 测试增量核对

| 来源 | 用例数 | 说明 |
| --- | --- | --- |
| WP04 板书测试 | 168 | 合并后仍在，全部通过 |
| WP05 新增 | 33 | `rig-drag-contract` 12 + `webgl-capability` 10 + `stage-measure` 7 + `stage-interaction` 4 |
| 第二阶段 P2 回归 | 1 | `board-scenes-layout`：板书公式系数代回 = 引擎 `maxValues.k` = 同屏读数 |
| 合计 | 3792 → **3826** | WP05 合并 3825 + P2 回归 1；满足"不少于 3792 且包含 WP05 的 33 例" |

单独复跑证据（`npm exec -w visualization -- vitest run ...`）：

```
✓ tests/rendering/webgl-capability.test.ts (10 tests)
✓ tests/rendering/stage-interaction.test.ts (4 tests)
✓ tests/rendering/rig-drag-contract.test.ts (12 tests)
✓ tests/rendering/stage-measure.test.ts (7 tests)
Test Files 4 passed (4) · Tests 33 passed (33)
```

---

## 5. 浏览器验收 · 3D（`scripts/verify-wp05-3d.cjs`）

环境：真实 WebGL 2（`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`），`BASE_URL=http://localhost:3000/`，日志见 `verify-3d.log`。

**汇总：用例 37 · 通过 37 · 失败 0。**

| 分组 | 结果 | 证据要点 |
| --- | --- | --- |
| 环境自检 | PASS | `WebGL 2 · 826×690 · 10698 三角面`，非 2D 回退才继续 |
| 24 核心场景 3D smoke | **24 / 24 PASS** | 每节 `sceneId` 与目的一致且 `triangles > 0`，三角面数互不相同（10698 / 19906 / 19378 / … / 1354） |
| 直接操作 · 悬停读数 | PASS | 待写入值 `θ = 45°` |
| 直接操作 · 拖发射筒 | PASS | `angle 45° → 90.0°`（参数面板同步） |
| 直接操作 · 引擎重解 | PASS | 落点 `x 42.7269 → 5.12e-15`，证明走的是引擎而非挪 mesh |
| 20 轮上下文回收 | PASS | 同一个 `canvas id 8c55yrwc5bn` 复用，未重建上下文 |
| ├ GPU 几何稳态 | PASS | `23,37,23,37…`（峰值 37），零增长 |
| ├ GPU 纹理稳态 | PASS | `9,21,9,21…`，含阴影贴图泄漏回归断言 |
| └ 着色器程序稳态 | PASS | `9,10,9,10…`，零增长 |
| 频繁切场 40 次 | PASS | 8 场景 × 5 轮，0 黑屏 / 0 超时 |
| 上下文丢失 | PASS | 出现遮罩（非静默黑屏） |
| 上下文恢复 | PASS | `restoreContext()` 后恢复 3D 渲染 |
| 读数坞 | PASS | `U=10000V | λ=0.0123nm | r₁=2.88cm` 可读 |
| **自动回退 2D 负向用例** | PASS | 屏蔽 `getContext('webgl*')` 后 **不出现** `.projectile-3d-stage`，并显示 `.equipment-error`「当前浏览器或显卡驱动未启用 WebGL，3D 器材不可用（已回退 2D 板书）」 |

关于"回退不计为 3D 通过"：脚本在环境自检阶段即断言存在真实 WebGL 上下文（失败直接终止，不会用 2D 画面冒充实测），而回退分支单独作为**负向用例**断言"没有 3D 舞台 + 有可读原因"，两者互斥，不存在用回退画面计入 3D 通过的可能。

---

## 6. 浏览器验收 · 2D

产物：`screens-2d/`（60 张 PNG + `manifest.json`，66 次采集，6 次与复用视口重名覆盖）。

- 覆盖：15 个精修场景 × {1440×900, 390×844} × 深色；`抛体运动 / 碰撞 / 双缝干涉` 额外跑满 **六档视口**（320×640、390×844、768×1024、1366×768、1440×900、1920×1080）× **深浅双主题**，共 36 张矩阵截图；
- 采集方式：生产构建 + `vite preview`（`:4317`），点击目录中的真实实验、切到「2D 板书」、时间轴定位 42%，只截画布，排除 FPS 悬浮层干扰；
- **回归判定**：与 WP04 交付的 `screens-after` 逐字节比对 —— **60 / 60 完全一致，0 张差异**，说明 WP05 的样式与工作台改动没有影响任何 2D 板书版面、矢量、刻度或读数；
- 已知非回归现象：`interference` 在 1366×768 下画布宽度 246 px（与 WP04 基准逐字节相同，属既有响应式行为，未在本次范围内调整）。

---

## 7. 交付物

### 7.1 本目录（`deliverables/merged/`）

| 文件 | 说明 |
| --- | --- |
| `MERGED-REPORT.md` | 本报告 |
| `merged-cumulative.patch` | **相对 stage1（`fa8d487`）的单一累积补丁**，排除 `deliverables/` 证据目录 |
| `conflict-resolution.md` | 冲突解决清单（逐条 + 并集推导） |
| `verify-3d.log` | 37/37 实测原始日志 |
| `screens-2d/` | 2D 验收截图与 `manifest.json` |

### 7.2 累积补丁范围

```
88 files changed, 11082 insertions(+), 1997 deletions(-)
```

含 WP02/WP03 基线（`1bb0efe`）+ WP04（`f3d6d81`）+ WP05 合并（`3f373a3`）；`b94b13c` 的 WP04 证据目录已按要求排除。补丁已在干净 `fa8d487` 工作树验证：

```bash
git worktree add --detach /tmp/stage1-check fa8d487
cd /tmp/stage1-check
git apply --check .../merged-cumulative.patch   # 通过
git apply .../merged-cumulative.patch           # 88 文件全部落地
```

### 7.3 复现步骤

```bash
git checkout fa8d487
git apply /path/to/merged-cumulative.patch
npm ci
npm run build:core
npm run precheck                       # 退出码 0，3826 tests
node scripts/verify-wp05-3d.cjs        # 需先起 dev server，37/37
```

---

## 8. 剩余问题与未验证项

| 项 | 状态 |
| --- | --- |
| 推送 / 远端 CI / Pages 部署 | **未执行**（无远端凭证，按要求不强推），因此对应 CI 与部署状态未知 |
| 真实 GPU 设备（非 swiftshader）上的观感 | 未验证；3D 用例在软件光栅化下通过，真机需另测 |
| WP05 报告登记的遗留项 | 延续未做：`uniform-magnetic-field` 磁场方向翻转受引擎契约限制、滑动变阻器接法参数缺失、器材倒角/丝印等造型细节、`pickHandles` 暂无场景使用 |
| 2D 侧既有问题 | `interference` 1366×768 画布偏窄等响应式行为与 WP04 完全一致，未在本次范围调整 |
| 冲突无法安全解决的情形 | 未发生；如需回滚，`3f373a3` 为单一合并提交，可 `git revert` 而不影响 WP04 提交 |

### 8.1 第二阶段验收 P2：α 散射板书公式与引擎读数不一致（已修复）

| 项 | 状态 |
| --- | --- |
| 现象 | 板书写 `k = 2Ze²/(4πε₀Eₖ)`（按 1.44 MeV·fm、Z=79、Eₖ=5 MeV 自算 45.50 fm），同屏引擎读数为 9.10 fm，差 5 倍 |
| 真源 | `physics-core` alpha-scattering 的 `k = 2Ze²/(4πε₀·5Eₖ)`（`5.0` 为模型固定系数）；引擎与求解器**未改动** |
| 修复 | `nuclearScenes.ts` 板书公式补上分母固定系数 5，并把当前引擎 `k` 代入公式行（`= 9.10 fm`），与读数条同源 |
| 回归 | `board-scenes-layout.test.ts` 新增 1 例「板书公式系数代回 = 引擎 `maxValues.k` = 同屏读数」，覆盖 (5 MeV, Z=79) 与 (10 MeV, Z=13) |
| 验证 | `build:core` 退出码 0；`precheck` 退出码 0；测试总数 **3826**（core 1315 + viz 2511） |
| 交付 | 合并累积补丁已按本修复重新导出到 `/home/trae/shared/stage2/merged-fix/`（相对 `fa8d487`，排除 `deliverables/`） |
