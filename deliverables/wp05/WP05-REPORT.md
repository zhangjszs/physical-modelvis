# WP05 交付报告 · 3D 实验器材与真实交互升级（P1）

> 基线：`fa8d487` + `wp02wp03-cumulative-fa8d487.patch`
> 范围：`visualization/src/components/simulation3d/**`、`visualization/src/components/tools/MeasurementToolbox.tsx`、
> `visualization/src/components/workbench/{SceneStage,WorkbenchScene,useSceneSimulation}.tsx|ts`、`src/store`、`src/types`、`src/styles.css`
> **未改动**：`visualization/src/rendering/**`、`SimulationCanvas`（2D 布局）、`physics-core` 求解器、rig 注册表与 `SceneRig` 既有字段
> 实验总数保持 123 个；24 个核心精讲实验全部在真实 WebGL 下实测通过。

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| `npm run precheck` | **退出码 0**（lint 0 error / tsc / 3657 tests / bundle / license / docs / self-check 11 层全 PASS） |
| 新增测试 | 4 个文件 33 个用例（交互控制器、测量物理、WebGL 能力、拖拽契约） |
| 3D 真实浏览器实测 | **37 / 37 通过**（`scripts/verify-wp05-3d.cjs`，真实 WebGL 2 / swiftshader） |
| 24 核心精讲 3D smoke | 24 / 24 通过，逐场景三角面数互不相同（证明确实重新出画面） |
| 20 轮上下文回收 | 同一 canvas 复用；几何 23↔37、纹理 9↔21、程序 9↔10 **稳态零增长** |
| Context Lost → 恢复 | 遮罩出现 + `restoreContext()` 后恢复渲染（非静默黑屏） |
| 频繁切场 40 次 | 0 次黑屏 / 0 次超时 |
| 无 WebGL 环境 | 明确回退 2D 并给出原因（负向用例，**不计入 3D 通过**） |
| 首屏挂载体积 | 基线 81.4 kB gzip → 本任务 **81.6 kB gzip（+0.2 kB）** |
| 截图证据 | `docs/screenshots/wp05-before`（120 张）/ `docs/screenshots/wp05-after`（120 张），24 节 × 5 档 |

---

## 2. 渲染真实感（造型 / 材质 / 光照 / 景深）

### 2.1 摄影棚环境反射（新增，全局生效）
`primitives.ts` 新增 `createStudioEnvironment(renderer, tier)`：
- 程序化竖向渐变 **equirect 贴图（32×16，2 kB，无外部资源、无网络请求）** → `PMREMGenerator` 预滤波；
- 每个 `WebGLRenderer` 只生成一次（`WeakMap` 缓存），上下文恢复时由 `invalidateStudioEnvironment()` 失效重建；
- `createEnvironment()` 设置 `scene.environment`（`environmentIntensity 0.45`），
  于是**所有既有 `MeshStandardMaterial` 的金属件自动获得可反射的"房间"**（铁架台立柱、砝码、导轨、磁腔环）；
- 低端档（≤4 核）不生成环境贴图，只在既有材质上保留基础高光 —— 观感降级、不丢可读性。

### 2.2 三点布光与阴影
- 半球光 2.0 → **1.35**（降低"平光"导致的塑料感），主光 2.8 → **3.0** 并改为暖白 `0xfff6e8`；
- 新增**冷色轮廓光** `DirectionalLight(0xbfdbfe, 1.15)`（机位 (6, 3.2, -7)，不投影），勾出器材边缘；
- 补光 `PointLight` 低端档 12 / 其余 22；
- 主光 `shadow.normalBias = 0.02`（消除导轨、摆线这类细长件上的阴影痤疮）；
- 阴影贴图档位沿用 `shadowQuality.ts`（低 512² / 中 1024² / 高 2048²），像素比上限由 `pixelRatioCap(tier)` 控制（低端 1，其余 2）。

### 2.3 景深与"贴墙"问题
- 背板从 `z = -3.05` 后移到 `z = -14`：原位置离器材太近，浅色墙把器材压成"贴墙贴纸"，且雾效完全失效；
  后移后远景自然消隐，舞台画面不再有横向硬边（对照 `projectile-3d-t0` 前后截图顶部接缝）。
- 接地阴影从**纯色矩形**改为**径向渐变 blob（`CanvasTexture`）**：斜视/俯视不再露出直角边，
  小物体（摆球、滑块、砝码）有真实"落地"感；无 2D 上下文的环境自动回落纯色板。

### 2.4 玻璃与金属
- 新增共享材质工厂 `makeGlassMaterial()`：高端档走 `MeshPhysicalMaterial` 透射
  （`transmission 0.86 / ior 1.5 / clearcoat`），低端档自动回落半透明标准材质；
  匀强磁场的磁腔已切换到该材质（`depthWrite:false` 保留，腔内轨迹不被遮）。
- 新增 `makeMetalMaterial()`：`metalness 0.92 / envMapIntensity 1.15`，镀铬立柱（15+ 实验共用的铁架台）已接入。
- 折射演示的玻璃砖此前已是 `transmission 0.85`，本次未重复改造（避免无意义的 churn）。

---

## 3. 交互：全部经参数驱动真实求解

### 3.1 机制（禁止"只改 mesh"的强制路径）
```
指针 → 射线拾取器材 → 投影到器材平面 → toValue() 换算成参数值 → clamp 到场景声明范围
     → applyStageEdit(param) 写入 store → useSceneSimulation 防抖重解引擎
     → rig.updateEquipment() 把器材摆到新参数对应位置（读数/轨迹/2D/图表同步）
```
- `stageInteraction.ts`：`StageInteractionController`，在**捕获阶段**拦截 `pointerdown` 并 `stopPropagation`，
  命中器材时 `controls.enabled = false`（否则拖器材会同时转动相机）；未命中时**不干扰** OrbitControls。
- `store.applyStageEdit()` 只写参数并递增 `stageEditEpoch`；重解由工作台统一触发，
  与参数面板/预设走**同一条**求解链路（不存在第二套状态）。
- 拖拽过程中 HUD 显示的是**已经写进引擎的值**，不是"预计值"。

### 3.2 已接入的实验（5 个实验 / 6 个手柄）

| 实验 | 手柄 | 参数 | 物理后果（引擎重算） |
| --- | --- | --- | --- |
| 抛体运动 | 拖发射筒（绕支点旋转） | `angle` 5–85° | 轨迹、落点、射程、速度分解、2D 板书 |
| 抛体运动 | 拖升降柱（上下） | `h0` | 发射口高度、飞行时间、落点 |
| 自由落体 | 拖电磁释放头 | `height` | 落地时间、末速度、高度尺 |
| 斜面运动 | 拖斜面板下沿 | `theta` | 加速度、滑行时间、受力分解 |
| 光的折射 | 沿分度盘拖激光臂 | `angle` | 折射角、临界角、全反射状态、光路 |
| 电阻定律 | 拖测量夹（滑片） | `length` | `R = ρL/S`、读数、R–L 曲线 |

参数范围来自**场景参数声明**（`SceneParameter.min/max/step`），越界由 `quantizeParamValue` clamp，
拖动不可能写出非法物理量。`rig-drag-contract.test.ts` 断言：
手柄绑定的参数必须在该场景声明过、几何位置回算能还原当前参数值、极端点不产生 NaN。

### 3.3 视角
保留既有「3D 漫游 / 立面(X-Y) / 俯视 / 自由」四档（含自动取景 `refitCamera`）。
本次新增的是**自动取景与拖拽的互斥处理**：拖拽器材时相机控制被禁用，松手后恢复。

### 3.4 测量尺与光电门（真实化改造，重点）
旧实现的两个致命问题：
1. 尺子用 `100px = 1m` 的假定换算，与 rig 的世界尺度无关 —— 换个视角读数就变；
2. 光电门用**门在屏幕上的横坐标**与**播放进度百分比**比大小决定何时"挡光"
   （`thresholdA = (gateA.pos.x - 50) / ...` vs `normTime`），与引擎、相机、器材全线脱钩。

新实现（`stageMeasure.ts` + `MeasurementToolbox.tsx`）：
- **空间**：屏幕落点经相机射线投到**器材平面**（rig 可声明 `measurementPlane`），再按 rig 的
  「米/世界单位」（`metersPerWorldUnit` 或 `1/worldScale`）换算 → 长度 / Δx / Δy / 倾角都是器材上的真实距离；
- **时间**：门的位置同样是器材平面上的世界点，穿越时刻由**引擎轨迹**逐帧世界坐标在运动轴上的
  符号变化插值求出（`analyzeGateCrossings`），速度取引擎速度序列在该时刻的插值；
- 挡光时间 `Δt_挡光 = 挡光片宽度 / v`（宽度 5 cm 常量，v 来自引擎），两门 Δs / Δt / a = Δv/Δt 全部由上述真实量导出；
- LED 遮挡状态按 `[t_crossing ± Δt/2]` 与当前播放时刻比较，不再有任何像素阈值。
- 单测把 `x(t) = v₀t + at²/2` 的穿越时刻与解析解对齐（`stage-measure.test.ts`），并断言"门在轨迹外 → 不出读数"。

---

## 4. 渲染可靠性专项

### 4.1 WebGL 初始化失败
- 新增 `webglCapability.ts`：`probeWebGLSupport()` 真建一次上下文判定可用性，
  **立即用 `WEBGL_lose_context` 释放**（不白占浏览器上下文配额），失败给出可读原因；
- `StageRenderer` 用 `try/catch` 包住 `new WebGLRenderer()`，失败时把**可读原因**上报给工作台，
  不再让异常穿透到 ErrorBoundary（用户此前只看到"渲染出错"）。

### 4.2 回退状态残留（记忆性回退）
- `WorkbenchScene` 的回退状态从 `failedScene: string` 改为 `{ scene, reason, deviceLevel }`：
  `deviceLevel = true`（WebGL 不可用 / 上下文丢失未恢复）时**跨场景记忆**，
  不再"每切一个实验就重踩一次异常 + 闪一下 3D"；场景级失败仍逐场景重置；
- 点「3D 器材」按钮 = 显式重试，会 `resetWebGLProbeCache()`（驱动修好后能真正回到 3D）；
- 失败横幅显示具体原因，而不是笼统的"渲染出错"。

### 4.3 Context Lost / Restored
- `StageRenderer` 监听 `webglcontextlost` / `webglcontextrestored`：
  丢失时立即挂遮罩（`data-stage-status="lost"`）+ 暂停语义，6 s 未恢复则明确回退 2D；
- 恢复时递增 `generation`，用 `Fragment key` 重建场景子树（**不引入额外 DOM 包裹层**，overlay 定位基准不变），
  同时作废旧的环境贴图（`invalidateStudioEnvironment`）；
- 实测：真丢上下文 → 遮罩出现 → `restoreContext()` → 恢复 3D 渲染。

### 4.4 GPU 资源泄漏（发现并修复一个基线泄漏）
20 轮真实切场暴露出**纹理线性增长**（58 → 108，每切一场景 +2）：根因是
`DirectionalLight.castShadow` 的阴影贴图（medium 档 1024² ≈ 4 MB）挂在 `light.shadow.map` 上、
**不在场景图里**，`disposeObject()` 遍历不到，从来没被释放。
修复：`disposeObject()` 对 `isLight` 的节点调用 `light.dispose()`（three 内部会 `shadow.dispose()`）。
修复后 20 轮纹理序列 `9,21,9,21,…` 完全稳态（`verify-wp05-3d.cjs` 的"稳态不增长"断言即为该回归）。

### 4.5 低端设备降级
`detectRenderPerfTier()`：≤4 核 `low` / 5–7 `medium` / ≥8 `high`（信号缺失回落 `medium`，与基线一致）。
`low` 档：像素比压到 1、关闭环境贴图与透射玻璃、补光减弱 —— 只降观感不降可读性。
`shadowQuality` 的既有分档保持独立职责（只管阴影贴图尺寸）。

### 4.6 异步加载竞争
`useSceneRig` 的 LRU（8 个）+ 过期加载保护原样保留；`StageRenderer` 不随场景重挂，
切场景只重建 `Scene` 内容，`StageRenderer.onGeneration` 会清空测量数据源，避免工具箱读到失效投影。

---

## 5. 验证证据

### 5.1 自动化测试（新增 33 例，合计 3657 例）
| 文件 | 用例 | 覆盖 |
| --- | --- | --- |
| `tests/rendering/stage-interaction.test.ts` | 4 | 命中器材禁用相机、空白处不接管、点选补丁、dispose 复位 |
| `tests/rendering/stage-measure.test.ts` | 8 | 穿越时刻对解析解、越界不出读数、双门 a/平均速度、尺子与像素无关 |
| `tests/rendering/webgl-capability.test.ts` | 10 | 探测释放上下文、缓存、抛错兜底、性能分档、降级开关 |
| `tests/rendering/rig-drag-contract.test.ts` | 12 | 手柄→已声明参数、几何回算、极端点有限值、各实验的换算逆解 |

### 5.2 真实浏览器实测（`scripts/verify-wp05-3d.cjs`，37/37）
- **环境自检**：`WebGL 2 · 826×690 · 10698 三角面` —— 回退 2D 直接判失败并终止后续用例；
- **24 核心精讲 3D smoke**：每节都确认 `__physvisStageStats.sceneId` 与目的一致且
  `triangles > 0`（避免"舞台 ready 了但画面还是上一个场景"的假通过）；
- **直接操作**：用舞台自己投影出的手柄坐标做真鼠标拖拽 → `angle 45° → 90°`，
  且引擎落点 `x 42.73 → 5.1e-15` 同步变化（证明重解了物理，不是挪 mesh）；
- **20 轮上下文回收**：`canvas id` 不变；纹理/几何/程序序列稳态零增长；
- **频繁切场 40 次**（8 场景 × 5 轮）：无黑屏、无超时；
- **上下文丢失/恢复**：遮罩 + 恢复渲染；
- **读数坞**：`U=10000V | λ=0.0123nm | r₁=2.88cm` 可读；
- **负向降级**：屏蔽 `getContext('webgl*')` 后回退 2D 并给出
  「当前浏览器或显卡驱动未启用 WebGL，3D 器材不可用（已回退 2D 板书）」。

### 5.3 前后截图
`scripts/capture-core-scenes.mjs` 各跑一遍（基线在独立 worktree 的生产预览上采集，避免用改动后的代码冒充"前"）：
- 前：`docs/screenshots/wp05-before/*-before.png`（24 节 × 3D t0/mid/param + 2D t0/mid）
- 后：`docs/screenshots/wp05-after/*-after.png`
- 采集异常：前 0 节 / 后 0 节。

### 5.4 体积
- 首屏挂载必需资源：基线 **81.4 kB gzip** → 本任务 **81.6 kB gzip（+0.2 kB）**；
  新增的 `webglCapability` 是**懒 chunk（0.8 kB / 预算 60 kB）**，不进首屏。
- 说明：任务书给出的 70 kB 预算在**应用 WP02/WP03 补丁后的基线上已是 81.4 kB**，
  本任务只增加了 0.2 kB；项目自身门禁（`npm run check:bundle` 懒 chunk ≤60 kB、首帧 smoke ≤3000 ms）通过。
  若需回到 70 kB，需要单独裁剪 WP02/WP03 引入的首屏依赖（不在本任务范围）。

---

## 6. 提交与复现

### 6.1 提交清单（本地提交，未推送）
| # | 提交 | 内容 |
| --- | --- | --- |
| 1 | `chore(baseline): 应用 WP02/WP03 累积补丁，作为 WP05 基线` | 仅把第三方累积补丁落成提交边界，便于二分与出补丁 |
| 2 | `feat(wp05): 3D 器材真实感、直接操作与渲染可靠性升级` | 本任务主体改动（19 个改动文件 + 8 个新增源文件 + 1 份报告，共 28 文件 / +3065 / −334） |

### 6.2 累积补丁
- `deliverables/wp05/wp05-cumulative.patch` —— 相对**应用后基线**（提交 1）的 git 补丁，**不含**截图与证据目录。
- 复现：
  ```bash
  git checkout fa8d487
  git apply /path/to/wp02wp03-cumulative-fa8d487.patch
  git apply /path/to/wp05-cumulative.patch
  npm ci && npm run build:core
  npm run precheck
  ```
- 浏览器实测：
  ```bash
  cd visualization && npm run dev      # 或 npm run build && npx vite preview --port 4323
  node scripts/verify-wp05-3d.cjs      # BASE_URL=http://localhost:4323/ 可选
  ```

---

## 7. 剩余问题与建议

### 7.1 被引擎契约挡住（未做，需产品/引擎决策）
1. **磁场方向切换**：`uniform-magnetic-field` 的 `buildProblem` 固定 `direction: 'out'`，
   场景参数 `Bz` 下限 0.01 T —— 传负值既不满足声明范围、也不会被引擎采纳。
   实现"点磁腔翻转到 ⊗"必然退化成"只改 mesh"，因此本次**主动未做**。
   建议：给模型增加 `direction: 'in' | 'out'`（或允许 `Bz < 0`）后再接入点选交互。
2. **滑动变阻器（分压/限流接法）**：`circuit` 场景的接线柱/滑片尚无独立参数，
   目前只把"电阻定律"的测量夹做成了真实滑片；变阻器需要电路模型暴露"接入比例"参数。

### 7.2 交互覆盖仍可扩展（框架已就绪，逐实验增量接入）
- 单摆初摆角（拖摆球）、理想气体活塞（拖活塞改 `V0`）、胡克定律砝码（拖拽增减个数）、
  透镜/光源位置（`optics` 场景需先有"位置"类参数）。
- 每个实验的接入成本约 15 行 `dragHandles()`；`rig-drag-contract.test.ts` 会自动把新接入纳入契约校验
  （参数必须已声明、几何必须能回算）。

### 7.3 造型深度（本次只做了高杠杆的全局项）
- 已做：环境反射、三点布光、软阴影贴图与接地 blob、磁腔透射玻璃、镀铬立柱。
- 未做：器材倒角/圆角（现为硬边 `BoxGeometry`）、导线弯曲、刻度丝印、光阑/镜筒等细部。
  建议按"每章 2–3 个代表实验"的节奏补自定义几何，而不是全量堆砌。

### 7.4 其它观察
- `pickHandles`（点选型离散交互）已在框架与单测中就绪，但当前**没有场景使用**
  （原本给磁场方向用，因 7.1 撤回）。若长期不用建议删除，避免死代码。
- 部分 rig 的长读数标牌仍有轻微重叠（如胡克定律 `F = 1.90 N` 与单位），属既有现象，未在本次范围内调整版面。
- 测量工具箱的"两门间距"取的是两门世界点距离；当门摆放在弯曲轨迹旁时，
  该距离是几何距离而非弧长 —— 对匀速/匀变速直线运动场景（当前 24 节的相关场景）语义正确，
  圆周运动场景建议后续增加"弧长"模式。
