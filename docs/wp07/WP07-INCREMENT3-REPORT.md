# WP07 增量 3 报告 — 自由实验台 UI 最小可用闭环（2D）

> 仓库：`physical-modelvis`（PhysVis）
> 基线：`b714997 chore(wp07): 归档增量2 fix2 交付物与证据(不入补丁)`（= 增量 2 累积补丁 `fa8d487 → b714997` 的终审基线）
> 交付形态：**一个**相对 `fa8d487` 的累积补丁 `wp07-inc3-cumulative.patch`（含增量 1 + 2 + 2 的两轮修正 + 本增量 3），在干净 `fa8d487` 上只打这一个补丁即可复现（见第 8 节）
> 范围：自由实验台的**前端最小可用闭环**（2D Canvas）。引擎侧复用增量 2 已验收的 `physics-core/src/experiment`，本增量**未改引擎、未改模型、未改场景**；**不新增任何运行时依赖**，也不新增路由
> 规模口径：引擎注册 **114** 个模型；123 个场景覆盖其中 113 个。自由实验台**不是第 115 个模型**，而是一条平行通道（与 `physics/composition.ts` 同构）

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| 入口 | 顶栏新增「🧰 自由实验台」（`appMode = 'free-lab'`）。教材实验目录、123 场景、既有路由与「🧪 组合实验台」入口**均未改动**（浏览器验收里返回后仍见 147 个目录项 ≥ 123） |
| 懒加载 | `FreeLab-<hash>.js` 懒 chunk：**40.66 kB / gzip 13.35 kB**；首屏 HTML 引用资源未变，`check:bundle` 通过（首屏预算 70 kB 不变） |
| 创建与编辑 | 增删物体、拖拽移动、拖拽设定初速、质量/半径/位置/初速、重力、全局阻尼、弹簧（物体↔锚点）、地面（摩擦/恢复系数）、物体碰撞、`pin` / `horizontal-guide` 约束；滑块与数值输入同源同值，非法值按字段路径拒绝并提示 |
| 播放 | 复用引擎契约层 `PlaybackDescriptor/Controller`（时长/采样/推进/取帧唯一来源）；播放/暂停/重置/单步/进度条/速度档；2D 画布只消费与框架无关图元 |
| 测量 | 8 件工具（坐标尺/速度计/秒表/弹簧测力计/支持力/摩擦力/能量表/动量计），单位由引擎绑定；画布浮层 + 面板表格双出读数，读数取**最近帧**（`round(t/dt)`） |
| 编辑历史 | 快照式撤销/重做，深度 **60**（需求 ≥50）；创建/删除/参数/约束/拖拽/弹簧/环境全覆盖；一次拖拽或一次滑块拖动合并为**一步** |
| 配置 | JSON 导出/导入；未知字段**严格模式拒绝并列出路径**，`ignore` 模式显示 `ignoredPaths`；分享链接 `#free-lab=<token>` 复现配置，刷新后从地址栏恢复 |
| Solver | UI 切换 `analytical` / `euler` / `rk4`；切换**只重算**（solver 与 substeps 不在配置里，类型层就不可能改配置）；误差对比表参考解仅解析解，不可用时按钮禁用并说明 |
| 测试 | 新增 **65 例**单元/组件测试（6 个文件）+ `scripts/verify-free-lab.cjs` 浏览器验收 **41 项全 PASS**；引擎 1411 / 前端 **2656** / 合计 **4067**，全过 |
| 123 个实验 | 未改一行模型与场景：能力表仍 114 条、golden 9 例对拍通过、`SimulationResult` 契约未动 |
| 门禁 | `npm run precheck` **退出码 0**；未删测试、未降阈值；且在干净 `fa8d487` 检出上单次 `apply → npm ci → build:core → precheck 0 → 浏览器 35/35` 复现 |
| 补丁规模 | 累积补丁 **174** 个文件（其中本增量新增/修改 **21** 个） |
| 部分完成 | 1 项：弹簧仅支持「物体↔固定锚点」（引擎契约如此），见第 7 节 |

---

## 2. 交付物

| 交付物 | 路径 | 说明 |
| --- | --- | --- |
| 本报告 | [`docs/wp07/WP07-INCREMENT3-REPORT.md`](./WP07-INCREMENT3-REPORT.md) | — |
| 页面壳 | [`FreeLab.tsx`](../../visualization/src/components/free-lab/FreeLab.tsx) | 左栏（器材/历史/JSON/分享）+ 提示条 |
| 2D 舞台 | [`FreeLabStage.tsx`](../../visualization/src/components/free-lab/FreeLabStage.tsx) | Canvas + 指针编辑 + rAF 时间推进 + 回放条 |
| 检查器 | [`FreeLabInspector.tsx`](../../visualization/src/components/free-lab/FreeLabInspector.tsx) | 物体/环境/弹簧/求解器/测量/诊断 6 段 |
| 画布层 | [`freeLabCanvas.ts`](../../visualization/src/components/free-lab/freeLabCanvas.ts) | 投影 + 图元绘制 + 命中测试（纯函数，可在 Node 断言） |
| 读数层 | [`freeLabMeasure.ts`](../../visualization/src/components/free-lab/freeLabMeasure.ts) | 最近帧取整 + 读数分组/格式化 |
| 分享层 | [`freeLabShare.ts`](../../visualization/src/components/free-lab/freeLabShare.ts) | base64url token、`#free-lab=` 编解码、本地存档 |
| 状态层 | [`freeLabStore.ts`](../../visualization/src/store/freeLabStore.ts) | 配置真源 / 历史 / 求解 / 回放 / 测量 / JSON / 分享 |
| 入口接线 | [`App.tsx`](../../visualization/src/app/App.tsx)、[`visualization.ts`](../../visualization/src/types/visualization.ts)、[`styles.css`](../../visualization/src/styles.css) | 懒加载入口、`appMode` 扩展、六档视口响应式样式 |
| 单元测试 | [`visualization/tests/freelab/`](../../visualization/tests/freelab) | 6 个文件 / 65 例 |
| 浏览器验收 | [`scripts/verify-free-lab.cjs`](../../scripts/verify-free-lab.cjs) | 41 项，含截图与 `verify-free-lab-result.json` |

---

## 3. 需求对照

| # | 需求 | 实现 | 证据 |
| --- | --- | --- | --- |
| 1 | 新增入口，不动 123 导航与路由；懒加载；首屏预算内 | 顶栏新按钮 + `appMode: 'free-lab'`；`lazy(() => import(FreeLab))`；分享链接只写 URL hash | 浏览器「入口」「回归」两项 PASS；`FreeLab` gzip 13.35 kB；`check:bundle` 通过 |
| 2 | 创建/编辑：物体、拖拽移动、拖拽初速、参数、重力阻尼、弹簧、地面、约束；滑块与输入一致，非法值拒绝 | `freeLabStore` 每次编辑走 `FREE_LAB_CONFIG_CODEC.normalize`；`NumberField` 滑块+输入同一路径；`moveBodyLive` 拖拽跟手 | 单测「参数编辑与非法值」5 例；浏览器「拖拽」「编辑」4 项 |
| 3 | 播放：复用统一播放层与单一时间源；播放/暂停/重置/单步；图元画布；深浅主题、六档视口 | `createFreeLabPlayback` 是唯一时间源（`advance` 只喂墙钟增量）；`buildFreeLabScene` 图元由 `drawFreeLabScene` 解释 | 单测画布 7 例；浏览器「播放」2 项 + 六档视口 × 双主题 12 项 |
| 4 | 8 件测量工具在画布出读数，单位绑定，读数取最近帧 | `FREE_LAB_MEASUREMENT`（引擎）+ `readAtNearestFrame`（`round(t/dt)`）+ 画布浮层/面板表格 | 单测「最近帧」7 例；浏览器「测量」4 项（含关闭工具后画布浮层消失） |
| 5 | 撤销/重做 ≥50 步，覆盖创建/删除/参数/拖拽/约束 | 快照历史，`FREE_LAB_HISTORY_LIMIT = 60`；手势合并 | 单测「撤销/重做」4 例（55 步连续撤销/重做、四类编辑覆盖、拖拽一步、空手势不留步） |
| 6 | JSON 导入导出（严格拒绝未知字段并列出路径；ignore 显示 `ignoredPaths`）；分享链接可复现，刷新恢复 | `readFreeLabConfigText` 双策略；`ExperimentConfigError.issues` → 提示列表；`#free-lab=<base64url>` + `replaceState` | 单测 JSON 4 例 / 分享 6 例；浏览器「JSON」2 项、「分享」2 项、「刷新」1 项 |
| 7 | UI 切换 analytical/Euler/RK4 + 误差对比（参考解仅解析，不可用禁用并说明）；切换只重算 | `setSolver` / `setSubsteps` 只重建求解与回放，配置对象引用不变；`compareSolvers` 表格 + 禁用理由 | 单测「切换算法只重算」「误差对比」3 例；浏览器「切换」2 项 +「误差」1 项 |
| 8 | 测试：单元 + 浏览器脚本；不破 precheck、golden、能力表 114 | 65 例 + 41 项；`count:sync` → 4067 | 第 6 节 |

---

## 4. 关键设计决策（都是可被证伪的取舍）

### 4.1 空白实验台默认**关闭地面**

引擎 `defaultFreeLabConfig()` 的默认配置里小球 2 s 内会触地，触地事件让解析分支不可用
（`物体在仿真时长内触地…闭式解不成立`），于是"打开实验台第一眼"就落在"解析解不可用 + 误差对比禁用"。
前端初始配置改为 `freeLabDefaultConfig()`（= 引擎默认 + 地面关闭），即**纯自由落体**：

- 解析解开箱可用（分支 `free-2d`），误差对比立刻能点；
- 学生想研究反弹时再勾选「地面」，界面会明确提示"解析解不适用于当前配置（…），已自动切换到 RK4；实验配置未改动"——这本身是一个教学点；
- 引擎默认值**未改动**（避免动增量 2 已验收的契约），差异只在前端初始配置，单测与浏览器脚本都按此口径断言。

### 4.2 解析解不可用时自动降级，而不是留一块白布

`setGround({enabled:true})` → 解析分支消失。`solveConfig` 的处理：解析不可用且当前算法是 `analytical` 时，
自动用 `rk4` 重算，并把理由写进 `solveNotice` + 画布上方提示。**只改"用哪个算法算"，配置一个字节不动**。

### 4.3 solver / substeps 不在配置里

`FreeLabConfig` 没有算法字段，所以"切换算法改到实验配置"在类型层就不可达。
单测直接断言 `state.config` 引用不变、`exportJson()` 文本逐字节相同。

### 4.4 读数取最近帧（而不是插值）

渲染用 `sampleBodiesAt` 的连续插值（画面平滑），读数用 `round(t/dt)` 取整帧，二者同源于 `tracks`。
单测的可证伪形式：同一采样间隔内前后挪动 0.3·dt，读数**完全不变**；跨一帧则必须变。
若实现偷偷用插值读数，第一条立刻变红。

### 4.5 历史：手势合并 + 深度 60

- 普通编辑（点按钮、输入)每次压一步；
- 画布拖拽、滑块拖动走 `beginGesture/endGesture`，一串连续修改合并为一步；
- 拖回原处松手不产生空历史步（按 `configHash` 判定）；
- 深度 60 > 需求 50，超出后丢弃最旧步。
- 兜底：`window` 上监听 `pointerup/pointercancel` 收尾手势，避免拖到画布外时历史卡在"进行中"。

### 4.6 分享链接与刷新：只写 URL hash，不新增路由

`#free-lab=<base64url(稳定键序 JSON)>`：
- 不占 path，GitHub Pages 不会 404；
- 不与既有 `?embed=os` 查询参数、`appMode` 语义冲突；
- 配置变化即 `history.replaceState`（不 push，避免把每次参数微调灌进浏览器历史），
  于是"刷新 = 恢复 + 仍在自由实验台"；
- App 只做 `hash.startsWith('#free-lab=')` 的**字符串判断**就进自由实验台 —— 刻意不 import 解码器，
  否则会把 `vendor-physics`（gzip 193 kB）拖进 70 kB 预算的首屏包。真正的解码在懒加载的 `FreeLab.hydrate` 里。

### 4.7 与既有工作台的关系：哪里复用、哪里有意不复用

- **复用**：引擎契约层的 `PlaybackDescriptor/PlaybackController`（增量 2 落地的统一播放层，时长/采样/推进/取帧单一来源）、
  `FREE_LAB_MEASUREMENT`（测量唯一实现）、`buildFreeLabScene`（图元唯一来源）、`compareSolvers`（误差唯一来源）。
- **有意不复用**：前端 `visualization/src/scientific/playbackPlan.ts` 的 `resolvePlaybackPlan(result: SimulationResult, …)`
  依赖 `SimulationResult.meta.model`（`ModelType` 字面量联合）。自由实验台不是 `ModelType` 成员，
  伪造 `meta.model` 会污染既有契约与 114 条能力表记录，因此**不伪造**，改用契约层的
  `PlaybackController`（同一"时长唯一来源"原则，同一采样栅格口径：`i·duration/sampleCount`）。
  需要与既有 `SimulationResult` 通道对接时，引擎已提供 `toSimulationResultParts` 做字段级投影。

---

## 5. 不破坏 123 个既有实验

| 检查 | 结果 |
| --- | --- |
| 引擎源码 | 本增量**未改** `physics-core/**`（`git diff fa8d487 HEAD -- physics-core` 在增量 3 段为空） |
| 模型与场景注册表 | 未改；`ModelType` 未新增值；能力表仍 **114** 条 |
| `SimulationResult` 契约 | 未改字段；自由实验台走平行通道 |
| golden 9 例 | `npm run test:core` / `test:viz` 全绿（含 golden） |
| 教材实验目录 | 浏览器验收里「返回教材实验」后仍数到 **147** 个目录项（≥123），组合实验台入口仍唯一 |
| 首屏预算 | 首屏引用资源未变；`check:bundle` 通过（新 chunk 懒加载，gzip 13.35 kB < 通用 60 kB 预算） |

---

## 6. 测试与验证

### 6.1 单元/组件测试（65 例）

| 文件 | 例数 | 锁定的行为 |
| --- | --- | --- |
| `tests/freelab/freeLabStore.test.ts` | 28 | 解析可用性/自动降级、切换只重算、非法值与字段路径、55 步撤销重做、手势合并、JSON 双策略、误差排序与实测阶、同配置可复现 |
| `tests/freelab/freeLabShare.test.ts` | 6 | token 往返逐字段相等、键序无关、URL 保留 query、非本台 hash 返回 null、未知字段 token 被拒、本地存档坏数据回落 |
| `tests/freelab/freeLabMeasure.test.ts` | 7 | 最近帧取整与夹取、帧内不变/跨帧变、读数=轨迹点、8 工具单位、分组与格式化 |
| `tests/freelab/freeLabCanvas.test.ts` | 10 | 投影翻转/等比/居中、网格步长、图元与读数真的画了、深浅主题取色、命中测试 |
| `tests/freelab/freeLabUi.test.tsx` | 11 | 8 工具渲染、工具→读数链路、数值编辑→历史、添加物体、导出/导入与 alert、未知字段路径、分享链接生成；**修正 D1 阻尼勾选、D2 误差表清空、D3 机器精度单元格、D4 夹取提示、D6 适配内容** |
| `tests/freelab/freeLabComparison.test.ts` | 3 | 自由落体 RK4 全档「机器精度」、阻尼弹簧 Euler≈1 / RK4≈4 显示数字、null 与负阶口径 |

### 6.2 浏览器验收（`node scripts/verify-free-lab.cjs`，41 项全 PASS）

覆盖：入口 · 默认解析解 · 8 工具读数带单位 · 最近帧 · 播放推进 + 像素级重绘 · 重置/单步 ·
拖拽移动 · 拖拽初速 · 撤销/重做 · 质量编辑 · 刷新恢复 · JSON 严格拒绝（列出 `legacyField`）·
`ignore` 模式 `ignoredPaths` · 切 Euler（画面像素变化 52 861 个）· 切 RK4 · 误差表 10 行（参考分支 `free-2d`、`rk4#1`）·
工具全关（画布浮层消失）· 工具全开（13 行读数）· 浅色主题（像素变化 557 029 个）·
分享链接复现（质量 2.5）· 返回后目录 ≥123 · 六档视口 × 深浅主题（无横向溢出、画布尺寸 >80 px）· 全程 0 console error。

### 6.3 门禁与计数

- `npm run precheck` **退出码 0**（`evidence/precheck.log`）。
- `npm run count:sync` 后：引擎 **1411** / 前端 **2656** / 合计 **4067**。
- `FreeLab` 懒 chunk：40.66 kB / gzip **13.35 kB**（`evidence/bundle.log`）。
- 分包：本增量把 `physics-core/src/experiment/**` 单独拆成 `vendor-experiment`（gzip **17.27 kB**，
  走通用 60 kB 预算），因此 123 个既有场景用的 `vendor-physics` 仍是 **177.33 kB / 预算 185 kB** ——
  **没有放宽任何既有预算**。实验层独立缓存，改自由实验台不会让主引擎包失效。

---

## 7. 已知限制与部分完成项（不粉饰）

1. **弹簧只有「物体↔固定锚点」一种**（需求写的是"物体间或锚点"）。增量 2 的引擎契约
   `FreeLabSpringConfig = { body, anchor, stiffness, naturalLength, damping }` 只建模了固定锚点这一种；
   要做"物体↔物体"弹簧必须改 `dynamics.ts`（两体受力对称分配 + 相对位移）与配置 schema，
   属于**引擎契约变更**，不在本增量"只做 UI"的范围内。UI 侧已按引擎能力露出（"给选中物体加弹簧"），
   没有假装支持双体弹簧。
2. **画布拖拽被夹在当前视口内**。视口由轨迹 + 15% 边距推导；拖到视口外会被夹住（否则物体会被拖出画布看不见）。
   要做"无限画布/自动平移"需要另一套相机状态，属于后续增量。
3. **编辑会回到 t=0 并暂停**。拖拽与参数编辑改的是**初始条件**（`bodies[i].position/velocity`），
   不是"此刻状态"。这与物理语义一致，但会让"边播边拖"变成"拖完回到 0 再播"。
4. **误差对比是同步计算**。默认配置约 0.3 s 内完成；多体 + 高 substeps 时会短暂卡住界面（无进度条）。
5. **画布读数是固定字号浮层**，不支持缩放/拖动/避让（多物体密集时可能重叠）。
6. **解析解只覆盖引擎既有的 5 个分支**（`static` / `free-2d` / `axis-1d` / `friction-slide` / `two-body-impulse`）；
   其余配置一律自动降级 RK4 并禁用误差对比（这是引擎设计，不是 UI 缺陷）。
7. **撤销深度 60**（需求 ≥50），超出后丢弃最旧步；手势合并意味着"一次拖拽 = 一步"。

---

## 8. 复现步骤

```bash
# 干净基线
git worktree add --detach /tmp/wp07-inc3 fa8d487 && cd /tmp/wp07-inc3
git apply /home/trae/shared/stage4/wp07-inc3/wp07-inc3-cumulative.patch
npm ci
npm run build:core        # 前端消费 physics-core/dist
npm run precheck          # 期望退出码 0
npm run test:smoke:freelab   # 期望 41 项 PASS（自动起 vite preview:4173）
```

补丁配方（在任务分支上生成，排除交付物镜像目录）：

```bash
git diff fa8d487 HEAD -- . ':(exclude)wp07-deliverables*' > wp07-inc3-cumulative.patch
```

---

## 9. 证据清单

| 文件 | 内容 |
| --- | --- |
| `evidence/precheck.log` | `npm run precheck` 完整输出（退出码 0） |
| `evidence/count.log` | `npm run count:sync` 计数（1411 / 2656 / 4067） |
| `evidence/bundle.log` | `npm run build:viz` + `check:bundle`（FreeLab gzip 13.35 kB；`vendor-experiment` gzip 17.27 kB） |
| `evidence/verify-free-lab.log` | 浏览器验收完整输出（41 项） |
| `evidence/clean-baseline-verify.log` | 干净 `fa8d487` 检出上 `apply → npm ci → build:core → precheck 0 → 浏览器验收 41/41` |
| `evidence/verify-free-lab-result.json` | 逐项结果（机器可读） |
| `evidence/screens/*.png` | 六档视口 × 深浅主题 12 张 + 播放/拖拽/浅色/误差表/分享页 5 张 |
| `wp07-inc3-cumulative.patch` | 相对 `fa8d487` 的累积补丁 |
| `evidence/golden-baseline-diff.md` | 干净 `fa8d487` vs 当前提交的 **123 场景**数值快照对比（118 一致 / 5 差异） |
| `evidence/golden-baseline-fingerprints.json` | 两侧逐场景指纹（可独立复核，24 kB） |
| `evidence/inc3-scope-vs-inc2.txt` | 与已验收 inc2 树逐文件 diff：`physics-core/src` **零差异** |
| `SHA256SUMS.txt` | 上述产物的 sha256（补丁不可能包含自身哈希，故哈希清单独立成文件） |


---

## 10. 验收修正轮（inc3-fix，对应评审 D1–D6）

| 编号 | 评审意见 | 修法 | 证据 |
| --- | --- | --- | --- |
| **D1**（必修） | 勾选全局阻尼立即回弹，系数输入在关闭时禁用 → 死锁 | `setDamping` 在"勾选开启且没有可用系数"时自动补 `lastDampingCoefficient`（首次 0.1，之后恢复上次非零值），系数输入随之启用；引擎仍按原契约拒绝 `enabled:true, coefficient:0`（JSON 导入按路径报错），但 UI 正常路径永远产出合法配置 | 单测 4 例（自动补系数 / 播放能量下降 / 关-开不丢系数 / JSON 仍拒绝）+ 浏览器 2 项（`c=0.1`、机械能 9.8 → 9.036） |
| **D2** | 解析解不可用时旧误差表残留，误读 | `installSimulation` 在每次重解时清空 `comparison`/`comparisonError`；表格仅在解析解可用时渲染，不可用时只显示原因 | 单测 3 例（配置变/换算法清空、不可用给理由）+ UI 1 例 + 浏览器 1 项（表消失 + 理由文案） |
| **D3** | RK4 实测阶在误差 ≈1e-13 时显示 −2.988 | 新增 `describeObservedOrder`：位置误差 ≤ `1e-12` 时显示「机器精度」并给出双精度解释，负阶归为「—」；表格单元格带 `data-numeric` 与悬浮说明 | 单测 3 例（自由落体 RK4 全档机器精度 / 阻尼弹簧 Euler≈1、RK4≈4 / null 与负阶）+ UI 1 例（逐单元格断言）+ 浏览器 1 项 |
| **D4** | 数值控件越界静默夹取，质量 0 无反馈 | `NumberField` 新增 `onClamp`；实验台统一用 `LabField` 包装，夹取时提示「…已调整到允许范围 0.1–10 kg（输入 0，采用 0.1）」；并修复"提示被同一次 commit 清空"的顺序 bug（`pendingAdjustment` 跨提交保留） | 单测 2 例（notifyAdjusted、提示跨提交）+ UI 1 例（质量 0 → 可见提示）+ 浏览器 1 项 |
| **D5** | 缺干净基线的 golden 快照/比对；`m11-wave2` 几何断言被放宽；播放期望值随 50 ms 钳制的改动未说明 | 见 §10.1–§10.4 | 见各小节 |
| **D6** | 默认视口 x 只有 ±0.5 m，拖拽总被夹 | 新增 `fitViewport`：内容包围盒 ∪ 当前各体位置 ∪ 最小 **4 m × 3 m**，再留 8% 边距；拖拽视野自动扩张，不再夹在初始视口；工具栏新增「适配内容」 | 单测 3 例（最小视野、点并集与边距、覆盖视口下绘制与命中一致）+ 浏览器 1 项（拖到 `x=13.79` 仍生效，取景后不改配置） |

> 顺带修正一条**无提示的测试空转**：原先"误差表显示机器精度"的 UI 断言只检查整张表的文本，而解释段落本身就含「机器精度」四字，因此即使单元格没改也会绿。现在改为逐单元格断言（`td[data-numeric]` 中必须出现 5 个「机器精度」且无负号开头）。

### 10.1 干净 `fa8d487` 上的 123 场景数值快照对比

工具：[`scripts/wp07-baseline-scene-diff.mts`](../../scripts/wp07-baseline-scene-diff.mts)（新增）。判据与 `docs/wp07/GOLDEN-DETERMINISM.md` 的教训一致：**不舍入、不用 `Math.pow`**，直接把轨迹/关键帧/图表/诊断/maxValues 的数值投影 `JSON.stringify` 后取 sha256；文案与标签不计入。

同一份工具在两个工作树各跑一次（两侧 Node 均为 v22.23.4）：

| 项目 | 结果 |
| --- | --- |
| 场景数 | 123（两侧都是 123） |
| 逐点一致 | **118** |
| 有数值差异 | **5**（对应 **4 个**已验收的 WP02 模型修复） |

| 场景 | 模型 | 最大相对偏差 | 差异性质 |
| --- | --- | --- | --- |
| `force-composition` | `force-composition` | 9.10e+1 | `trajectories[*].velocity.x` —— WP02 修正合力合成后的水平速度（原来漏了分力） |
| `sound-waveform` | `sound-waveform` | 结构 | `diagnostics.maxValues.sampleCount / sampleIntervalMs / sampleRateHz` 新增诊断键 |
| `circuit` | `circuit` | 结构 | `charts.vx_t.points[50]`（工作点）+ `maxValues.bulbColdResistance / bulbWorkingI` 新增键 |
| `bulb-vi` | `circuit` | 结构 | 同上（与 `circuit` 共用 `circuit` 模型） |
| `photoresistor` | `photoresistor` | 3.00e+0 | `trajectories[*].velocity.x` —— WP02 修正光敏电阻支路电流/速度 |

口径说明（与评审的"4 个场景"略有出入，以实测为准）：**4 个模型**（`circuit`、`force-composition`、`photoresistor`、`sound-waveform`）被 **5 个场景**使用 —— `circuit` 模型同时被 `circuit` 与 `bulb-vi` 两个场景引用。因此"模型数 4 / 场景数 5"。这四个模型的改动属于**已验收的 WP02 修复**，不是增量 3 引入的：增量 3 相对已验收增量 2 的树 `physics-core/src` **零差异**（`evidence/inc3-scope-vs-inc2.txt`）。

### 10.2 "golden 9/9" 的口径（只证明此后不漂移）

- `visualization/tests/accuracy/solver-golden-parity.test.ts` 有 **9 个用例**，比对对象是 `fixtures/wp07-solver-golden.json`，而该夹具由**当前提交**抓取（123 条记录、4 类容差）。
- 因此 9/9 只证明「从此以后不再漂移」，**不能**证明与 `fa8d487` 一致 —— 后者由 §10.1 的跨树快照对比给出（118 一致 + 5 处已验收差异）。
- 累积补丁包含 WP01–WP06 与 P2 的全部前序阶段；本沙箱的仓库历史被压平为「`fa8d487` + 一个提交」，所以不能再用 `git log` 区分阶段归属，改用两点证据：① 与 inc2 交付树逐文件 diff（`physics-core/src` 零差异）；② 补丁文件清单（增量 3 只新增/修改 `visualization/**`、`scripts/**`、`docs/**`）。

### 10.3 `m11-wave2` 四条几何断言：已恢复严格度

上一版把这 4 条从"精确几何等式"退化成三个不等式 + 一个区间（`x+width < 900×0.26`、`y+height/2 < 300`、`6 < width ≤ 20`），本质是把"薄片必须贴在双缝挡板左缘、覆盖上缝光轴"降级成"大概在左上角"。现在按当前绘制代码的真实几何恢复为**精确断言**，且不再硬编码布局常量，而是用同一帧的缝孔圆弧（r = 2.4 px）反推 `slitX` / `S₁`：

| 断言 | 现在（严格） |
| --- | --- |
| ① 尺寸 | `width ≈ min(20, 6 + 8·t)`（10 位小数）、`height === 16` |
| ② 水平 | `x + width ≈ slitX − 8`（右缘贴挡板左侧 8 px）、`x < slitX` |
| ③ 竖直 | `y ≈ S₁.y − 10`、`y < S₁.y < y + height`（必然覆盖上缝光轴） |
| ④ 存在性 | `slab !== undefined` ⇔ `filmThickness > 0 && filmN > 1`（与渲染条件同构） |

比原来的不等式**更严**（精确等式取代"小于某个大数"），且与"薄片画成固定 16 px 高徽标、厚度编码在宽度里"的现行画法一致。`m11-wave2-physics.test.ts` 全绿。

### 10.4 播放类期望值随 50 ms 钳制的改动说明

前序阶段（WP03/WP04）在 [`playbackTimeline.ts`](../../visualization/src/scientific/playbackTimeline.ts) 引入两级钳制：

- `MAX_PLAYBACK_FRAME_STEP_MS = 50`：**单帧最多推进 50 ms**；
- `MAX_PLAYBACK_HARD_STEP_MS = 100`：页面从后台恢复时，单帧最多结算 100 ms（不补算隐藏期间的几秒）。

因此下列期望值被改写，并在测试里就地写明原因：

| 测试 | 旧期望 | 新期望 | 原因 |
| --- | --- | --- | --- |
| `pendulum-playback-store` "长间隔不整段追补" | 1.000 s | **0.05 s** | 1000 ms 的 rAF 间隔被 50 ms 上限截断 |
| 同上 "250 ms 间隔按时间膨胀推进" | 0.250 s | **0.05 s** | 同上 |
| 同上 "隐藏 5 s 后恢复" | 5.000 s | **0.15 s** | 隐藏前 50 ms + 恢复后一帧 100 ms（硬上限） |
| `projectile-playback-store` "250 ms 间隔截断" | 0.750 s | **0.05 s** | 同上；帧读取也改用 0.05 s 定位 |

理由：标签页挂起后 `requestAnimationFrame` 的 `dt` 可能是数秒，一次性推进会让动画"跳帧"且与单步/帧语义冲突；钳制保证每帧最多 50 ms 的物理推进，代价是恢复瞬间不追平（由 100 ms 硬上限兜底，表现为明确慢放而不是跳进）。这些是前序阶段的已验收改动，**增量 3 未再修改**，此处仅存证。
