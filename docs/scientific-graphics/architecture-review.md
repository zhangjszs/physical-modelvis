# PhysVis Scientific Graphics｜源码审计与 26 周实施设计

2026-11-29 · 北京时间 · 供 Owner 与实现者评审 · 状态为提案。审计对象是远端默认分支 `main` 的完整提交 `2eda0545f95fafde977b40b0cda1396eca4f7f98`。下文源码索引固定在这一提交，Issue 与里程碑链接反映查询当日状态。建议以一次“换数据源后画面与图表仍然正确”的现场演示衡量引擎价值。

## 一、现有架构审计

### 基线、治理与证据级别

| 核对项 | 2026-11-29 结果 | 工程含义 |
|---|---|---|
| 分支与版本 | 远端 HEAD 符号引用、GitHub commits/main API、隔离 clone 三者一致；11 月 23 日最后提交为 M11 Wave 2 交接 | 与上轮 SHA 恰好相同；任务管理已有后续变化 |
| 开放项 | 22 个 Issue，开放 PR 为 0。M11 剩 #185–188，M12 为 #192–203；其余 #44、#167、#171、#189、#191、#205 | #44 为 React 19 延期项，#167 为浏览器安装可靠性；不能把 22 单都当引擎开发量 |
| 实际 GitHub milestones | 两个 M8 各 2/2、M9 2/2、M10 8/8，均关闭；M11 已关 9/13、M12 已关 0/12，二者开放 | `.agent/PLAN.md` 中 M11 5/13 和 Wave 2 队列属于历史；#179–182 已关闭 |
| 当前优先次序 | #205（P0，报告的是 Owner 本地 e47f255 混入 IDE 脏改动，阻塞推送）→ M11 剩余物理缺陷 → M12 → #191 → #171 → #189 | 此处只能验证远端基线与工单；无法从干净 clone 验收 Owner 本地修复或 Node 26。D72、D75 以 D75 补充后的顺序为准 |
| #103 与 D31 | #103 已完成调查，#121 将结果落档。D31 已确认为 C（暂缓）；文档里早期“pending”已过时 | 原语批量提取、CanvasRenderer 切分、FormulaPanel 数据外迁三张派生实施单不建、不进 ready。如将来触及，须新决策；窄范围正确性问题可独立分拣 |
| 工程约定 | 根 AGENTS.md 要求 core 重建 dist、守卫式 extra 与类型化 charts、单源数值和针对性回归；#56 保留独立 3D Boris 通道 | 新适配器不得把二维 TrajectoryPoint 改成全仓 2D/3D 联合；仓库已经是 npm workspaces |

证据：[HEAD](https://github.com/zhangjszs/physical-modelvis/commit/2eda0545f95fafde977b40b0cda1396eca4f7f98) · [开放 Issues](https://github.com/zhangjszs/physical-modelvis/issues) · [PR](https://github.com/zhangjszs/physical-modelvis/pulls) · [里程碑](https://github.com/zhangjszs/physical-modelvis/milestones?state=open) · [#205](https://github.com/zhangjszs/physical-modelvis/issues/205) · [#103](https://github.com/zhangjszs/physical-modelvis/issues/103) · [.agent/DECISIONS.md L695](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/.agent/DECISIONS.md#L695) · [.agent/DECISIONS.md L1334](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/.agent/DECISIONS.md#L1334) · [AGENTS.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/AGENTS.md)。

### 现有架构与责任

```mermaid
flowchart TD
    A["工作台场景与参数"] --> B["buildProblem / runSceneSimulation"]
    B --> C["physics-core / solveProblem"]
    C --> D["SimulationResult / simulationStore"]
    D --> E["SimulationCanvas / CanvasRenderer"]
    D --> F["EquipmentStage / SceneRig"]
    D --> G["GraphPanel / 教学读数"]
    E -->|"2D 播放推进"| D
    F -->|"3D 播放推进"| D
    H["组合实验台 / compositionStore"] --> I["simulateComposition / Boris"]
    I --> J["CompositionSimResult / CompositionStage"]
    H --> K["场源 / traceFieldLine"]
    K --> J
```

工作台按模式挂载 2D 或 3D；图中回边表示每条显示路径均有写时间的权力，不能据此声称当前默认界面同时运行两个时钟。组合台已有另一条真正不同的数据路径；但它和固定实验都来自 physics-core，尚不足以证明能接入外部数据。[visualization/src/components/workbench/SceneStage.tsx](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/workbench/SceneStage.tsx) · [visualization/src/adapters/physicsCoreAdapter.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/adapters/physicsCoreAdapter.ts) · [physics-core/src/physics/composition.ts L182](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/physics/composition.ts#L182)。

| 调用点与证据 | 当前职责与可复用资产 | 迁移时的约束 |
|---|---|---|
| [physics-core/src/types/result.ts L78](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/types/result.ts#L78)；[physics-core/src/types/chart-registry.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/types/chart-registry.ts)；[visualization/src/rendering/engineExtraAccess.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/rendering/engineExtraAccess.ts) | 轨迹、关键帧、图表、诊断与解释；模型登记图表键，额外电磁数据有运行时类型守卫 | 领域真源保留原型；在适配边界读取、记录单位与来源。readonly 成员和可变数组并存，不能假设深不可变 |
| [visualization/src/scenes/scenes/mechanics/simple-pendulum.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/scenes/scenes/mechanics/simple-pendulum.ts)；[visualization/src/components/workbench/useSceneSimulation.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/workbench/useSceneSimulation.ts)；[visualization/src/store/simulationStore.ts L141](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/store/simulationStore.ts#L141) | 场景配置生成问题；hook 读取最新参数，处理异步到货的场景目录；store 管理暂停、播放、步进、比较和游标 | 固定实验目前同步整段求解；sceneLoadVersion 与最新参数读取解决特定旧状态问题，不能替代未来异步结果的代数检查 |
| [visualization/src/components/simulation/SimulationCanvas.tsx L1457](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation/SimulationCanvas.tsx#L1457)；[visualization/src/rendering/CanvasRenderer.ts L993](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/rendering/CanvasRenderer.ts#L993)；[visualization/src/rendering/renderingUtils.ts L448](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/rendering/renderingUtils.ts#L448) | Canvas、分场景板书、矢量、静态层及交互；已有可复用绘制和按时间取帧入口 | 改采样和时钟写入点即可做第一条纵切；保留注册与路由契约，无须搬迁整批 draw 函数 |
| [visualization/src/components/simulation3d/StageRenderer.tsx](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/StageRenderer.tsx)；[visualization/src/components/simulation3d/EquipmentStage.tsx L36](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/EquipmentStage.tsx#L36)；[visualization/src/components/workbench/useSceneRig.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/workbench/useSceneRig.ts) | renderer 宿主管上下文；Stage 管相机、控制器、画面更新；Rig 提供构建、位置映射、可选 framing/onAnimate 等；hook 取消过时加载、LRU 上限 8 | 缓存 Rig 定义与持有活动 GPU 实例是两件事。保留已有生命周期；Stage 直接读 store/result 是解耦接缝 |
| [visualization/src/components/charts/GraphPanel.tsx L54](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/charts/GraphPanel.tsx#L54)；[visualization/src/adapters/simulationResultAdapter.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/adapters/simulationResultAdapter.ts)；[visualization/src/components/controls/PlaybackControls.tsx](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/controls/PlaybackControls.tsx) | Recharts、单曲线/参数比较、时间参考线、现有播放控件；时间序列以外还有力–角等图 | 同步游标已有一半；当前图表无通用反向 seek。图表对比中 t 保留 4 位小数可能合并短时间尺度的点 |
| [visualization/src/store/compositionStore.ts L138](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/store/compositionStore.ts#L138)；[visualization/src/components/composition/stageTrajectory.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/composition/stageTrajectory.ts)；[visualization/src/components/composition/picking.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/composition/picking.ts) | 校验、移动与提交分工；Boris 整段预计算；结果转 Float32 顶点、独立播放状态；点击候选栈与循环选择 | 场线增量依据 fieldLineRevision，拖动/悬停与重算有既有契约。stageTrajectory 把 GPU 重建与 UI 游标归零绑在一起，适合局部拆职责 |
| [visualization/src/rendering/CoordinateTransformer.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/rendering/CoordinateTransformer.ts)；[visualization/src/utils/compositionCoords.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/compositionCoords.ts)；[physics-core/src/units/quantity.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/units/quantity.ts) | 2D 物理↔屏幕、px/m、autoFit；组合台物理 Z-up 到世界 Y-up；量值与有限单位换算 | 两种变换各自有效；单摆还使用局部 y 向下。接到一个明确的 frame 声明，禁止假设所有引擎 y 同向 |
| [visualization/src/utils/timeSeries.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/timeSeries.ts)；[visualization/src/utils/frameUtils.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/frameUtils.ts) | makeTimeSeries 构造 duration/dt/sampleCount；frameUtils 查帧、插值、推导时长 | 前者不执行播放；后者默认首轨决定时长，近零时长回退 6 秒演示轴。实测短脉冲与装饰扫描需要不同标签 |
| [visualization/src/components/composition/fieldLines.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/composition/fieldLines.ts)；[visualization/src/components/composition/fieldLineSeeds.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/composition/fieldLineSeeds.ts)；[physics-core/src/physics/fieldlines.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/physics/fieldlines.ts) | 种子按器材分布、防奇点、密度控制、双向追踪、箭头与近闭合拼接已存在；内核为弧长中点法 RK2 | 重用已验证路径。几何闭合仅是视觉启发，不能回写成拓扑判定；允许按 Provider 提供的采样器计算 |

README 的规模口径为 176 个教材实验、123 个场景、113 个模型。渲染源审计和核心 24 节表分别回答“从哪读数”和“哪些画面检查过”；《3D 标准化总结》记录历史工作，不能消除 M12 的现实反例。#197 报告错绑 Rig，#200 报告电容面积单位失配，#193 涉及模型与 2D/3D 重复公式。优先用这些真实缺陷检验绑定、单位和数据所有权。[README.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/README.md) · [docs/plan.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/plan.md) · [docs/rendering-physics-audit.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/rendering-physics-audit.md) · [docs/scene-physics-audit.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/scene-physics-audit.md) · [docs/3D_CORE_STANDARDIZATION_SUMMARY.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/3D_CORE_STANDARDIZATION_SUMMARY.md) · [docs/core-24-scene-audit.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/core-24-scene-audit.md) · [#197](https://github.com/zhangjszs/physical-modelvis/issues/197) · [#200](https://github.com/zhangjszs/physical-modelvis/issues/200)。

### 三个影响设计的可复核发现

1. **连续量采样错区间，且末段提前到终点。** `findFrameIndex` 返回第一个时间 ≥ t 的点；`getFrame` 随后拿该点和下一点调用无夹取的 `interpolateFrame`。用 t=[0,1,2]、x=[0,1,4] 调用生产函数，t=0.5 返回 −0.5，t=1.5 返回 4；分段线性期望分别为 0.5、2.5。等速轨迹可能掩盖错误。3D Stage 还把首轨 idx 套给其他轨迹；对独立采样率构成风险。应新增“包围 t 的左右邻点”查询，保留旧索引函数供步进定位。[visualization/src/utils/frameUtils.ts L4](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/frameUtils.ts#L4) · [visualization/src/rendering/renderingUtils.ts L448](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/rendering/renderingUtils.ts#L448) · [visualization/src/components/simulation3d/EquipmentStage.tsx L533](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/EquipmentStage.tsx#L533)。
2. **图表适配器存在单位语义错误。** 在 2 kg 的真实单摆结果上直接调用 `extractGraphSeries(result,'p_t')`，索引 19 输出 0.454808，按该帧速度求得的动量模为 0.909616 kg·m/s。该分支写死质量 1；`F_t` 缺少引擎力曲线时则把加速度模标成 N。GraphPanel 常规按钮列表没有 p_t，此处证据是可调用适配器；不能宣称当前学生必然看到这条动量曲线。缺测、真零、推导量三者需明确区分；力只在可靠的模型质量、受力对象和定义齐备时才允许推导。[visualization/src/adapters/simulationResultAdapter.ts L88](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/adapters/simulationResultAdapter.ts#L88) · [visualization/src/components/charts/GraphPanel.tsx L23](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/charts/GraphPanel.tsx#L23)。
3. **单摆总加速度通道缺径向项。** `SimplePendulumModel` 按角形式 Velocity Verlet 子步积分，轨迹记录的加速度仅含角加速度的切向贡献。取 L=1 m、初角 45°、其余默认，t=5.74 s 附近，输出 a_y≈+0.000000418 m/s²，同轨邻点速度中心差分得到 −5.7360 m/s²（该模型 y 向下）。在最低点附近这个负号对应指向悬点的向心加速度。建议在模型端按位置二阶导数修复，并守卫最低点径向分量、切向投影及两者之和；图层不得自行填补。[physics-core/src/models/simple-pendulum.ts L127](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/src/models/simple-pendulum.ts#L127) · [physics-core/tests/unit/simple-pendulum.test.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/physics-core/tests/unit/simple-pendulum.test.ts)。

复验入口为根目录装锁定依赖、build:core 后，以 `node --import tsx --input-type=module` 导入上表函数。单摆用 `runSceneSimulation(simple_pendulumScene,{mass:2})` 或 `{angle:45,length:1}`；三点反例只替换结果的第一条轨迹，速度设 (2t,0)。这三项是本轮函数/模型实测，其对所有既有场景的影响尚未穷举。

### 验证边界

| 实际运行条件 | 观察到的结果 | 证据边界 |
|---|---|---|
| 干净 clone，Node 24.22.3、npm 11.19.1，与远端 mise 的 Node 24 大版本一致；按 lockfile 安装忽略生命周期脚本，显式运行 CI=1 npm run precheck | 退出 0；core 1236/1236、visualization 2039/2039；11 层物理自检全过；lint 有 19 条 warning，Rig 测试输出过 BufferGeometry 容量告警。构建、计数、懒块、pack dry-run 门禁通过 | 只证明该 SHA 在此环境的已覆盖行为。入口 HTML+静态 JS/CSS 11.8 kB gzip / 70 kB 预算；浏览器挂载前必要资源 71.2 kB 是另一口径。二者不能互换 |
| Node 直接调用真实 scene.buildProblem/solver/生产采样、图表适配函数 | 默认单摆返回 1001 点、10 s、theta_t/omega_t/ke_t/pe_t/energy_t 五条图线；上列三个反例可复现 | 每个数值异常均有输入和预期；未观察到的 UI 路径不据此宣称有用户可见故障 |
| 本地生产构建、根路径预览、1440×900、headless Chromium 158 / SwiftShader、仓库 Playwright 1.63；浏览器来自隔离诊断工具，官方配套 Chromium 下载失败 | 单摆截图脚本实际取得 3D 初始/中段/改参、2D 两张，共五张；摆长 1→1.64 m，无页面错误横幅，3D 像素直接读回不可用；人工看图能辨认支架、摆球及板书。仓库四个标准浏览器探针首次均非零，记录 ERR_EMPTY_RESPONSE；独立网络日志定位到 Google Fonts 的 Inter CSS | 截图的档位名不能证明控件已写入精确时刻或各面板同步。未对硬件 GPU、手机真机、线上生产环境做本轮交互验收 |
| 在隔离构建副本仅将同一 Inter 样式表和字体文件改为本地提供，保留应用 JS/CSS 与探针；重跑同四项 | 首帧、抽屉遮挡、Portal token、导学四项均退出 0；首帧探针三次 531/240/233 ms，平均 335 ms | 这是排除外部字体网络故障的受控对照；不能写成原始构建四项全绿，也不能当成部署或新架构验收 |
| 同 SHA 的 GitHub Actions 元数据 | 可见夜间 QA run 46203784134 与 Deploy run 45207375633 为 success | 这是远端记录；本轮没有触发工作流、发布或部署。[scripts/check-bundle-size.mjs](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/scripts/check-bundle-size.mjs) · [QA run](https://github.com/zhangjszs/physical-modelvis/actions/runs/46203784134) · [Deploy run](https://github.com/zhangjszs/physical-modelvis/actions/runs/45207375633) |

已有证据链包括单源、extra 守卫、路由、Rig、主题、组合坐标与场线的测试，以及截图脚本与四个阻断部署的浏览器探针。历史截图显示单摆 2D 板书能容纳量角、轨迹与能量提示，3D 上方的两行参数随器材一起缩放；让解释性读数固定字号比重做整个支架更有产品收益。尚待验证的能力包括物理事件处多视图一致、外部数据独立装载、暂停后跨场景失效、有界长时内存、移动真机遮挡、用户理解度与真正实时步进。[.github/workflows/ci.yml L98](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/.github/workflows/ci.yml#L98) · [scripts/capture-core-scenes.mjs](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/scripts/capture-core-scenes.mjs) · [scripts/verify-composition-interaction.mjs](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/scripts/verify-composition-interaction.mjs) · [docs/screenshots/core-audit/simple-pendulum-3d-t0-after.png](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/screenshots/core-audit/simple-pendulum-3d-t0-after.png)。

## 二、对设计的批判性评审

### 七项主张

| 主张 | 结论、冲突与替代 | 拖延或过早实现的代价 |
|---|---|---|
| 统一时间轴与快照 | 赞同“一次选时、所有消费者读一次发布”。逻辑拆成 Provider（生产）、Timeline（控制）、SampleStore（保存窗口），部署为同一进程内模块。预计算结果可直接借用；无需为每个 rAF 深复制。单摆首版先接 presentation，求解与展示动画时钟可注入 | 没有边界会重现错帧；现在实现分布式同步、全量事件溯源、可持久任意历史会消耗首月 |
| 场线/轨迹独立 | 赞同。世界线 x(t) 随时间追加；冻结 t₀ 后的流线按空间位置采样。场值、单位、有效域由 Provider 给出；积分属于科学数据处理，绘制属于图形。已有 RK2 可留原处供适配器调用。第二种场源确需复用时再抽纯 `sampleField(position,time)` 算法 | 用户拖游标不应重算静态场；移动场源需让依赖它的场线失效。开放线误闭合、奇点附近穿越、错误地把流线当粒子路径是重点负例 |
| Overlay | 赞同混合模式。Three 投影/视锥复用，跨 Canvas 与 Three 共用 CSS 像素锚点、优先级和 HTML/SVG 容器。首版只做最高优先的少数标签，普通说明退到侧栏 | 全帧全标签 raycast、全局最优避让、每帧 React setState 会伤害移动端；高密点迹可转 Canvas，需替代文字 |
| Provider 可插拔 | 赞同按能力分接口。预计算、按时求值、步进、录制是不同特性；能 seek 缓存不能推出能恢复求解器。固定实验沿用 SimulationResult；组合台保留独立 3D 类型。第二源尽早采用外部独立生成/录得的数据 | 若两种 Provider 都包装同一个 solveProblem，只验证了包装。若把 keyframes、diagnostics、charts、真机元数据全塞进公共帧，会复制今天的领域联合 |
| 声明式场景 | 部分采用。先做每个对象的 ID、parent、资产引用、通道绑定、坐标/单位、标签、版本；函数留在受控注册表。静态设备与逐帧状态分别存放。命令式 Rig 可以独占特定对象子树 | 全量 ECS、USD 式分层覆盖、任意表达式执行、通用可视编辑器都推迟。#171 已提出器材契约，需复用同一 ID/实例策略 |
| 坐标、单位与尺度 | 强烈赞同，但不要全仓替换 worldScale。每个场景声明模型 frame 与单一可视映射；向量不加平移，法线在非均匀缩放下单独处理。测量始终读原始物理量。标明示意比例与可测轴 | 单摆 y-down、组合台 z-up 已证明“统一世界轴”等于一次破坏性迁移；非等比示意直接在屏幕上测角会失真。精密天文浮点原点随动待数据需求 |
| 命令与事件 | 赞同小型分类命令。仿真输入改动、时间控制、场景文档编辑、视口状态，各有唯一写者。用 React 回调适配；相机/hover 本地处理。领域事件附物理时刻，UI 通知不进历史 | 全局事件总线会丢因果；记录每个 pointermove 会打爆撤销栈。承接 #191 已有 drag 事务与 50 步历史规格，避免再做另一套编辑器 |

### 十个图形模块

| 模块 | 当前做到哪里（指向实现） | 建议、验收与首要风险 |
|---|---|---|
| Materials | primitives 的 makeBox/Cylinder/Sphere 建材质；phototube 有 MeshPhysicalMaterial 玻壳；disposeObject 遍历释放材质与纹理 | 初期只共享玻璃/金属/橡胶/塑料**参数配方**；选择高亮用局部实例。待量到重复分配才共享 GPU 资源并引用计数；验证切场后另一实例仍正确。透明排序、双面穿透优先测 |
| Semantics | colorMap 有速度、加速度、力、能量色；themeTokens 与 CSS 有契约；CanvasRenderer 和图表适配器仍有局部色值 | 建量名→颜色/文字/线型/图例的小映射，器材底色独立。亮暗主题与灰阶图都应能区分速度实线、加速度虚线等。复用当前 token，不绑定 #189 的美术改版 |
| Camera | computeAutoFraming 只看主轨世界 x/y 幅度，z 目标固定 0；Rig 可自定 framing；已有轨道控制与教学视角 | 优先合并主体与轨迹的 3D bounds，8 角投影验证横竖屏、FOV、near/far；正交相机用可见宽高。忽略地板/标签，尊重用户手动视角。自动遮挡优化、连续追焦后置 |
| Vectors | Canvas drawVector、Three makeArrow 与各 Rig 已有箭头；不同场景自定比例 | 对象 ID、量、物理坐标、单位、参考值和映射定义共用，后端各画。长度截断/对数映射须有图例，读数仍是真值；零向量显示零，缺测留空。合成/分解仅作有参考系的数学变换 |
| Trajectories | makeTrajectoryLine/makeGhostBalls、多轨绘制；stageTrajectory 由结果重建 BufferGeometry | 明确 Trail 只到游标、Strobe 等时间距、Path 展示指定全段/预测；预测标虚线并带来源，回绕截断；每物体按自身时间索引，屏幕降采样保端点与事件 |
| Fields | fields3d 总 E/B，RK2、种子、密度及近闭合，2D 有 drawFieldLine/drawVectorField | 重用现有场线作第二个视觉用例。先静态矢量采样与单平面标量热图（有真实标量和单位才上），缓存键含场版本、时间切片、种子和精度；等值面、体渲染、动态局部重追踪推迟 |
| Sections | phototube 已有阴极板、阳极环、玻壳等 handles；有透明与分组。未找到跨器材剖切、填面、爆炸图标准契约 | 选光电管做结构讲解；先外壳淡出/移开、部件高亮、注释，并标注展示性位移。半空间裁剪可复用 Three；切口封面必须独立验收，预算不足就保留透明外壳 |
| Overlay | makeTextSprite/updateTextSprite、标牌、读数、HUD 已有；抽屉/Portal 探针针对 UI，不证明世界锚点避让 | 固定字号 HTML、SVG 引线、器材刻度保留世界空间；先一主两辅标签，实测 200% 页面缩放、摄像机后方、抽屉遮挡、触屏与键盘。被遮挡策略可隐藏/淡化/侧栏 |
| Charts | GraphPanel 有 ReferenceLine、参数对比、memo；适配器混有量纲/缺值问题 | 时间图双向 seek；非时间轴用独立选择。相空间点用样本 ID 关联物体；显示降采样可选极值桶，不改变测量原数据。事件和缺口断线，避免四位小数充当时间 ID |
| Interaction | composition picking 候选栈、循环选中、拖动、网格吸附、方向编辑；工作台独立 MeasurementToolbox | 用现有 picking + 指针捕获/键盘列表。区分视觉 gizmo、编辑约束与物理约束；撤销只记一次 commit，hover 不产生运行。新放置/撤销依 #191，平抛装配依 #171 |

图形实据：[visualization/src/components/simulation3d/primitives.ts L298](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/primitives.ts#L298) · [visualization/src/components/simulation3d/autoFraming.ts L22](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/autoFraming.ts#L22) · [visualization/src/components/simulation3d/equipment/phototube.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/components/simulation3d/equipment/phototube.ts) · [visualization/src/utils/themeTokens.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/themeTokens.ts) · [visualization/src/utils/colorMap.ts](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/visualization/src/utils/colorMap.ts) · [docs/ui-design-system.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/ui-design-system.md) · [docs/ui-visual-token-spec.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/ui-visual-token-spec.md) · [docs/composition-reuse-boundary.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/composition-reuse-boundary.md) · [docs/rendering-structure-survey.md](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/docs/rendering-structure-survey.md)。
## 三、推荐目标架构

把“提供事实”和“解释事实”落实为一条接口。工作台拥有实验配置，Provider 拥有其领域原始结果，Runtime 拥有会话版本与游标，图形后端拥有映射与绘制资源，图表/Overlay 拥有呈现。图形层能推导投影、几何、颜色和显示下采样；进入科学读数的派生量另行登记公式、输入通道和单位。一个场景可只有几何和讲解步骤；Discover 的结构分解无需伪造仿真。

### 系统与依赖

```mermaid
flowchart TD
    App["Discover / Explore / Create"] --> Shell["应用装配与命令路由"]
    Shell --> Session["会话 / Timeline"]
    Shell --> Views["视口与教学组件"]
    Src["现有 Core / 录制文件 / 将来的实时源"] --> Provider["Provider 适配器"]
    Provider --> Session
    Session --> Store["历史窗口与选时采样"]
    Store --> Frame["同一 FrameView"]
    Frame --> Views
    Provider --> Filter["按需科学数据处理"]
    Filter --> Views
    Spec["静态场景与 Rig 注册表"] --> Views
```

下图箭头为**源码 import 方向**，与上图的数据流方向不同。

```mermaid
flowchart TD
    A["React 应用装配"] --> B["Runtime"]
    A --> C["PhysicsCoreAdapter / RecordedAdapter"]
    A --> D["Three / Canvas / HTML-SVG / Charts"]
    C --> E["物理库或文件解码器"]
    C --> F["Contracts"]
    B --> F
    D --> G["坐标 / 样式 / 图形绑定"]
    G --> F
    H["纯数据处理"] --> F
    A --> H
```

按依赖区分核心与宿主。contracts 不依赖 React、Zustand、Three、Recharts 或 physics-core；runtime 亦不依赖 DOM 或具体 Provider，时钟与调度可注入；几何/科学处理可在 Node 执行；Three 后端可以直接使用 Three。React 图表和教学组件留在应用侧，Overlay 布局纯函数与 DOM 呈现分离。现有 Rig 由兼容宿主接入，允许它在迁移期继续读取原生 result。不要为这个出口给所有 Provider 添加 `nativeResult: any`；旧 Rig 只由已知的 physics-core 应用装配调用。

| 方案 | 首次产品价值 / 成本 | 判断 |
|---|---|---|
| A 在现有 visualization/src 内建立边界 | 一条单摆即可获得实证；易回退；需要靠依赖检查防反向 import | 立即采用为**设计路径**，代码实施依现有排期 |
| B 接口稳定后抽取 package | 能用独立 demo 的构建图证明可移植性；增加 exports、dist、类型和版本维护 | 半年优先目标是独立入口可用。两个独立来源、两个真实消费者、无反向 import 后再决定抽 contracts/runtime 或合并成一个包。无外部消费者就保留内部模块 |
| C 一次建齐多个 workspace | 边界看似整齐，需要同时迁 2D/3D/Rig、修 dist 与测试、维护空适配器；无法归因视觉改善 | 本阶段放弃。已有 workspace 与 D31 均使大搬迁的机会成本过高 |

首月允许出现的目录如下，每项随真实消费者建立。接口仅示意 TypeScript 类型。

```text
physics-core/src/                        现有模型、量值、场源、Boris
visualization/src/
  scientific/contracts/                 ids、通道、run、场景绑定
  scientific/runtime/                   session、bracket、timeline、window
  scientific/data/                      有第二用例才通用化的轨迹/场过滤器
  scientific/graphics/                  frame 映射、样式、锚点策略
  adapters/                             当下 Physics Core；以后 recorded
  components/simulation{,3d}/           现有 Canvas / Three 宿主及旧 Rig
  components/charts/                    Recharts view 与 seek 适配
  components/workbench/                 React 装配、单摆开关、导学与 Overlay
  components/composition/               既有沙盒、拖动/提交、场线和拾取
```

第二个入口可在独立测试页面或懒加载 Gallery 组装 RecordedAdapter，直接导入纯 TS 模块；检查该入口的构建可达模块不含 physics-core，也不通过工作台全局 store 偷读实验。先用后端特有的 `mount/update/dispose` 和纯数据绑定；未来出现真实 WebGPU 渲染器时，再从两个工作后端的交集提取资源接口。

### 公共接口草案 v0（非生产代码）

```ts
type Vec3 = readonly [number, number, number]
type ChannelId = string
type TimeWindow = readonly [number, number] // 相对 run 起点，秒
type Value = number | Vec3 | boolean
type RunKey = Readonly<{ sessionId: string; revision: number }>
interface Channel {
  id: ChannelId
  entity: string
  kind: 'scalar' | 'position' | 'vector' | 'flag'
  quantity: string
  unit: string
  frame?: string
  axis: 'time' | 'parameter'
  sampling: 'linear' | 'hold' | 'exact'
}
interface FrameView {
  run: RunKey
  seq: number
  t: number
  read(id: ChannelId): Value | undefined  // 本 tick 有效；缺测不补零
}
interface Run {
  key: RunKey
  channels: readonly Channel[]
  window(): TimeWindow | undefined
  dispose(): void
}
interface RandomAccess { sample(t: number): FrameView | undefined }
interface Steppable { advance(dt: number): Promise<number> } // 返回已提交的仿真时间
interface FieldSampler { field(id: ChannelId, p: Vec3, t: number): Vec3 | undefined }
interface Provider {
  open(input: unknown, key: RunKey, signal: AbortSignal): Promise<{
    run: Run
    access?: RandomAccess
    step?: Steppable
    field?: FieldSampler
  }>
}
```

这是最小协议形状。配置由 Provider 自己做 schema 校验；对强类型内建适配器可改为 `Provider<Input>`。通道清单在 open 时检查单位、shape 和唯一 ID；不要每帧验证对象树。步进成功须先把完整样本批次提交给该 run 的 sink，再返回水位；只提供 push 的源以 subscribe/unsubscribe 接同一个 sink。事件流、选区查询和 checkpoint/restore 各为可选扩展。能力以实际存在的操作与其窗口表示，UI 能力由 Runtime 推导，例如“可在保留区间回看”与“任意 seek 重演”显示不同操作。发布给各消费者的 seq 由 Runtime 统一赋值，随机读取和插值的结果只作该发布的输入。

静态场景文件最小示例：

```json
{
  "version": 1,
  "id": "pendulum-explore",
  "frame": "pendulum-local-y-down",
  "entities": [
    {"id":"stand","asset":"apparatus.pendulum"},
    {"id":"bob","parent":"stand","positionChannel":"bob.position"}
  ],
  "annotations":[{"id":"speed","anchor":"bob","channel":"bob.speed"}],
  "camera":{"preset":"apparatus-front-oblique"}
}
```

这是目标绑定例，`bob.speed` 需由速度通道经登记的取模操作提供。加载先校验 schema 版本、父子无环、ID 存在、绑定 kind/unit 匹配；旧版本用显式迁移器生成内存描述，保存副本时才升级。缺可选通道隐藏标注并报告原因；缺主位置则拒绝进入可运行状态。扩展类名/asset key 只映射到随应用发布的注册函数；不同 Rig 标识可保留完全命令式的子树。实体层级只描述局部变换，物理接头/约束另用有类型关系。暂不做任意表达式语言、动态网络插件或全局 ECS 调度。

### 数据所有权与生命周期

| 环节 | 规则 | 可证伪的例子 |
|---|---|---|
| 创建/求解 | 读取场景与参数形成不可变运行配置；分配 sessionId 和 revision，先宣布 pending 再 open。解析任意求值或返回预计算数组都可；时间策略依据能力 | 同参数重开是不同会话；场景 buildProblem 使用 Date.now 生成的 id 不适合作缓存内容键 |
| 提交/失效 | 参数或物理拓扑改动新建 revision，取消旧任务；回来的每个批次都检查 runKey 和序号，完整提交后再切换。取消是优化，比较版本才保证正确 | A→B→A 时第一次 A 的慢结果仍要拒收；旧画面若保留须显示为上一轮、禁混入当前读数 |
| 推进/暂停 | simulation time 为已算到的时刻；presentation time 为可发布时刻；animation time 只处理镜头/分解。单个 scheduler 为每个会话推进游标，挂载两面板也只前进一步 | 暂停后旋转镜头和字幕可继续；位置、矢量、图表停在同一 t。后台恢复丢弃/限制墙钟积压；live 明确延迟与追赶上限 |
| 采样/事件 | 每个通道用自身时间戳求上下邻点；两端夹取需明示策略，空、域外、gap 有状态。连续标量线性，离散量保持或精确，角可解缠。碰撞用分段编号＋同刻前后侧，默认呈现事件后值 | 跳变时刻不用左右速度平均；多轨长度不同不会越界；非时间轴无法发出时间 seek |
| 存储/回看 | 静态 SimulationResult/文件源借只读列，不复制每帧；实时源以时间有序列块组成环形窗口，按字节和时间双限淘汰，最早/最晚可见。事件索引随对应块清理；明确被淘汰与未到达 | 可用初始试验预算如 16 MiB/30 s（任一先到），记录峰值/丢弃数后校准。历史窗口外显示不支持；按时求值源可重采，文件可重读 |
| 内存/异步 | 发布的 View 在当前 tick 只读；长期使用需 pin 有界块或显式复制；Worker Transfer 后发送方停止用 buffer，绘制用 Float32、时间及测量保留原精度 | TypedArray 的 readonly 类型不能防底层覆写，双缓冲须等读者释放；先在 main thread 验算，卡顿有证据再 Worker |
| 重置/分支 | 播放复位只移游标；实验 reset 恢复初始配置并生成新 run；在历史点编辑分支只在可恢复/可重演且输入完备的 Provider 开放 | 没有 checkpoint 的 live 仅允许回看或从初值开新运行，禁止把一帧位置当作完整求解器状态 |
| 场景/资源 | validate→异步装载 Rig→核对活动 run/scene→创建资源→订阅发布→解绑订阅、取消任务、释放该实例。StageRenderer 独占其共享 context 最终销毁权；共享资源租约最后一位释放 | A→B→A 的慢 Rig 不能挂到 B；重进 20 次比较 geometry/texture/DOM 数趋于平台。私有材质可遍历 dispose，共享材质禁止交给旧 disposeObject 双重释放 |

**交互命令流。** 滑块/拖拽 → 本地 preview → 一次提交给实验配置 owner → 求解/发布新 run；图上点击时间 → Timeline.seek → 同帧更新各视图；勾选图层/选中器材 → view state → 重绘；相机旋转 → 本视口矩阵 → Overlay 重投影。物理碰撞等领域事件由 Provider 产生，有 t、实体、类型、前后状态；“控件聚焦”“hover”留在 UI。编辑日志只存用户输入及必要初值、模型和单位版本、随机种子；回放非确定源须保存样本。运行日志与教学叙述各有命名，避免把动画事件当成物理事件。选择与 hover 可局部传递；多视图选择联动只共享 entityId。

### 三条运行链路

**① 解析式单摆，以及现有教材场景的接入方式。** 对无阻尼、小角、静止释放，鉴别用 Provider 可直接求 θ(t)=θ₀ cos(√(g/L)t)，声明角用 rad，周期对照 T=2π√(L/g)。约 5° 以内作明确近似演示，不能覆盖当前 80° 参数上限。任意 seek 由 Provider 求值，Runtime 发布 bob.position、velocity、θ；2D/3D 的显示轴分别转换，图表和读数使用同一 t。当前产品接入时用 `buildProblem → solveProblem → 已采样的 Verlet 结果 → PhysicsCoreAdapter`，角图来自 theta_t（°），保留大角度、阻尼和实测周期；小角解析式只是对照与能力验证，不进入 Rig。相同 inputs 下应在声明的小角容差内一致，不强求离散结果逐位相等。

**② 实时步进式自由实验。** 用户选场源并拖动 → 本地预览、选择处理 → 松手一次提交 → 生成新 run → 固定物理步长分批 advance → 只追加完整 batch → Timeline 在已提交窗口内采样 → 轨迹、矢量、图表同帧。字段值由场源 evaluator 提供；场线依场版本计算，选中器材不触发重算。掉帧时限每轮补步数，真实物理时间只加已完成步，卡住显示落后量；“暂停观察”和“停止采集/步进”行为分标。现有 `simulateComposition→borisTrajectory3D` 一次产生整段，只能先接成批量回放；真的步进需暴露保留积分内部状态的 stepper（含交错速度等所需状态，按实际积分器验证），用分批与整段的轨迹/守恒误差对照。第一阶段可以只用独立的固定步长夹具验证调度；若未实现真实 stepper，交付清单写“批量沙盒＋调度夹具”。

**③ 外部离线数据。** 一份独立采集或独立生成、注明来源和再分发许可的 CSV，配 sidecar 指明列名、时间基准、单位、坐标轴、对象与缺值；独立入口不 import physics-core。解析一次建立时间索引，严格处理非有限值、重复/逆序时间及断档（拒绝或有记录地归并）；保留原时间，展示用相对秒。Timeline.seek 对非均匀采样逐通道选邻点，重用单摆同一轨迹、读数与图表组件。关闭文件释放数组和对象 URL。无单位或缺速度时标未知/缺测；不拿差分自动冒充传感器读数。不能把 Physics Core 导出的 CSV 当作唯一独立来源。未来接 ROS bag/MCAP 仅换 decoder、frame/时间元数据，不排入半年必做。
## 四、技术选型与参考项目

| 决策 | 复用 / 自建 / 引入 / 延迟 | 性能、许可、维护和退出条件 |
|---|---|---|
| 播放与数据 | 复用既有结果、类型化访问与控件；自建小型会话、包围采样、事件段和字节预算。首版无需全局状态框架迁移 | 逻辑可由假时钟驱动，复杂度与每帧订阅数可测。Zustand 5.0.15、React 18.3.1 均已锁定 MIT，避免把二者放进最小回放入口 |
| 图形与相机 | 复用已锁定 Three 0.185.1（MIT）、Canvas、OrbitControls、包围盒、矩阵投影和裁剪平面；自建主体选择与教学取景策略 | 共享 renderer、懒加载 Rig；透明裁剪填面、后处理描边分别计 draw calls。无证明实际受限的用例前，延迟 WebGPU、scene graph 重写与全屏后处理链 |
| HTML/SVG 标注 | CSS2DRenderer 是现成候选，适合少量跟随 Three 对象的标签，附带距离排序；官方限制 100% 浏览器/显示缩放。首选少量自定义锚点投影＋HTML/SVG，沿用浏览器字体、公式节点与 SVG 引线 | 两个后端共用布局；保留焦点、屏幕阅读顺序和选中态，容器默认透传指针。按重要度网格避让，前帧位置加滞回；先视锥/背后剔除，必要时只对重点锚点做粗遮挡。Canvas Overlay 适合密集刻度，文本选择/公式/无障碍需额外镜像。先同场景比较 5/25/100 标签的 CPU、布局和可读性，无需造通用排版器 |
| 图表 | 复用 Recharts 2.15.4（MIT）与现有面板；自建纯通道→series 映射和双向游标 | 现有依赖已提示 2.x 停止活跃支持；版本迁移单列。按样本数/像素宽做源数据与显示数据分离，验证保峰/断线后再考虑专用大数据图表库；独立 Gallery 无图表时不装载 |
| 科学过滤 | 默认复用现有 RK2、seeds、电磁场 evaluator 以及时间序列工具；少量有明确误差目标的适配和插值自建 | RK4 需用均匀场直线、绕导线圆、奇点与步长收敛证明收益。vtk.js（BSD-3-Clause）作为将来大网格切片/等值面的可选懒载后端；此轮无需加载两套渲染生态 |
| 刚体、电路、传感器 | 当前复用已有解析/数值模型。出现有验收场景的刚体接触/约束后买成熟能力，例如 Rapier（Apache-2.0），WASM 独立加载；电路网表等到真实拓扑需求再选求解器 | WASM 下载、初始化和序列化代价需在目标移动设备实测；对确定性、质量/惯量单位与 checkpoint 做适配测试。借用示意想法不等于获得资产或数据再分发权；第三方模型/字体/录制数据各记出处 |
| 文件与资源 | 一份格式受控的小 CSV 用窄解析/已有工具；完整 CSV 引号、流式海量文件、MCAP 实需出现时选成熟解码器。材质先复用参数；GPU 缓存要有引用归属 | 验收示例附列头、单位、时区或相对起点、帧约定、缺值/重复策略、许可。实测入口/懒块/峰值内存再决定加库；没有测量的候选不估一个“包大小”数字 |

锁定版本来自 [package-lock.json](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/package-lock.json)。当前入口预算依据 [scripts/check-bundle-size.mjs](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/scripts/check-bundle-size.mjs)，挂载前下载依据 [scripts/verify-first-frame-smoke.cjs](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/scripts/verify-first-frame-smoke.cjs)；两种口径应同时保留。参考：[Three CSS2DRenderer](https://threejs.org/docs/pages/CSS2DRenderer.html) · [Three Material](https://threejs.org/docs/pages/Material.html) · [vtk.js 许可](https://github.com/Kitware/vtk-js) · [Rapier 许可](https://github.com/dimforge/rapier)。

| 对照设计 | 从中采用的一项设计 | 本项目规模下舍弃的部分 |
|---|---|---|
| Ciechanowski | 单篇围绕一个“看不见的量”组织视角、滑块和科学插画；单摆从平衡点的速度/向心加速度切入 | 每节独立手刻着色器和交互资产，半年难以维护。[Bicycle](https://ciechanow.ski/bicycle/) |
| PhET | 预设、即时读数、一次改一个变量；让学生靠操作回答可检验的问题 | 不照搬其全部仿真、内容和课程体系。[研究与设计](https://phet.colorado.edu/en/research) |
| VTK / vtk.js | 分开 dataset、filter、显示映射，一个结果可有多种表征 | 不引入完整网格、体绘制运行时替代已有 Three 教学器材。[vtk.js](https://kitware.github.io/vtk-js/) |
| ParaView | 同一场可经过流线或切片得到不同数据产品，过滤参数纳入缓存键 | 不做任意节点管线编辑、客户端/服务端计算平台。[Filters](https://docs.paraview.org/en/latest/UsersGuide/filteringData.html) |
| Foxglove | 把数据时间、回放游标、多个面板和同步选择当同一交互 | 不做云存储、ROS 平台或通用多设备对时系统。[Playback](https://docs.foxglove.dev/docs/visualization/playback) |
| Manim | 科学图元与教学步骤编排独立，暂停物理仍能分解部件 | 不引入 Python 以及离线视频渲染流程。[Manim](https://docs.manim.community/en/stable/) |
| OpenUSD | 借层级、引用、稳定寻址与静态场景/动态绑定分工 | 只用便于检验的版本化 JSON 子集；不用 USD 格式、层叠解析或 Hydra。[USD 简介](https://openusd.org/release/intro.html) |
| Algodoo | 器材能直接拿、放、调；放开指针才形成一次可撤销编辑 | 不以任意用户几何和全部物理效果为 Create 第一版。[项目定位](https://www.algodoo.com/what-is-it/) |
| Rapier | 尊重 solver 的世界、步进和句柄生命周期，把可视对象映射到稳定实体 | 不用刚体引擎替换高精度解析平抛或电磁 Boris；第二源选录制数据成本更低。[Rapier](https://rapier.rs/docs/) |

## 五、26 周迁移与产品交付

以下是单开发者的**工作周预算**，W1 从 Owner 确认可占用项目容量起算，不是给现有队列设第二个开始日期。建议每阶段仅维持一个可演示主场景。若必须在同一自然半年内处理 M11/M12 等既定工作，优先削减增强项；W4 仍未获实施窗口，就交证据包并重排余下工作量，不能默认为批准插队。

| 周次、交付与最小范围 | 前置与产品收益 | 验收（建议的新阈值需 W1 基线校准） | 技术风险、可延及回滚 |
|---|---|---|---|
| W1–3 基线与正确性。W1 固定 SHA/截图/性能条件；W2 采样和单摆径向回归；W3 图表单位与旧调用者审查 | 等 #205/队列允许；把三个数值反例变成可回归工件。最小为生产调用点的数字修正与测试 | 非均匀、多轨、终点前、事件两侧有独立预期；单摆过底径向量级 v²/L；2 kg 动量与缺 F 分支正确；所有既有门禁保持 | 差异可能暴露旧画面长期依赖错值。按缺陷独立提交与回退；延后颜色/文件搬迁 |
| W4–7 单摆纵切。W4 数据绑定/坐标；W5 session/选时；W6 接 2D/3D/图表；W7 浏览器、快速切场、旧路径对照 | 依 W1–3，先通一节 Explore。一个 PhysicsCoreAdapter、一个运行选项、一个播放写者；先 x(t) 再加 θ(t) 与读数 | 0、非采样点、末段、终点和调参后多视图读同一 run/seq/t；seek/暂停/单步不求解；旧异步结果丢弃，2D/3D 切换不重置游标；单摆实测周期仍可见 | 如果多视口同时挂载风险高，先分别挂载但记录同一帧证据，再加双消费者测试。场景开关一次退回完整旧链路，勿留两个时钟 |
| W8–10 提前接第二源。W8 CSV+元数据与独立入口；W9 非均匀/断档/单位；W10 同一套面板和导入错误反馈 | 依 W4–7；用户可观察外部记录，立即检验 solver-agnostic。小样本列式输入足够 | 独立输入有来源/许可；录制源构建图无 physics-core；同样的轨迹、帧游标、单位与缺测测试重跑，退出释放数据 | 第二入口若需一堆项目特判，冻结扩 API 回到适配层修。延后 MCAP、实时网络；可撤下 Gallery 入口而保留单摆 |
| W11–15 科学视觉语言。W11 样式与量纲、W12 相机、W13 Overlay、W14 矢量/轨迹、W15 对照验收 | 双源/同帧可用；单摆摆球、支点和动态读数清楚，平抛验证第二对象/尺度。最小为一支带单位矢量、一条轨迹、一主标签 | 建议桌面 1440×900、移动 390×844，加 200% 缩放：主体全程在安全区，主标签不撞 HUD、灰阶可区分，时间图反向 seek 一次；参数极值、暗亮、暂停旋转截图与数值日志成对 | 共享材质处置、标签抖动和自动镜头抢控制。每个新层按场景开关；可延平滑镜头、光照预设、Canvas 密集标注 |
| W16–19 Create 与 Fields。W16 对接已准入 #191/#171 的接口；W17 旧 Boris 批量回放与 fieldRevision；W18 单位/连续性验证；W19 固定步进夹具或实 solver 小切片 | 依 D75 与产品工单实际顺位；先只读消费组合轨迹/场线，随后按许可新增交互。最小为保住拖动/松手语义与同步观察 | 悬停与相机操作 0 次 solve，拖放一次 commit；静态场 seek 0 次追线；均匀场轨迹与场线概念可区分；宣称实时必须证明 pause/恢复、固定步长及渲染 FPS 改变后同一物理时刻一致 | #191/#171 未解锁时仅做独立样例，不占沙盒代码。退回旧 CompositionStage；延迟刚体、实时传感器与动态场重算 |
| W20–22 Discover 小专题。优先一节“光电管为什么有截止现象”，用现有阴极/阳极结构、图线及读数；只需一个结构展示动作 | 依 W11–15；透明外壳、结构高亮与阈值解释形成教学故事，也检验 Animation Clock | 分解前后物理数据相同，标明示意位移；讲解步骤能指向真实部件/引擎量，可键盘操作。若器材数据不支持，改讲“阴极/阳极位置与读数来源” | 玻璃深度排序、画面掩盖科学信息。开关退回原 Rig；切口封面、CAD 级剖视、复杂美术后置 |
| W23–26 验收与缓冲。W23 独立 Gallery 示例、W24 作者 API 与迁移例、W25 数值/性能/视觉回归、W26 Owner 现场复演与修正 | 依前序可用产物；交付可再次组装的参考应用和受限通道规范。最小 Gallery 两个数据源与一页作者教程 | 锁 SHA/设备/浏览器/视口/样本；重跑 precheck、4 探针及场景证据。对比入口、挂载前 gzip、懒块、帧时 p50/p95、峰值缓存、资源计数；明确实测/未测/已知缺陷。测量失败不宣布全绿 | 回退某个场景绑定、发布原参考应用行为；保留兼容源，删减新增 Demo 数量。独立 npm 包、公开部署另决策 |

**底线**是一个可信的单摆 Explore、一个不链接 physics-core 的独立数据回放、一个可重复的多视图同步/物理验收套件，以及可讲清楚的新场景接入文档。目标产品另含一个轻量 Discover 专题、一个在既有队列许可内的 Create 示例；若风险失控，缩小美术与迁移数量，披露 Create 已做到批量或步进的哪一级。**增强项**为平抛第二旗舰、真实步进、额外场切片、25 标签避让、剖切填面、独立抽包。**半年外**包括通用刚体/流体/电路全套、无限时序缓存、WebGPU 双后端、可视化编辑器、USD/ROS/云平台与全场景迁移。

**建议验收记录。** 数值一致性按 run/seq/通道和分段线性期望比对，屏幕像素以投影容差另验；截图相似不能替代数值。基础资源目标沿用入口 ≤70 kB gzip 与既有懒块预算；新增“挂载前下载”对比基线，禁止重定义口径。对指定桌面/移动设备各做同场 10 s 播放和 20 次切换，记录 p95 帧时与静止 draw 次数，初步以相对基准退化 ≤10% 为告警，排除暖机、锁定 DPR/阴影与浏览器；无真机时记录待测，不宣称移动达标。视觉差异保留字体、种子、时间和相机，叠加语义断言（主物体在框内、有单位、不会显示 NaN）。人工任务让使用者改变摆长并预测周期，再用图/读数验证，记录操作路径与误读。
## 六、首批 Issue 草案

以下 ID 仅用于本报告交叉引用。P1/P2 是**建议分拣级别**，未占用 GitHub 的 P1 配额。前三项可分别作为独立正确性工单评审；其余作为 SG 候选，不挂 ready。它们不取代 #205 或 M11/M12。若与已知缺陷触及相同函数，优先把相应测试建议提供给已有工单；一个工单只验收一种成果。所有代码单都须保持根 AGENTS.md 的质量、计数、构建和审查约定。

### I-01｜修正按展示时刻选取插值邻点

- **背景与问题**　2D getFrame 与 3D 默认球更新均存在“右侧插入点再加一”的组合；非线性三点样本已复现区间外推。
- **目标与非目标**　让每条连续轨迹使用自己的包围样本，稳妥处理边界；范围到共享采样及其直接调用点为止，保留 stepForward 等索引语义。
- **涉及模块与依赖**　frameUtils、renderingUtils、EquipmentStage、相关 2D 调用者；独立于新 Timeline。入场先检索 findFrameIndex / interpolateFrame 所有调用点、对应测试及历史步进约定。
- **方案**　新建纯函数返回 left/right/alpha；首末与精确命中不外推，单点、同刻、无效时间采用显式策略。碰撞尚无事件元数据的旧路径维持记录的离散约定，不作跨跳变承诺。
- **测试与验收**　[0,1,4] fixture 在 0.5、1.5 s 分别为 0.5、2.5；覆盖单点、空、非均匀、轨长和采样率不同、重复时刻，以及原手动步进不跳错。生产 2D 与 3D 消费函数均须验到。
- **风险与优先级**　改变瞬时画面但物理样本不变；不允许为保持快照绿而重录所有图。建议 P1。

### I-02｜修复单摆二维总加速度并验证物理坐标约定

- **背景与问题**　位置和速度采用 y 向下；当前输出仅有切向项，后续统一箭头会放大该错误。
- **目标与非目标**　给 acceleration 输出正确的物理向量；保留现有 Verlet、初始参数、周期测量及 UI。单摆命名/教材措辞另议。
- **涉及模块与依赖**　physics-core SimplePendulumModel、其 unit/accuracy 测试；可先于 I-01 独立验收。
- **方案**　对 x=L sinθ、y=L cosθ 求二阶导数。ax=L(α cosθ−ω² sinθ)，ay=−L(α sinθ+ω² cosθ)。固定悬点的平移不改变加速度。
- **测试与验收**　45° 过底时径向投影指向悬点、大小 v²/L，摆端 ω=0 时径向为零；阻尼时检验切向与径向两投影；用收敛的速度中心差分比对，明确步长与容差。位置、周期与能量既有测试继续通过；前端重建 dist 后再看 a(t)。
- **风险与优先级**　其他消费者可能依赖旧标量意义，要查 acceleration 的指标标签。建议 P1。

### I-03｜消除图表中的默认质量和错误单位回退

- **背景与问题**　p_t 默认 m=1；F_t 缺失时给加速度模标 N；若干缺测量被归零。
- **目标与非目标**　为受影响的动量、力与缺测读数建立可解释来源；保留既有模型力曲线、图表按需懒载与正常零值。无需换图表库。
- **涉及模块与依赖**　simulationResultAdapter、GraphPanel、模型图表登记与对应测试；先核定物体 ID、质量源、矢量或模的展示语义。可独立于 I-01/02。
- **方案**　优先读登记的权威曲线。仅当输入和对象明确时允许有名派生；否则禁用该曲线并展示缺测/原因。按量纲分别处理时间、力–角、摩擦力–载荷等 x 轴，避免复用时间单位。
- **测试与验收**　2 kg 样本动量与 m|v| 相符或明确不可用；无力数据不能显示 |a| N；真零与 null 分开；现有 F_t 模型保持单位；缺轨迹但有有效曲线时按声明处理。
- **风险与优先级**　缺数据的详情从有曲线变为空，需给教学解释；适配器可达性与常规按钮分别核验。建议 P1。

### I-04｜为单摆建立有版本的只读 Provider 与帧契约

- **背景与问题**　两个来源的 result 类型已有分歧；目前工作台直接依赖 physics-core 的完整输出。
- **目标与非目标**　一个内部 TS 模块暴露摆球位置、速度、角度与单位/坐标，不构建 workspace，不替换 SimulationResult。
- **涉及模块与依赖**　现有 physicsCoreAdapter、scene.buildProblem、chart-registry、局部 scientific/contracts；依前述通道语义已核准。I-02 未合入时先隐藏总加速度通道。
- **方案**　返回可读取窗口、稳定实体 ID、通道目录、帧与 runKey，只借用旧结果；源缺失/不支持与物理零分离。对照 rig 本地 y-down、theta_t 的度数。
- **测试与验收**　导入 contracts 无 UI/Three/core 运行时依赖；实跑单摆 0、中间、终点，与原生结果按指定容差相等；切另一来源无需扩充领域字段。反例为缺失角通道、未知单位、过期 run。
- **风险与优先级**　为单摆过拟合；公开 API 保持 internal 到 I-06 结束。建议 P2。

### I-05｜仅给单摆接入单写者时间轴和双向图表游标

- **背景与问题**　不同显示模式各推进时间，GraphPanel 主要单向消费；切视口与慢任务缺少统一帧验收。
- **目标与非目标**　单摆在一次 seek 后显示同一 run/seq/t 的摆球、矢量/读数与图表；旧场景继续走原路径。不涉及全局 store 拆除或 UI 改版。
- **涉及模块与依赖**　Session/Timeline、simulationStore 兼容桥、SceneStage、EquipmentStage、Canvas、GraphPanel；依 I-01、I-04，展示加速度还依 I-02。
- **方案**　用注入时钟调度；选中的实现只有一个推进者。按显示时刻投影到两个后端；鼠标/键盘 seek 输入只写 runtime。UI 低频刷新文字，高频游标/绘制用轻量订阅。
- **测试与验收**　假时钟同时挂两个消费者，1 s 只推进 1 s；暂停、变速、单步、拖游标、快速 A→B→A 均有断言；浏览器 2D→3D→2D 保游标；记录两个后端的世界位置/投影与图表读数。控件连点时旧结果不覆盖新一轮。
- **风险与优先级**　双时钟、监听器泄漏或 UI 反馈循环。按单摆开关整体回退；建议 P2。

### I-06｜用独立录制数据复用同一轨迹、Overlay 和图表

- **背景与问题**　现有组合实验台仍来自同一物理库，无法验证真正 solver-agnostic。
- **目标与非目标**　一份可合法随仓分发的独立 CSV+元数据，独立 demo 复用同样的呈现；暂不做上传平台、实时消息总线或 ROS bag。
- **涉及模块与依赖**　recorded adapter、入参验证、Gallery、通道绑定；依 I-04，交互验收依 I-05。
- **方案**　独立生成/录制来历可追溯的摆锤或小车数据；明确采样时刻、单位、坐标和缺口阈值。解析为时间索引，保留 metadata/source；缺非必要通道时局部降级。
- **测试与验收**　目录无 physics-core import 并检查 bundler 可达模块；采样一条非均匀轨道、一个空段、一个错单位、一个未知列；运行时能前后 scrub、读值与源文件一致、退出释放。设计 review 要记录接第二源时契约改了哪些字段及原因。
- **风险与优先级**　拿第一源导出自证或由上层间接 import core。遇到反向依赖先拆装配入口。建议 P2。

### I-07｜单摆可读性切片：坐标锚点、构图和一组语义矢量

- **背景与问题**　摆球、力学读数、固定在世界空间的文本在不同视口中争夺空间；相机默认算法仅用 x/y 主轨跨度。
- **目标与非目标**　把摆长/周期/速度中最重要的读数固定字号，将矢量大小和图例说清楚；保留真实量角盘、支架和有效的 Rig framing。排除全场景换肤与通用最优避障。
- **涉及模块与依赖**　pendulumRig、primitives、autoFraming、token、Overlay，依 I-04/05；触及 #189 美术范围时沿用现行主题。
- **方案**　作者标主体 bounds/锚点；DOM 叠层只渲染可见标签、SVG 连线；角度和速度用文字、线型辅助颜色；同量统一来源。
- **测试与验收**　极短/极长摆、最大角、200% 缩放、抽屉开闭、相机旋转和按键操作下，主读数有单位且可见；两视口前后截图加锚点像素断言；20 次切场资源稳定，暂停旋转不触发 solve。
- **风险与优先级**　像素正确但物理空间错，需与 I-05 帧日志配对。建议 P2。

**与已排产品单的衔接。** #191 已定义 ghost/吸附/候选、50 步撤销及拖动一次提交，不另建“通用编辑器”；#171 已定义平抛预设装配、器材 ID 与物理/显示分界，可在其正式排期下用本报告通道方案对接。保留该单已有独立数值判据：h=5 m、g=10 m/s²、水平初速 10 m/s 时，落地 1 s、射程 10 m。#189 负责应用外观；引擎语义色和教学强调可在现有主题上先验证。[.agent/DECISIONS.md L1334](https://github.com/zhangjszs/physical-modelvis/blob/2eda0545f95fafde977b40b0cda1396eca4f7f98/.agent/DECISIONS.md#L1334) · [#191](https://github.com/zhangjszs/physical-modelvis/issues/191) · [#171](https://github.com/zhangjszs/physical-modelvis/issues/171) · [#189](https://github.com/zhangjszs/physical-modelvis/issues/189)。

## 七、Owner 决策清单

| 需要决定的事 | 选项和代价 | 推荐与影响 |
|---|---|---|
| 半年成功标准 | A 两个来源共用一套可信视图，作品数量小；B 先迁大量教材场景，展示面广但耦合难被证伪；C 独立发包优先，版本/文档负担提前 | **A**，公开 demo 与现有平台各有用途。决定范围，阻塞新 SG 实施排期，不妨碍正确性分拣 |
| 新工作占用什么容量 | A 保留 D75，先安排缺陷，再给受限纵切一个明确窗口；B 改顺位，与既有 M11/M12/沙盒争用同一人；C 半年内仅做设计 | **A**。若确需 B，另立时间与授权决定；读取本报告不会修改任务队列或 D31 |
| 旗舰演示与第二源 | A 单摆 Explore＋独立轨迹文件；B 单摆＋第二刚体引擎；C 先做通用沙盒 | **A**，可在 W10 前验证最重要的耦合；B 有真实接触需求后再做。只需决定录制/可再分发合成数据何者适合公开展示 |
| Create 的对外承诺 | A 如实展示电磁批量回放、将实时步进作为附加验收；B 半年必须真实在线步进；C 暂不做任何 Create | **A**。如选 B，优先削减 W20–22 美术以支付步进状态、复现与基准成本；影响阶段范围，不影响 I-01–06 |
| 视觉方向 | A 图表/矢量/读数可读性优先，沿用项目主题，Discover 择一节精做；B 与 #189 一起全面换肤；C 先做复杂材质与剖切 | **A**。以“能否看清现象并解释改变了什么”验收，Owner 只需确认专题与风格，实施细节可由证据决策 |
| 抽包与发布 | A 达双源/双入口门槛后再决是否抽包；B 现在就 public package；C 长期内部维护 | **A**。内部目录可独立演化，B 需维护兼容性、发布和用户支持。对首季不阻塞，对外发布另获明确授权 |

无需 Owner 选择 RK2/RK4、CSS2D/DOM、具体缓存字节数或哪个函数错帧；这些问题分别由误差/性能对照、缩放探针、内存测量和生产调用测试解决。

## 八、最终结论

1. **关键差距**是数据语义与运行所有权。现有实现还会选错插值区间、有物理量误标、不同显示路径能写时间，独立数据源、资源所有权和多视图同步缺少统一验收。
2. **值得投入半年**。它有真实模型、真实用户界面、既有浏览器证据和第二条 3D 数据通道，足以让抽象接受反例；交付范围应以两个来源的运行闭环约束。
3. **保留**单一领域真源、三时钟语义、场线/轨迹区分、世界锚点投影、能力式 Provider、坐标单位显式与展示/物理编辑隔离。
4. **修改**快照为有界只读视图；静态场景只描述绑定；单摆写明 Verlet，组合台写明批量；把第二数据源提前。**删除本阶段任务**中的全量包拆分、通用 ECS/事件总线、全后端抽象、多求解器并举及全教材迁移。
5. **直接复用**模型、已校验的量值与场采样、类型化 extra/charts、种子策略和 RK2 场线内核、既有 Rig/器材、上下文宿主、坐标纯函数、拾取与门禁。图表适配、采样、舞台时间推进和资源共享需改造后接入。
6. **优先开发**三条数值回归 → 单摆源适配与映射 → 单写者 Timeline → 2D/3D/图表同帧 → 离线第二源 → 可读性与空间交互。每一步都能向学生展示可观察的收益。
7. **合理终点**是从零打开独立 Gallery，切换“真实模型／离线记录”，用同一时间游标观察同量的轨迹、图表、矢量与单位；回到教材站还能操作原实验。附一节教学专题、作者接入示例、性能/视觉/数值证据与已知限制。
8. **最小纵向验证**是取真实 1 m 单摆的起点、两点之间、末区间和调参后一刻，记录 run/seq、物理坐标和 θ。先以非线性夹具证实采样正确，再让一个游标同时驱动摆球与 x(t)/θ(t) 标记；切 2D/3D、暂停转相机，验证物理值保持和 solve 次数不变。下一位实现者可以据此立刻写独立验收用例，生产改动按现有治理排期。

本轮产物为只读审计和设计稿，所有数值探针都调用隔离副本；没有修改远端分支、Issue、PR、里程碑、生产依赖、CI、部署或发布状态。
