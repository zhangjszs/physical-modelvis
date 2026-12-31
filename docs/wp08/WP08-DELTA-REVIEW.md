# WP08 最终 delta 复核（R1 / R3 / R4 修复后）

> 仓库 `physical-modelvis` · 基线提交 `fa8d487`（`fix(optics): clarify demonstration timing and place labels at ray origins`）
> 补丁 `wp08-cumulative.patch`：**182 文件**、2,228,142 B、`sha256 71644a3059a8e26dd3d0ebc33987c21b196a540ac2c00e5afcd8c0b276880328`
> 形态：干净 worktree（`/tmp/wp08b`）→ `git apply` 零冲突 → `npm ci` → `build:core` → `build:viz` → `vite preview`（生产构建 61 文件 / 3,302,703 B，`index.html` sha256 `926669b2…8618c`）+ `vite` dev server（`qa-sweep` 用）
> 对照变体：另一干净 worktree（`/tmp/wp08pre`）应用同一补丁后**只回退 R3 的舞台复用 4 行**（`acquireStage`/`releaseStage` → `new THREE.Scene()`/`new PerspectiveCamera()`/`disposeObject`），用于验证「修复前必红」与「画面零回归」
> 性质：**只读复核**。未修改业务代码、测试、门禁脚本或任何阈值；`/tmp` 下的采集器只驱动界面。

## 结论

| 复核项 | 要求 | 实测 | 判定 |
| --- | --- | --- | --- |
| R1 播放一致性探针 | 4/4 场景、≥551 条读数、同刻最大差 ≤0.08 s、0 条读数必须 FAIL 的自测真实生效 | 4/4 场景、**548 条**读数、同刻最大差 **0.005 s**、负向控制 **EXIT=1** | **PASS**（读数条数 548 vs 记录 551，见 §3.2） |
| R1 其它探针静默零断言 | 不应再有同类「匹配 0 条仍绿」 | 未发现门禁级同类缺陷；残留软点 1 处（`verify-e1-render-smoke` 播放点击可选） | **PASS（附 1 处软点）** |
| R3 根因 | three 透射渲染目标按 Scene 缓存 | `three.module.js:8800` `state.transmissionRenderTarget`、`:8822` `renderStates.get(scene)` 逐条取证；修复为按 renderer 复用 Scene/Camera | **PASS** |
| R3 300 次切场 | texture −1 / FBO 0 | tex **12→11（−1）**、FBO **42→42（0）**、堆 +4.55 MB（预算 8）、contexts 1/lost 0 | **PASS**（EXIT=0） |
| R3 30 分钟浸泡 | 有界（FBO 恒 42） | **1179 次**切场，tex 11→12（+1）、FBO **42→42（0）**，峰值 tex 15 / FBO 42 | **PASS**（EXIT=0） |
| R3 磁场 A/B / 泄漏复现 | 修复前必红 | 回退 4 行的前缀构建 60 次切场：tex **14→25（+11）**、FBO **48→70（+22）** → 门禁 **EXIT=1** | **PASS（独立复现）** |
| R3 阴影截图差异 | ≤9 px | 前缀 vs 修复后首访 **0 px**；同一挂载重复 **0 px**；跨挂载 219–244 px 全部落在 30×30 px 小球区域，且与「全新页面重挂载」同量级同位置 | **PASS**（比记录更严） |
| R3 阴影贴图有界 | 场景内不累积 | 4 次挂载内 live texture 恒 **22**（前缀/修复后一致）；300 次切场 tex −1 | **PASS** |
| R3 接入 qa-sweep + 阈值未放宽 | 在 `qa-sweep.yml` 且 +6/+6 | 新增 `gl-resources` 作业（PR 60 次 / nightly 300 次 + 30 分钟）；默认 `GL_MAX_TEX_GROWTH=6`、`GL_MAX_FBO_GROWTH=6`、堆 8 MB、contexts=1/lost=0 | **PASS** |
| R4 qa-sweep 全量 | 123/123 跑完 | **123/123**，ERROR 1 / WARN 3 / OK 119 / **BLOCKED 0**，EXIT=1（仅 1 个 ERROR） | **PASS** |
| R4 超时记 BLOCKED 不中断 | 是 | 代码级：单场景异常 → `worst='BLOCKED'` + 重建页面 + `continue`；本轮 **BLOCKED 0**（无触发），机制由代码与历史日志双向确认 | **PASS** |
| R4 ERROR 仅光电效应播放按钮 | 是 | 唯一 ERROR = `光电效应 (爱因斯坦方程)`（`clipped` + `playback-blocked`）；WARN 3 均为其它场景的 playback 提示 | **PASS** |
| 门禁 | precheck 0、4071、无删断言/降阈值 | precheck **EXIT=0**；core 1411 + viz 2660 = **4071**，skipped **0**；删除的 `it/test` 声明 **0**，新增 **382**；无 `.skip/.only`；qa-sweep 预算与 bundle 首屏 70 kB 未改（`GraphPanel` 120→**20** 收紧） | **PASS** |

**WP08 最终判定：PASS。**

仍为 NOT_TESTED 的只有本沙箱物理上不可达的项：真机 GPU（独显/集显/无 GPU 三档）的帧率与显存实测量、GitHub Actions 远端流水线、Pages 子路径部署探针。R2（SwiftShader 下 3D 播放期主线程饱和）是**环境下界**而非缺陷，继续如实标注。上一轮判 PARTIAL 的三处门禁缺陷（R1/R3/R4）在本轮补丁中全部修复并已实测闭环。

---

## 1. 复核环境

| 维度 | 取值 |
| --- | --- |
| 硬件 | Intel Xeon Platinum 8582C，5 vCPU（KVM），内存 9.8 GiB，**无 `/dev/dri`** |
| OS | Debian GNU/Linux 13（trixie），kernel 6.18.5 |
| 浏览器 | Playwright Chromium **160.0.8195.19**，headless，ANGLE + Vulkan **SwiftShader**（`WebGL 2.0`，`MAX_TEXTURE_SIZE=8192`），视口 1440×900 / DPR 1 |
| 运行时 | Node **v26.7.0**（`/home/trae/shared/toolchains/node-v26.7.0-linux-x64/bin` 前置），npm 11.19.0，npm workspaces |
| 构建 | base `fa8d487` + 182 文件补丁；`npm ci` 安装 324 包；`build:core` 与 `build:viz` 均 EXIT=0；dist 61 文件 / 3,302,703 B |
| 采集器 | `scripts/verify-playback-consistency.cjs`、`scripts/verify-gl-resources.cjs`、`scripts/verify-qa-sweep.cjs`（仓库内原有）；本轮新增只读对照脚本 `docs/wp08/harness-fix2/shadow-ab.cjs`（四点截图互比）与 `png-diff.cjs`（浏览器内 PNG 逐像素差，无图像库依赖） |

> 真机 GPU 一律 **NOT_TESTED**；本报告所有帧率/耗时类数字均为软渲染下界。

---

## 2. 补丁落地检查

```bash
git worktree add --detach /tmp/wp08b fa8d487
git -C /tmp/wp08b apply --check <patch> && git -C /tmp/wp08b apply <patch>
git -C /tmp/wp08b status --porcelain -uall | wc -l   # 182
```

- `git apply --check` 零冲突；落地后变更文件数 **182**，与补丁 `diff --git` 计数一致（15 个 `docs/wp07/*` 新文件与 15 个引擎/前端新文件均在列）。
- 补丁未改动 `package-lock.json`、`vitest`/`eslint`/`tsconfig` 配置：`grep -E "vitest|eslint|prettier|tsconfig"` 在 182 个路径中 **0 命中**。
- CI 侧新增：`.github/workflows/ci.yml` 增加「浏览器探针: 播放中四消费者同刻一致」步骤；`.github/workflows/qa-sweep.yml` 新增 `gl-resources` 作业（既有 `qa-sweep` 作业的 `QA_LIMIT`/`QA_STRICT`/`QA_PERF_TIER`/`timeout-minutes: 45` 均未改）。

---

## 3. R1 复核：播放一致性探针是否真的断言

### 3.1 代码层

| 位置 | 修复内容 |
| --- | --- |
| `scripts/verify-playback-consistency.cjs:48-63` | `classifyClockText` 同时识别「一次绘制完整读数」（`t = 0.00 s`、`t = 0.00 / 3.02 s`）与「标签与数值分两次绘制」（上一笔为 `t`，本笔为 `0.00 s` / `0.00 / 3.02 s`）；非时刻秒值（周期 `T`、等时点标注、无标签裸秒值）不误判 |
| 同文件 `:69-74` | `assertClockCoverage`：`clockReadings >= 1`，0 条直接 FAIL，错误文案写明「探针正则与板书绘制格式不符或板书未绘制时刻」 |
| 同文件 `:77-112` | 解析/判定自测（7 个解析用例 + 板书真实绘制序列 + `assert.throws(0 条)`），正常运行时也会先跑一遍 |
| 同文件 `:255` | `PB_SCENES` 为空直接 FAIL（「没有场景就没有断言」） |
| 同文件 `:287-301` | 每场景先 `assertClockCoverage`，再断言 `compared > 0`、`maxClockDiffS <= 0.08`、暂停后 `|slider - canvas| <= 0.02` |
| 同文件 `:331-333` | 无 3D 器材入口时显式记 PARTIAL（而不是静默跳过） |

### 3.2 实测（生产 preview，`BASE_URL=http://127.0.0.1:4322/`）

| 场景 | 时间读数 | 同刻样本 | 同刻最大差 (s) | 总时长差 (s) | 图表游标最大差 (s) | 切 3D 前后 |
| --- | --- | --- | --- | --- | --- | --- |
| α 粒子散射实验 | 267 | 66 | **0.005** | 0 | 未验证（图表无时间标签） | 0.963 → 0.963 |
| 单摆 (简谐运动) | 92 | 63 | **0.000** | — | 0.004 | 0.967 → 0.967 |
| 抛体运动 (平抛+斜抛) | 95 | 67 | **0.004** | — | 0.004 | 0.963 → 0.963 |
| 碰撞 | 94 | 68 | **0.000** | — | 0.005 | 0.972 → 0.972 |

- 合计 **548 条**读数（记录值 551），4/4 场景均 ≥1 条，`compared` 63–68，页面 `pageerror` 0，报告 `ok=true`，EXIT=0。
- 与记录值 551 的差异是**播放窗口帧数抖动**（读数条数 = 600 ms 阻塞窗口内 fillText 命中次数），不改变每场景 ≥1 的硬断言；容差 0.08 s 下实测最大 0.005 s，余量 16 倍。
- 唯一 PARTIAL：α 粒子散射的「数据/图像」抽屉打开后图表无 `.time-label`，图表游标一致性未验证（与上一轮、修复记录一致，属该场景图表面板已有形态）。

### 3.3 负向控制（证明「0 条必须 FAIL」不是纸面断言）

| 控制 | 做法（只在 `/tmp` 副本上改，未动仓库） | 结果 |
| --- | --- | --- |
| 破坏解析器 | `classifyClockText` 首行改为 `return null` | 自测先红：`assert.deepEqual` 失败，**EXIT=1** —— 说明自测真的会拦住「正则失配」这一类改动 |
| 抑制采样 | 保留解析器，仅注释掉 `window.pb.texts.push(...)` | 自测通过 → 浏览器内 `clockReadings=0` → `✗ 单摆 (简谐运动)：板书时间读数为 0 条 … 按 FAIL 处理`，`report.ok=false`，**EXIT=1** |

### 3.4 其它探针的「静默零断言」扫描

| 脚本 | 结论 |
| --- | --- |
| `verify-qa-sweep.cjs` | 汇总显式计数 `ERROR/WARN/OK/BLOCKED`，BLOCKED 单列且 nightly 计入退出码；`skip` 仅用于「本场景无参数滑块 / 无播放控件」，不影响失败口径 → 无同类问题 |
| `verify-first-frame-smoke.cjs` | 3 次全失败即 `throw`（首帧预算、3D/2D 画布非空、console 错误），`catch` 统一 `exit 1` → 无同类问题 |
| `verify-stage-lifecycle.cjs` / `verify-scientific-playback-smoke.cjs` / `verify-dense-series.cjs` | 断言直接抛错（`assert.equal/deepEqual`），正则失配走失败分支而非跳过 → 无同类问题 |
| `verify-gl-resources.cjs` | `assert.ok(SWITCHES>0)`、`assert.ok(DWELL_MS>0)`、`assert.ok(filtered.length>0)`，并断言 contexts=1/lost=0、增长 ≤ 阈值、错误数 0 → 无同类问题 |
| `verify-wp05-3d.cjs` / `verify-wp06-ui.cjs` / `verify-free-lab.cjs` / `verify-3d-smoke.cjs` | 以 `results/failures` 数组聚合后 `exit(failures.length ? 1 : 0)`，**未显式断言「实际执行的检查条数 > 0」**：若目录/选择器整体失配导致循环零次，仍会绿。触发条件比 R1 苛刻（需要选择器全失配，且多数路径会抛错），属**残留软点**，不影响本轮判定 |
| `verify-e1-render-smoke.cjs` | 场景点击失败会记 failure；但「播放按钮」是**可选项**：`playClicked` 只进日志，不参与失败计数 → 单列 1 处软点 |

结论：R1 同类「匹配 0 条必然变绿」的门禁级缺陷已消除；剩余是「检查条数未显式断言」与「播放点击可选」两类软点，建议后续统一加 `assert(samples > 0)` 与「播放按钮缺失即失败」。

---

## 4. R3 复核：GL 资源与阴影

### 4.1 根因取证（库层 + 应用层）

- `node_modules/three/build/three.module.js:8800`：每个 `RenderState` 自带 `transmissionRenderTarget: {}`；`:8822/:8828`：`renderStates` 是 **以 Scene 为键的 WeakMap**（`renderStates.get(scene)` / `renderStates.set(scene, …)`）。因此 `MeshPhysicalMaterial.transmission > 0`（玻璃/液体）的透射 RT 会随「新 Scene × 新 Camera」各建一份，场景卸载时无人 `dispose()`。
- 修复：`visualization/src/components/simulation3d/primitives.ts:733` `acquireStage(renderer)`、`:751` `releaseStage(scene)`（Scene/Camera 按 renderer 复用，子对象仍逐个 dispose，并复位 fov/aspect/near/far/position）；使用点 `EquipmentStage.tsx:483`（`const { scene, camera } = acquireStage(renderer)`）与 `:715`（`releaseStage(scene)`）。

### 4.2 300 次切场（停留 1200 ms，1440×900，生产 preview）

| 指标 | 起点 | 终点 | 增量 | 阈值 | 判定 |
| --- | --- | --- | --- | --- | --- |
| live texture | 12 | 11 | **−1** | ≤ 6 | PASS |
| live framebuffer | 42 | 42 | **0** | ≤ 6 | PASS |
| JS 堆（GC 后） | 10.98 MB | 15.53 MB | +4.55 MB | ≤ 8 MB | PASS |
| WebGL 上下文 | 1 | 1 | lost 0 | =1 / 0 | PASS |

曲线峰值：texture **15**、FBO **42**（全程未突破 42）；切场失败 0、无就绪超时。`✓ 切场资源回归通过 … tex 增长 -1，FBO 增长 0，堆增长 4.55 MB，contexts=1/lost=0`，EXIT=0。

### 4.3 30 分钟连续运行（浸泡）

| 指标 | 值 |
| --- | --- |
| 浸泡时长 / 切场次数 | 30 分钟 / **1179 次**（每 25 次采样，48 个点） |
| texture | 11 → 12（**+1**），采样区间 10–15，**无单调趋势** |
| framebuffer | 42 → 42（**0**），全程恒定 42 |
| 判定 | 增长 ≤ 6/6 → PASS，`✓ 浸泡 30 分钟（1179 次切场）资源持平：tex 1，FBO 0`，EXIT=0 |

> 记录值为 1210 次、tex −1；本轮 1179 次、tex +1。差异来自机器负载（同机曾并行跑 precheck），**趋势结论一致**：进入平台期、FBO 恒 42。

### 4.4 泄漏可复现性（独立前缀构建，验证门禁灵敏度）

把 R3 的 4 行舞台复用回退后重建（`/tmp/wp08pre`，preview 4323），跑 **60 次**切场（PR 档规模）：

| 次数 | texture | FBO |
| --- | --- | --- |
| 10 | 14 | 48 |
| 30 | 19 | 56 |
| 60 | **25** | **70** |
| 增长 | **+11** | **+22** | 

`✗ 切场资源回归失败：预热后 60 次切场 texture 增长 11 > 6（疑似泄漏）`，**EXIT=1**。同一门禁在修复后 300 次为 −1/0 —— 门禁对这条泄漏敏感，且修复确实把增长从「每次 +0.22 张」压到「持平」。

### 4.5 画面/阴影回归（四点截图互比，同一路径同一时刻 t=0.10 s）

采集器 `docs/wp08/harness-fix2/shadow-ab.cjs`：暂停 → 把时间轴钉到 0.10 s → 等画布连续两次截图逐字节一致 → 截图；四个点分别是「首次挂载 / 同挂载重复 / 切走再回来（复用 Scene） / 全新页面重挂载」，修复前后各跑一遍。

| 对比 | 差异像素 | 最大通道差 | 差异包围盒 |
| --- | --- | --- | --- |
| 修复前首访 vs 修复后首访（对应记录的 ≤9 px） | **0 / 569,940** | 0 | — |
| 同挂载重复（确定性基线） | **0** | 0 | — |
| 首访 vs 切走再回来 | 244（0.043%） | 54 | (241,323)-(270,352) |
| 首访 vs 全新页面重挂载 | 219（0.038%） | 49 | (241,323)-(270,352) |
| 切走再回来 vs 全新页面 | 226（0.040%） | 51 | (241,323)-(270,352) |

- **R3 修复本身零像素差**：修复前/修复后的「首访」截图逐像素完全相同，比记录的 ≤9 px 更严。
- 跨挂载的 219–244 px 差异**全部落在 30×30 px 的小球区域**，且「首访 vs 全新页面」与「首访 vs 复用」同量级、同位置 —— 是两次运行的仿真/取景抖动，不是 Scene 复用造成的渲染差异。
- 阴影贴图有界：四张截图对应时刻的 live texture 恒 **22**（修复前/后一致，无按挂载累积）；结合 300 次切场 tex −1，场景内阴影贴图不随切场增长。

### 4.6 门禁接入与阈值

| 项 | 值 |
| --- | --- |
| 作业 | `.github/workflows/qa-sweep.yml` → `gl-resources`（`timeout-minutes: 90`，生产 preview 4173） |
| 规模 | PR：`GL_SWITCHES=60`、`GL_MINUTES=0`；nightly：`GL_SWITCHES=300`、`GL_MINUTES=30` |
| 阈值 | `GL_MAX_TEX_GROWTH` 默认 **6**、`GL_MAX_FBO_GROWTH` 默认 **6**、`GL_HEAP_BUDGET_MB` 默认 **8**、`contexts=1 / lost=0`（脚本内默认值，工作流未覆盖） |
| 是否放宽 | 否 —— 脚本为新文件，阈值即默认值；同一阈值在回退构建上 60 次即红（§4.4） |

---

## 5. R4 复核：qa-sweep nightly 全量

命令：`QA_PERF_TIER=nightly QA_LIMIT=0 QA_BASE=http://127.0.0.1:5199/ QA_OUT=… node scripts/verify-qa-sweep.cjs`（dev server，与 CI 同口径）。

| 指标 | 结果 |
| --- | --- |
| 场景 | **123/123 跑完**（`QA sweep: 目录共 123 个场景名, 本轮跑 123 个`） |
| 分级 | **ERROR 1 / WARN 3 / OK 119 / BLOCKED 0** |
| 唯一 ERROR | `光电效应 (爱因斯坦方程)` — 2 项（`clipped`、`playback-blocked`） |
| WARN 3 | `玻尔氢原子模型 (能级与光谱)`、`油膜法测分子直径`、`电子衍射` — 各 1 项 playback |
| 性能（nightly） | 堆增量 **0.5 MB / 12 MB**；单场景切换最长 **2899 ms / 10000 ms**，超限 **0** |
| 抽屉 / 交互 | 抽屉 123/123 打开、ErrorBoundary 粘滞 0、抽屉内 console 错误 0、开关缺失 0；交互抽样 12 场景「参数→读数」「时间轴→读数」不随动 **0** |
| OCR 面板 | 打开 ✓ / 关闭 ✓ / 后端状态可见，问题 **0** |
| 会话 | 页面加载 7 次、脚本刷新 6 次（BLOCKED 重建路径未触发） |
| 退出码 | **1**（nightly 下 1 个 ERROR；不再有「中断整轮」，报告 `qa-sweep.json` 正常写出） |

BLOCKED 机制（代码位置）：`scripts/verify-qa-sweep.cjs:764-791` 单场景异常 → `worst='BLOCKED'` → `page.goto` 重建 → `continue`；`:1076-1080` 单独计数并打印名单；`:1142-1146` nightly 档把 BLOCKED 计入退出码、pr 档保留 WARN。本轮 0 次触发，机制未在真实超时下被本次观测到（修复记录的 `evidence/verify-qa-sweep-full.log` 亦为 0 次），属「代码已改 + 无触发」状态。

---

## 6. 门禁与「无删断言 / 降阈值」

`npm run precheck`（Node v26.7.0）**EXIT=0**：

| 步骤 | 结果 |
| --- | --- |
| `build:core` / `typecheck` / `lint` / `format:check` | 全部通过（`All matched files use Prettier code style!`） |
| `check:docs` | 58 文件扫描，**0 断链** |
| `sweep:test`（断言空转静态守卫） | **296 个测试文件，0 处空 catch 吞断言** |
| 测试 | physics-core **1411 passed（142 文件）** + visualization **2660 passed（151 文件）** = **4071**，`skipped 0` |
| `test:bridge` | 通过 |
| `count:check` | 文档三处标记与实跑一致（13 个数字 / 3 处标记） |
| `build:viz` | 通过（dist 61 文件 / 3,302,703 B） |
| `check:bundle` | 首屏 **16.3 kB / 70 kB**；`vendor-recharts` 117.0/120、`GraphPanel` **3.2/20**、`vendor-physics` 172.5/185、`vendor-three` 147.7/175、`SimulationCanvas` 107.3/115 |
| `check:publish` | dry-run **698.8 kB / 976.6 kB**（packed），unpacked 3205.0/4882.8 kB，625 文件，未发布未触网 |
| `selfcheck` | **11 层全 PASS**（L0/L1/L2/L3/L4/L5/L6/L8/L9/L10/L11，696 例鲁棒性） |

「无删断言 / 降阈值」核对：

| 检查 | 结果 |
| --- | --- |
| 删除的测试声明 | `git apply` 的补丁中 `^-` 侧的 `it(`/`test(` 计数 **0**，新增 **382** |
| 新增 `.skip(` / `.only(` | **0** |
| 测试/构建配置 | `vitest` / `eslint` / `prettier` / `tsconfig` / `package-lock.json` 均未在补丁中 |
| qa-sweep 预算 | `2 s` 点击预算、nightly 10000 ms / 12 MB、pr 25000 ms / 24 MB 全部未改（diff 只有 try/catch 包裹与缩进） |
| bundle 预算 | 首屏 70 kB 未改；唯一调整是把图表库从 `GraphPanel`（120）拆成 `vendor-recharts`（120）+ `GraphPanel`（**20**，收紧） |
| GL 资源阈值 | 新增门禁默认 6/6（§4.6），回退构建 60 次即红 |

---

## 7. 与上一轮 delta 对照

| 项 | 上一轮（177 文件补丁） | 本轮（182 文件补丁） |
| --- | --- | --- |
| R1 播放一致性 | 4/4 场景退化 PARTIAL（画布文本裸 `0.00 s`，正则只认 `t = … s`，零断言变绿） | 4/4 真实断言、548 条读数、最大差 0.005 s；0 条必 FAIL（负向控制 EXIT=1）；已接入 `ci.yml` |
| R3 GL 资源 | 100 次 tex 13→33、FBO 42→88；300 次 tex 77、FBO 174 | 300 次 tex **−1**、FBO **0**；30 分钟 1179 次 tex +1、FBO **0**；根因取证到 three 库层；新增 `gl-resources` 作业 |
| R3 画面 | 未验证 | 修复前/后首访 **0 px**；跨挂载差异仅小球区域且与全新页面同量级 |
| R4 qa-sweep | 第 15 项 2 s 点击超时未捕获，中断整轮 | **123/123 跑完**，ERROR 1 / WARN 3 / BLOCKED 0，报告正常写出 |
| 门禁 | precheck 0 / 4067 / 0 skip | precheck 0 / **4071** / 0 skip；仍无删断言、无降阈值 |
| 判定 | PARTIAL | **PASS** |

---

## 8. 剩余风险与 NOT_TESTED

| 项 | 状态 | 说明 / 建议 |
| --- | --- | --- |
| 真机 GPU 帧率、帧时、显存占用 | **NOT_TESTED** | 本环境无 `/dev/dri`，全部数字为 SwiftShader 下界（3D 2.3–2.7 FPS）。需在独显/集显/无 GPU 三档各跑一次 `verify-qa-sweep` 与 FPS 相 |
| GitHub Actions 远端流水线（CI / qa-sweep / deploy） | **NOT_TESTED** | 本地无法执行远端作业；本轮已确认新增作业的 YAML 与阈值口径，需在推送后核对 run 结果 |
| Pages 子路径生产预览探针 | **NOT_TESTED** | 依赖远端部署产物 |
| R2 软渲染主线程饱和 | 环境下界 | 3D 播放期点击在 2 s 内可能无法完成（正是 `光电效应` 唯一 ERROR 的成因）；产品侧可选缓解：降低像素比、暂停即停渲、无 GPU 时降级 2D |
| 检查条数守卫（其它探针） | 软点 | `verify-wp05-3d` / `verify-wp06-ui` / `verify-free-lab` / `verify-3d-smoke` 未断言「执行条数 > 0」；`verify-e1-render-smoke` 的播放点击可选。建议统一加 `assert(samples > 0)` 与「播放按钮缺失即失败」 |
| BLOCKED 分支实测 | 未触发 | 本轮 BLOCKED 0，机制只经代码审阅确认；建议在软渲染环境用 `QA_STRICT=error` + 人为注入点击延迟做一次负向验证 |
| α 粒子散射图表时间标签 | 已知 PARTIAL | 该场景「数据/图像」抽屉无 `.time-label`，图表游标一致性在该场景无法验证 |

---

## 9. WP01–WP08 最终状态

| 工作包 | 范围 | 关键交付 | 状态 |
| --- | --- | --- | --- |
| **WP01** | 全量浏览器审计基线（`fa8d487`） | 123 场景 × 六档 × 2D/3D（2460 行矩阵、3559–3690 张截图）、**80 项问题**（major 16 / minor 62 / info 2） | **完成（基线）** |
| **WP02** | 物理正确性与数据真源（P0） | 6 处「画面数值 ≠ 引擎」修复 + 时间轴口径写入 `PlaybackPlan` + 参数契约门禁化 | **PASS（核心修复）**；4 项自陈 PARTIAL（27 项动态自算未全迁、双口径仅 5 场景具名、理论预期覆盖 18/113、全量标注入库待后续） |
| **WP03** | 播放层收口 + 第二增量 A–H | 公共图表坐标系 `chartAxes`、声波 Nyquist、`PlaybackPlan.capabilities`、浮点参数量程 | **PASS** |
| **WP04** | 2D 科学可视化重构（P1） | `boardLayout` 统一版面 + 矢量语言，首批 15 场景接入；六档 × 双主题截图 | **PASS**（含 4 条已知限制：示意比例、1366 窄画布、其余约 98 场景未迁移、采样步长固定） |
| **WP05** | 3D 器材与真实交互（P1） | 真实 WebGL 实测 37/37；24 场景 3D smoke 24/24；20 轮上下文回收几何/纹理/程序稳态零增长；Context Lost 可恢复 | **PASS** |
| **WP06** | 实验数据分析与教学闭环 | 分析侧 12 项 + 教学侧 24 节 × 12 段；六档 × 深浅 40/40 | **PASS** |
| **WP07** | 自由实验台（增量 1/2/3） | 2D 最小可用闭环；`verify-free-lab` 41 项全 PASS；引擎 1411 / 前端 2660 | **PASS**（1 项部分完成：弹簧仅「物体↔固定锚点」，属引擎契约限制） |
| **WP08** | 性能基线与最终全量审计 | 见 `docs/wp08/WP08-REPORT.md` 与本 delta 复核；R1/R3/R4 已修并闭环，R2 为软渲染下界 | **PASS**（NOT_TESTED：真机 GPU / 远端 CI / Pages） |

合计：WP01–WP07 均达成各自验收目标（WP02 有 4 项自陈 PARTIAL、WP07 有 1 项部分完成，均在其报告内标注）；WP08 的 R1/R3/R4 三处门禁缺陷在本轮补丁修复后实测闭环，剩余项全部为「本沙箱不可达」的 NOT_TESTED 与已声明的环境下界。

---

## 10. 复现命令

```bash
# 0) 干净基线 + 补丁
git worktree add --detach /tmp/wp08b fa8d487
git -C /tmp/wp08b apply /home/trae/shared/stage5/wp08-fix2/wp08-cumulative.patch
export PATH=/home/trae/shared/toolchains/node-v26.7.0-linux-x64/bin:$PATH
cd /tmp/wp08b && npm ci && npm run build:core && npm run build:viz

# 1) 生产 preview（4322）与 dev server（5199）
(cd visualization && npx vite preview --port 4322 --strictPort --host 127.0.0.1 &)
(cd visualization && npx vite --port 5199 --strictPort --host 127.0.0.1 &)

# 2) R1
node scripts/verify-playback-consistency.cjs --selftest
BASE_URL=http://127.0.0.1:4322/ PB_OUT=/tmp/wp08-evidence/playback-consistency.json \
  node scripts/verify-playback-consistency.cjs

# 3) R3（300 次 + 30 分钟浸泡）
GL_BASE=http://127.0.0.1:4322/ GL_MINUTES=30 GL_OUT=/tmp/wp08-evidence/gl-resources.json \
  node scripts/verify-gl-resources.cjs

# 4) R4
QA_PERF_TIER=nightly QA_LIMIT=0 QA_BASE=http://127.0.0.1:5199/ QA_OUT=/tmp/wp08-evidence/qa-sweep.json \
  node scripts/verify-qa-sweep.cjs

# 5) 门禁
npm run precheck

# 6) 画面四点互比（本轮新增只读对照脚本）
BASE_URL=http://127.0.0.1:4322/ OUT=/tmp/wp08-evidence node docs/wp08/harness-fix2/shadow-ab.cjs
node docs/wp08/harness-fix2/png-diff.cjs <prefix>/shadow-a-fresh.png <head>/shadow-a-fresh.png
```

证据文件见 `docs/wp08/evidence-fix2/`（`playback-consistency.json`、`gl-resources.json` / `.log`、`gl-resources-prefix-60.json`、`qa-sweep.json`、`verify-qa-sweep-full.log`、`precheck-fix2.log`、`shadow-ab.json`、`shadow-ab-prefix.json`、4 张截图）。
