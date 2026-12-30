# 阶段 3 合并报告 · WP06（实验数据分析与教学闭环）

> 仓库：`physical-modelvis`（PhysVis）
> 分支：`trae/agent-0ed75c0b15944453`（本地提交，未推送）
> 报告时间：2026-12-30
> 合并提交：`01e324a merge(wp06): 合并实验数据分析工作台与 24 节 12 段教学闭环`

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| WP06 补丁应用 | 23 文件：21 个直接应用，2 个计数行冲突（`README.md`、`docs/plan.md`） |
| 冲突处理 | 不采用任一侧计数快照，由 `npm run count:sync` 按实测重写；无源码/测试冲突，无删除测试，无放宽门禁 |
| `npm run build:core` | **退出码 0** |
| `npm run precheck` | **退出码 0**（typecheck / lint / format / docs / sweep / test / bridge / count / build:viz / bundle / publish / selfcheck 11 层全 PASS） |
| 测试总数 | **3891**（core 1315 / 135 文件 + viz 2576 / 142 文件）= 阶段 2 的 3826 + WP06 的 65 |
| 2D 板书抽查 | **54 / 54 通过**（15 场景 × 六档视口 × 深浅主题组合，0 console/page error） |
| 3D 实测 | **37 / 37 通过**（24 核心场景 smoke + 直接操作 + 20 轮上下文回收 + 40 次切场 + 上下文丢失恢复 + 无 WebGL 负向回退） |
| 累积补丁 | `merged-cumulative.patch`：**106 文件 / +16355 / −2187**，已在干净 `fa8d487` 工作树 `git apply` 通过 |

---

## 2. 基线与提交链

| # | 提交 | 内容 |
| --- | --- | --- |
| 0 | `fa8d487` | stage1 基线（任务书指定起点） |
| 1 | — | 阶段 2 合并树（WP02/03 + WP04 + WP05 + 第二阶段 P2 修复，测试 3826） |
| 2 | `c64bb11` | 第二阶段 P2：α 散射板书公式对齐引擎 k 口径 + 1 例一致性回归 |
| 3 | `01e324a` | **WP06 合并**：数据分析工作台 + 24 节 12 段教学闭环（23 文件） |

WP06 补丁以 `03c6d67`（测试计数 3825）为基线，因此仅在测试计数标记行与当前树（3826）冲突。

---

## 3. 冲突解决（摘要，详见 `conflict-resolution.md`）

| 文件 | 冲突 | 最终 |
| --- | --- | --- |
| `README.md` | 第 15 行表格 + 第 206–210 行代码块的计数 | `core 1315 / viz 2576 / 总计 3891` |
| `docs/plan.md` | 第 17 行计数标记 | `viz 2576 (142 files) = 3891 (2026-12-30 实测)` |

推导：`3826 + 65 = 3891`，其中 viz `2511 + 65 = 2576`、文件 `136 → 142`。
按并集保留：WP04 的 168 例板书测试、WP05 的 33 例 3D 测试、P2 的 1 例一致性回归、WP06 的 65 例全部在列。

---

## 4. 构建与门禁

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm run build:core` | **0** | `tsc` 无报错 |
| `npm run precheck` | **0** | 见下 |

`precheck` 链全部通过：

- 测试：`core 1315 (135 files)` + `visualization 2576 (142 files)` = **3891 passed**
- `count:sync` 回写 README 与 `docs/plan.md`；`count:check` 通过
- 首屏包体积：预算 70 kB 未改，检查通过；懒 chunk：`vendor-recharts`（沿用原 120 kB 额度）、`GraphPanel` 收紧至 20 kB、`SimulationCanvas` 115 kB、`vendor-board`/`scene-mechanics` 与 WP04 一致，全部通过
- `check:publish`：`packed 582.2 kB / 上界 976.6 kB`、`unpacked 2795.0 kB / 上界 4882.8 kB` 通过
- `selfcheck`：**11 层 11 PASS / 0 FAIL**（L9 跨场景 696 例）

---

## 5. 浏览器验收

环境：Vite dev server（`http://127.0.0.1:3000/`）+ Playwright Chromium；3D 用例走真实 WebGL 2（ANGLE/SwiftShader）。

### 5.1 2D 板书抽查（54 / 54）

脚本：`.scratch/verify-2d-board.cjs`（临时验收脚本，不入库；日志 `verify-2d.log`）

- **15 个精修场景**（projectile / free-fall / simple-pendulum / spring / collision / circular-motion /
  magnetic-field / interference / single-slit / water-diffraction / hologram / em-induction / bohr /
  electron-diffraction / alpha-scattering）；
- 全部 15 景 × `1440×900 dark`、`390×844 dark`；
- 代表 3 景（projectile / interference / alpha-scattering）× `320×640`、`768×1024`、`1366×768`、`1920×1080` × 深/浅主题；
- 断言：2D 板书画布存在、画布尺寸符合该视口既有版面（`826/368/298/746/246 或 752/1306` 宽，460–480 或 413 高）、
  像素颜色数 ≥6 且非背景占比 ≥1%、0 console/page error。
- 结果：**54/54 PASS**；`alpha-scattering` 的 1366 宽为 wideBoard 横向滚动区（752），与既有版面一致。
- 说明：未做逐字节截图对比——基线截图取自另一轮运行的目录展开状态（画布高度 413/460 不同），
  且 α 散射公式已按 P2 修正，逐字节对比不具可比性；本轮以版面尺寸 + 像素结构 + 错误数为准。

### 5.2 3D 实测（37 / 37）

脚本：`scripts/verify-wp05-3d.cjs`；日志 `verify-3d.log`

- **环境自检**：`WebGL 2 · 826×690 · 10698 三角面`，自动回退 2D 直接判失败；
- **24 核心场景 smoke**：逐一确认 `triangles > 0`，逐景三角面数不同（如 1354 / 74646），排除“切场后仍是上一场景”的假通过；
- **直接操作**：拖发射筒 `angle 45° → 90°`，引擎落点 `x 42.7269 → 5.12e-15`（证明重解物理，而非只挪 mesh）；
- **20 轮上下文回收**：同一 canvas（`rucmzm2xu8a`）；纹理 `9,21…`、几何 `23,37…`、程序 `9,10…` 稳态零增长；
- **频繁切场 40 次**：无黑屏、无超时；
- **上下文丢失/恢复**：遮罩出现，`restoreContext()` 后恢复 3D；
- **读数坞**：`U=10000V | λ=0.0123nm | r₁=2.88cm` 可读；
- **负向用例**：屏蔽 `getContext('webgl*')` 后明确回退 2D 并给出原因，**不计入 3D 通过**（在用例中单列为降级验证）。

---

## 6. 累积补丁

- 文件：`merged-cumulative.patch`（相对 `fa8d487`，**排除 `deliverables/`**）
- 规模：**106 文件 / +16355 / −2187**
- 含阶段 2 合并（`fa8d487` → WP02/03 + WP04 + WP05 + P2 修复）与 WP06 全部改动
- 已在干净 `fa8d487` 工作树验证：

```bash
git worktree add --detach /tmp/verify-stage3 fa8d487
cd /tmp/verify-stage3
git apply --check .../merged-cumulative.patch   # 通过
git apply .../merged-cumulative.patch           # 106 文件落地
```

---

## 7. 复现步骤

```bash
git checkout fa8d487
git apply /path/to/merged-cumulative.patch
npm ci
npm run build:core
npm run precheck                    # 退出码 0，3891 tests

# 浏览器验收
cd visualization && npm run dev     # :3000
cd .. && BASE_URL=http://127.0.0.1:3000/ node scripts/verify-wp05-3d.cjs   # 37/37
```

---

## 8. 剩余问题与未验证项

| 项 | 状态 |
| --- | --- |
| 推送 / 远端 CI / Pages 部署 | **未执行**（无远端凭证，按要求不强推），对应状态未知 |
| 真实 GPU（非 SwiftShader）观感 | 未验证；3D 用例在真实 WebGL 管线的软件光栅下通过 |
| 2D 逐字节截图回归 | 未采用（基线截图目录状态与 P2 公式变更导致不可比），以版面尺寸 + 像素结构 + 0 error 验收 |
| WP06 自身遗留项 | 延续其报告：3D 截图导出回退为图表、理论值/实验值参数快照口径、双纵轴仅 2 条曲线、`em-combined`/`hooke-law` 理论手动输入、记录仅 `localStorage` |
| 真机窄屏手势 | 未做触屏真机验证；响应式版面由 54 例 2D 抽检验证 |
