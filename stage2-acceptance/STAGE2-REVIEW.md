# 第二阶段独立复审报告 · WP04（2D 板书体系）× WP05（3D 器材与交互）

> 角色：独立验收（只读，不改业务代码）
> 对象：`physical-modelvis` 合并树 = `fa8d487` + `merged-cumulative.patch`（88 文件）
> 环境：Linux 沙箱 / Node **v22.23.4**（项目 `mise.toml` 要求 26）/ Chromium + Playwright / SwiftShader WebGL 2
> 复审日期：2026-12-30

---

## 1. 结论

| 项目 | 结论 | 依据 |
| --- | --- | --- |
| **WP04（2D 板书）** | **PASS**（P2 修复后） | 版面/视口/主题/无回退全部通过（180 次采集 × 16 判据 = 2880 项全 PASS，0 文字越界）；与 WP04 交付基线 **60/60 像素零差异**。原 **P2**（α 散射板书公式与引擎 k 差 5 倍）已在 `merged-fix` 修复：公式改为 `k = 2Ze²/(4πε₀·5Eₖ)` 并代入当前引擎值，新增回归用例 + 两组参数实机复算通过（§13） |
| **WP05（3D 器材与交互）** | **PASS** | 3D 实测 **37/37**（24 场景 smoke、直接操作→引擎重解、20 轮上下文回收、40 次切场、Context Lost/restore、读数坞、无 WebGL 负向）；WP05 33 例单文件复跑 **33/33**；2D 侧零像素回归。1 处脚本语义观察项（§6.3），不影响产品结论 |
| 测试总数 | **一致** | 修复版实测 core 1315 / viz 2511 / Total **3826**，`count:check` 13 数字 3 标记全一致；修复前 3825 = 1315+2510（WP04 基线 viz 2477 = 2309+168） |
| 合并冲突范围 | **一致** | WP04 与 WP05 两补丁文件交集**只有** `README.md`、`docs/plan.md`，且这两处 old/new blob 都在改同一行计数 → 冲突确为 2 处计数行，无源码/测试冲突 |
| **能否进入 WP06** | **可以** | 门禁、补丁一致性、2D/3D 功能验收全部通过；原 P2 已修复并回归（§13），无阻塞项 |

---

## 2. 补丁与树一致性

| 检查 | 结果 |
| --- | --- |
| `git apply --check`（干净 `fa8d487`） | 退出码 **0** |
| `git apply` | 退出码 **0**；58 修改 + 30 新增 = **88 文件**，0 删除 / 0 二进制 / 0 重命名，`+11038 / −1995` |
| blob 哈希（逐文件） | 应用后 `git hash-object` 与补丁 `index` 新侧 **88/88 一致**；旧侧与 `fa8d487` blob **58/58 一致**（30 个新增旧侧为 `0000000`） |
| 交付树指纹 | 排除证据目录后的 tree：`32e508bd3644d9c12d49f9502ea316c3c2da8a6f`（合并提交 `3f373a3` 未推送、本沙箱不可达，故以补丁 post-image blob 为判据） |
| deliverables/evidence 入库 | **无**：补丁内 0 处 `deliverables/`、`evidence/`、`screens-*`、`*.png` 路径；工作树无对应目录；仓库 275 个受控 PNG 全部为基线既有 `docs/screenshots` 资产 |

证据：[01-patch-verification.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/01-patch-verification.txt)

---

## 3. 门禁与 diff 审查

### 3.1 命令与退出码

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm ci` | 0 | 324 包 |
| `npm run build:core` | **0** | `tsc` 无输出 |
| `npm run precheck` | **0** | 13 段链路全通过（core 1315 / viz 2510 / Total 3825） |
| `count:check` | 0 | ✅ 13 个数字、3 处标记与实跑一致 |
| `check:docs` / `sweep:test` | 0 | 51 文件 0 死链；274 测试文件 0 处空断言 |
| `check:bundle` | 0 | 首屏 14.6/70 kB；SimulationCanvas 107.3/115 kB（阈值未动） |
| `check:publish` | 0 | packed 582.2/976.6 kB，unpacked 2795.0/4882.8 kB |
| `selfcheck` | 0 | 11 层 11 PASS（L9 跨场景 696 例） |

### 3.2 断言与门禁完整性

- `expect(` 增量 **+574 / −17**；17 处删除全部为**改写**而非删除校验（逐处核对：`alpha-scattering-board` 把 `'Z = 13'` 拆成标签列 + 数值列并**新增** 5 条；`m11-wave2` 改为版式边界断言并新增宽度上下界；`pendulum/projectile-playback-store` 改为新的 50/100 ms 帧步进口径并**新增** `isPlaying` 断言）。
- `skip/only/todo`：补丁新增 **0** 处（`process.exit` 被关键词误匹配一次，非测试标记）。
- 阈值：`scripts/` 下审计脚本（count-tests、check-bundle、selfcheck、sweep 等）**零改动**；`package.json` 不在补丁内；`vite.config.ts` 仅重排 + 新增 `vendor-board`/`scene-mechanics` 分包桶，`chunkSizeWarningLimit` 保持 600。
- 审计脚本特判：CI 仅**新增** `verify-playback-consistency.cjs` 探针步骤，无 `continue-on-error`、无跳过；`scripts/README.md` 为文档补充。
- 观察项（非本次放宽）：`verify-wp05-3d.cjs` 的 GPU 资源稳态判据是自定的 `tail ≤ head + 8` 容差；属 WP05 自带口径，本次只记录不改动。

证据：[02-gates.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/02-gates.txt)、[precheck.log](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/precheck.log)

---

## 4. physics-core 变更边界

按文件切出 diff 段做 SHA-256 比对（合并补丁 vs WP02/WP03 基线补丁）：

- `physics-core/src` 4 个文件（circuit / force-composition / photoresistor / sound-waveform）：**逐字节相同** → 无 WP04/WP05 新物理结果改动。
- `physics-core/tests` 6 个文件：同样与 WP02/WP03 补丁逐字节相同。
- 合并补丁中**不存在**仅合并侧新增的 physics-core 文件（新增 0）。
- 相对 WP02/WP03 有差异的 11 个文件全部在 `visualization/` 或文档。

补充独立数值核对（教材公式重算，不读引擎实现）：25/26 项一致（抛体 x/y/vₓ/vᵧ、自由落体、弹簧 T/x/v、圆周 v/a/T/F、磁场 R/T/f、双缝 Δy、单缝 θ₁ 与中央明纹宽、水波半宽、单摆 v 与 T₀、全息 Λ 与密度、电磁感应 Φ）。唯一不一致即 §8 的 α 散射 k 公式。

证据：[04-physics-core-boundary.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/04-physics-core-boundary.txt)、[07-numeric-spotcheck.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/07-numeric-spotcheck.txt)

---

## 5. 2D 板书验收

矩阵：**15 个精修场景 × 六档视口（320×640、390×844、768×1024、1366×768、1440×900、1920×1080）× 深/浅主题 = 180 次采集**，每次 16 项判据：

| 判据 | 通过 |
| --- | --- |
| 五分区在位（标题/副标题/读数/绘制区墨迹/图例/「公式」标签/公式内容/结论区） | 180/180 |
| 文字不越界（变换感知的文本包围盒，横向+纵向） | 180/180，越界文字 **0** 条 |
| 下半空白消除（结论文本底边 ≥0.86H；实测最小 **0.946**，底部区域有墨迹） | 180/180 |
| 无引擎回退（`simulationResult` 存在、无 `.equipment-error`、无 3D 舞台、无 `—`/`暂无结果`） | 180/180 |

画布实测尺寸：320→298 px、390→368、768→746、1440→826、1920→1306；高度按场景 413/460/480。

**前后对比**（WP04 基线树 vs 合并树）：60 张（15 场景 @1440×900 × 深浅 + 抛体/碰撞/双缝 × 六档 × 深浅）

- 字节一致 55/60；其余 5 张 PNG 编码不同
- 解码后**逐像素**比对（阈值 12/765）：**60/60 完全一致，差异像素 0** → WP05 未影响任何 2D 版面、矢量、刻度或读数

截图：[screens-merged](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/screens-merged)、[screens-wp04](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/screens-wp04)，数据：[2d-matrix.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/2d-matrix.json)、[pixel-diff.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/pixel-diff.json)

---

## 6. 3D 验收

### 6.1 结果（真实 WebGL 2 / SwiftShader）

`BASE_URL=http://localhost:3000/ node scripts/verify-wp05-3d.cjs` → **用例 37 · 通过 37 · 失败 0 · 退出码 0**

| 分组 | 结果 |
| --- | --- |
| 环境自检 | WebGL 2 · 826×690 · 10698 三角面；**非真实 WebGL 时脚本直接 throw 终止**，不可能用 2D 画面充数 |
| 24 核心场景 smoke | 24/24，`sceneId` 匹配且 `renderer.info.render.triangles > 0`（10698…1354） |
| 直接操作 | 悬停 θ=45° → 拖拽 45°→90.0° → 引擎重解（落点 x 42.7269 → 5.12e-15） |
| 20 轮上下文回收 | 同一 canvas 复用；几何 23/37、纹理 9/21、程序 9/10 交替，**零线性增长** |
| 40 次切场（8×5） | 0 黑屏 / 0 超时 |
| Context Lost | 出现遮罩；`restoreContext` 后 `triangles > 0` 恢复渲染 |
| 读数坞 | `U=10000V \| λ=0.0123nm \| r₁=2.88cm` 可读 |
| 无 WebGL 负向 | 无 3D 舞台，且出现 `.equipment-error`「当前浏览器或显卡驱动未启用 WebGL…（已回退 2D 板书）」 |

### 6.2 「回退不计为 3D 通过」确认

- 环境自检阶段即强制真实 WebGL（`support =~ /^WebGL/`、`canvasWidth>0`、`triangles>0`），失败**直接终止**；
- 回退分支是**独立负向用例**，断言"没有 3D 舞台 + 有可读原因"，与正向用例互斥；
- 所有 24 个场景均以 `renderer.info.render.triangles > 0` 判定，不是"有 canvas 就算过"。
- **结论：不存在把自动回退 2D 计为 3D 通过的情况。**

### 6.3 观察项（不影响 WP05 结论）

`'restoreContext 后恢复渲染'` 这一条在"明确回退 2D"分支也记 PASS（`fellBack → ok=true`，理由文案为"已明确回退 2D"）。主路径仍要求 `triangles>0`，因此渲染判据没有被放宽，但该条 PASS 语义偏宽，建议后续收紧为"必须恢复 3D"。

### 6.4 生产构建补充

`vite preview`（生产构建）下 3D 舞台 `data-stage-status="ready"`、canvas 826×690、无 `equipment-error`、无 pageerror，画面可见发射筒/斜面/预测虚线/读数坞（[prod-3d-projectile.png](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/prod-3d-projectile.png)）。生产构建**不可**注入 dev-only 探针，故 37 例自动化矩阵只在 dev server 上跑通（见 §9）。

证据：[verify-3d-merged.log](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/verify-3d-merged.log)、[03-3d-summary.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/03-3d-summary.txt)

---

## 7. 合并冲突复核

| 检查 | 结果 |
| --- | --- |
| 两补丁文件交集 | 仅 `README.md`、`docs/plan.md`（WP04 21 文件 / WP05 28 文件） |
| blob 关系 | 交集两文件的 `WP05.old` ≠ `WP04.new`（两侧都在改同一基线行）；其余 26 个 WP05 文件 WP04 侧不存在 → 不可能有源码/测试冲突 |
| 冲突行 | 均为测试计数标记行，基线 3624（viz 2309）；WP04 写 2477/3792，WP05 写 2342/3657，合并定为 2510/3825 |
| 数值链 | 2309+168+33=2510；1315+2510=3825=3792+33，与实测完全一致 |
| 局限 | 合并提交 `3f373a3` 未推送、`.rej` 未入库 → 冲突**过程**只能以 blob 关系 + 计数推导复核，不能逐行重放 |

证据：[05-merge-conflict.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/05-merge-conflict.txt)

---

## 8. 发现的问题

| # | 级别 | 归属 | 问题 | 证据 | 建议 |
| --- | --- | --- | --- | --- | --- |
| 1 | ~~P2~~ **已修复** | **WP04 引入 → 修复版关闭** | α 粒子散射板书公式 `k = 2Ze²/(4πε₀Eₖ)` 代入 Z=79、E=5 MeV 得 **45.50 fm**，而同一画面读数/引擎 k 为 **9.10 fm**（引擎 `k = 2Ze²/(5E)`），差 5 倍；学生按板书公式算不出画面值 | [07-numeric-spotcheck.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/07-numeric-spotcheck.txt)、[08-delta-p2-fix.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/08-delta-p2-fix.txt) | 修复版已改为 `k = 2Ze²/(4πε₀·5Eₖ) = <引擎值> fm`，并由 `board-scenes-layout.test.ts` 解析板书系数 + `1.44 MeV·fm` 独立复算锁定（§13） |
| 2 | P3 | 既有（stage1 已有） | 1366×768 有 22/30 次画布停在 **246 px**（外层容器 752 px），板书挤在左侧、右侧大片留白；`768→1366` 序列 100% 复现，stage1 基线同样复现 | [1366-narrow-projectile.png](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/1366-narrow-projectile.png) | 画布尺寸未跟随容器（ResizeObserver/尺寸同步）；属既有缺陷，建议单独立项 |
| 3 | P3 | 既有（stage1 已有） | 单缝衍射副标题读 `缝屏距 L = 400 m`，实际参数键是 `screenDist`（默认 1.5 m），代码取 `params.screenDistance ?? 400` 落到兜底 400；引擎按 L=1.5 m 算得中央明纹 16.50 mm（读数正确，只有副标题错） | 单缝场景源码 + 数值抽查 | 改用 `screenDist` 键，副标题显示 1.5 m |
| 4 | P3 | WP05 脚本 | 见 §6.3，恢复渲染 PASS 允许回退分支 | 3D 脚本 328-349 行 | 收紧为必须 `triangles>0` |

---

## 9. NOT_TESTED（不计入 PASS）

| 项 | 原因 |
| --- | --- |
| **真机 GPU**（非 SwiftShader 软件光栅） | 沙箱只有 SwiftShader；3D 37 例在软件光栅下通过，真机驱动/性能未测 |
| **移动端真机**（触摸、手势、竖屏、滚动嵌套） | 只有桌面 Chromium + viewport 模拟 |
| **Node 26** | 本沙箱 Node **v22.23.4**，与 `mise.toml` 的 `node = "26"` 不一致；precheck 在 22 下全绿，26 下未跑 |
| **远端 CI**（GitHub Actions） | 未推送，无远端运行记录 |
| **GitHub Pages 部署与 Pages 子路径浏览器探针** | 未部署；生产构建只做了本地 `vite preview` 冒烟 |
| **生产构建下的完整 2D/3D 自动化矩阵** | dev-only 探针（`__physvisStore`/`__physvisStageStats`）在生产构建被裁剪，60 张 2D 截图与 37 例 3D 均在 dev server 完成 |
| **合并提交 `3f373a3` 与 `.rej` 过程重放** | 该提交未推送、本沙箱仓库不可达；只能以补丁 blob 与计数推导复核 |

---

## 10. WP06 准入建议

**可以进入 WP06。** 前置条件与建议：

1. 门禁、补丁一致性、2D/3D 功能验收均已通过，无阻塞项。
2. ~~P2（α 散射公式与引擎 k 不一致）~~ **已修复并回归**：板书公式改为 `k = 2Ze²/(4πε₀·5Eₖ)` 并代入引擎值，新增 1 例回归用例（解析板书系数 + `1.44 MeV·fm` 独立复算，覆盖 5 MeV/Z=79 与 10 MeV/Z=13），变异验证可捕获旧文案（§13）。
3. P3-2（1366 画布 246 px）与 P3-3（单缝副标题 L=400 m）属既有问题，建议纳入 WP06 的响应式/文案修复清单，但不作为准入条件。
4. 交付下游前补做 Node 26 + 远端 CI/Pages，以及真机 GPU 至少一档的回归。

---

## 11. 复现命令

```bash
# 1) 补丁与门禁
git worktree add --detach /tmp/s2v fa8d487
cd /tmp/s2v && git apply --check /path/merged-cumulative.patch && git apply /path/merged-cumulative.patch
npm ci && npm run build:core && npm run precheck          # 退出码 0，3825 tests

# 2) 2D/3D 浏览器验收（dev server，探针可用）
cd visualization && npx vite --port 3000
cd .. && BASE_URL=http://localhost:3000/ node scripts/verify-wp05-3d.cjs   # 37/37
NODE_PATH=/tmp/s2v/node_modules MODE=matrix ASSERT=1 BASE=http://localhost:3000/ \
  OUT=evidence/2d-matrix.json node stage2-acceptance/probes/2d-acceptance.cjs   # 180/180

# 3) 前后对比（WP04 基线树）
git worktree add --detach /tmp/wp04b fa8d487
cd /tmp/wp04b && git apply wp02wp03-cumulative-fa8d487.patch && git apply wp04-cumulative.patch
npm ci && npm run build:core && (cd visualization && npx vite --port 3001)
```

---

## 12. 证据清单

| 文件 | 内容 |
| --- | --- |
| [01-patch-verification.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/01-patch-verification.txt) | apply、88 文件、blob/树指纹、无证据入库 |
| [02-gates.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/02-gates.txt) / [precheck.log](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/precheck.log) | 门禁与 diff 审查 |
| [03-3d-summary.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/03-3d-summary.txt) / [verify-3d-merged.log](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/verify-3d-merged.log) | 3D 37/37 与负向用例 |
| [04-physics-core-boundary.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/04-physics-core-boundary.txt) | physics-core 边界逐文件哈希 |
| [05-merge-conflict.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/05-merge-conflict.txt) | 冲突范围与计数推导 |
| [06-2d-summary.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/06-2d-summary.txt) / [2d-matrix.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/2d-matrix.json) | 2D 矩阵 180 次 |
| [pixel-diff.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/pixel-diff.json) / [shots-compare.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/shots-compare.json) | 60 张前后对比（像素/字节） |
| [07-numeric-spotcheck.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/07-numeric-spotcheck.txt) | 26 项教材公式独立重算（25 PASS / 1 FAIL，FAIL 即当时 P2） |
| [screens-merged](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/screens-merged) / [screens-wp04](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/screens-wp04) | 合并树 / WP04 基线各 60 张板书截图 |
| [1366-narrow-projectile.png](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/1366-narrow-projectile.png) | 既有 246 px 窄画布现象 |
| [prod-3d-projectile.png](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/prod-3d-projectile.png) | 生产构建 3D 冒烟 |
| [probes/](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/probes) | 复审用只读探针（2D 矩阵、像素比对、数值抽查、P2 delta），未进入业务代码 |

---

## 13. P2 修复 delta 复核（`merged-fix/merged-cumulative.patch`）

### 13.1 补丁与范围

| 检查 | 结果 |
| --- | --- |
| `git apply --check` / `git apply`（干净 `fa8d487`） | 退出码 **0 / 0** |
| 文件数 | **88**（58 修改 + 30 新增，与上一版同一集合）；tree `22998033e4109b03b1b3344aca321e602af6d988` |
| blob 逐文件 | 新侧 **88/88**、旧侧 **58/58** 命中 |
| deliverables/evidence | 补丁 0 命中；工作树无 `deliverables/`、`evidence/` |
| 与上一版补丁的差异 | **仅 5 个文件**：`README.md`、`docs/plan.md`（3825→3826）、`docs/rendering-physics-audit.md`、`nuclearScenes.ts`、`board-scenes-layout.test.ts`；其余 83 个 diff 段逐字节不变 |
| 删除断言 / 放宽标准 | 无：`expect` 由 +574/−17 变为 **+582/−17**（新增 8 条全在新用例），`skip/only` 无新增，阈值与 `scripts/` 审计脚本未动 |

### 13.2 板书公式与引擎一致性（真实页面，真实参数面板）

| 参数 | 引擎 `maxValues.k` | 读数条 | 板书公式 | 独立复算 `2Z·1.44/(5E)` |
| --- | --- | --- | --- | --- |
| 5 MeV, Z=79 | 9.1008 fm | `9.10 fm` | `θ = 2·arctan(k/b)  k = 2Ze²/(4πε₀·5Eₖ) = 9.10 fm` | **9.1008** ✓ |
| 10 MeV, Z=13 | 0.7488 fm | `0.75 fm` | 同上，`= 0.75 fm` | **0.7488** ✓ |

320×640 窄屏：公式换行后合并文本仍含 `4πε₀·5Eₖ`，读数与引擎一致，0 文字越界，无 pageerror。

### 13.3 新断言是否自证（独立性审查）

`board-scenes-layout.test.ts` 新增用例的做法：

1. 从**板书原文**正则解析分母系数：`/4πε₀·(\d+(?:\.\d+)?)Eₖ/` → `coeff = 5`（不是测试里另存常量）；
2. 用测试内写死的物理常量 `e²/4πε₀ = 1.44 MeV·fm` **独立复算** `(2·Z·1.44)/(coeff·E)` 并与引擎 `maxValues.k` 比较（6 位）；
3. 再从板书公式行解析代入值 `= x fm`，与读数条 `${k.toFixed(2)} fm`、引擎值三方对齐；
4. 覆盖 (5, 79) 与 (10, 13) 两组，避免只对默认值巧合成立。

**变异验证**（临时改 scratch 树后已恢复）：把板书公式回退为旧文案 `k = 2Ze²/(4πε₀Eₖ)` 后，该用例立即 **FAIL**（`expected NaN to be greater than 0`）；恢复后 `board-scenes-layout.test.ts` **136/136 PASS**，恢复文件 blob `a90a490` 与补丁新侧一致。→ 新断言不是"拿引擎自证"，且确实能拦住原 P2。

### 13.4 门禁

`build:core` 0；`precheck` **0**；core 1315 + viz **2511** = **3826**；`count:check` 13 数字/3 标记一致；bundle 首屏 14.6/70 kB；publish packed 582.2/976.6 kB；selfcheck **11/11 PASS**。

证据：[08-delta-p2-fix.txt](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/08-delta-p2-fix.txt)、[delta-precheck.log](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/delta-precheck.log)、[delta-alpha-p2.json](computer:///workspace/physical-modelvis-878hf08y/stage2-acceptance/evidence/delta-alpha-p2.json)

### 13.5 最终结论

- **WP04：PASS**（原 P2 已修复、可复现回归、无回退；P3 均为既有问题，不改变结论）
- **WP05：PASS**（无变更，前次 37/37 结论继续有效）
- **第二阶段：PASS，可进入 WP06**；未测项仍为真机 GPU、移动端真机、Node 26、远端 CI/Pages（不计入 PASS）。
