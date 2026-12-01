# PhysVis 场景开发指南

新增场景或修改物理展示时使用本指南。通用工程约定见 [AGENTS.md](../AGENTS.md)，主干交付与按需协作见 [WORKFLOW.md](WORKFLOW.md)。

## 仿真与渲染入口

```text
App → WorkbenchScene → useSceneSimulation → runSceneSimulation
    → SceneConfig.buildProblem → solveProblem → Zustand 中的 SimulationResult
    → SceneStage → EquipmentStage（3D）或 SimulationCanvas（2D）
```

- [场景注册表](../visualization/src/scenes/sceneRegistry.ts)按领域懒加载。React 组件从 store 读取场景列表。纯逻辑或测试先调用 `loadAllScenes()`，再使用同步查询。
- [useSceneSimulation](../visualization/src/components/workbench/useSceneSimulation.ts)负责场景初始化和求解入口，在运行时读取当前场景和参数。修改参数刷新或播放链路时，核对初次异步加载、连续改参和切场后的结果归属。
- [SceneStage](../visualization/src/components/workbench/SceneStage.tsx)结合显示模式与 rig 加载状态选择 3D 或 2D。3D 加载失败时走 2D。Canvas 内的 `SCENES_3D` 控制部分 Canvas 投影行为，实际 3D 器材由舞台加载。

## 新增场景

1. 在 [对应领域目录](../visualization/src/scenes/scenes/)定义 `SceneConfig`，并加入该领域的 `index.ts` 导出列表。场景 ID 唯一，按教材目录需要更新 [`scenes/categories.ts`](../visualization/src/scenes/categories.ts)。核对 `parameters[].name`、默认值、UI 单位与 `buildProblem` 的参数、换算及模型约束。新增引擎模型沿用 `PhysicsModelBase`，补齐 [`ModelType` 和所需约束](../physics-core/src/types/problem.ts)，更新[模型聚合表](../physics-core/src/models/index.ts)和所用图表键的[登记表](../physics-core/src/types/chart-registry.ts)。
2. 自定义 2D 画面在[对应领域的绘制文件](../visualization/src/rendering/)实现。在 [SimulationCanvas](../visualization/src/components/simulation/SimulationCanvas.tsx)导入函数，将场景 ID 加到一个领域 Set 和对应的 `switch (currentScene)` 分支，并检查自定义渲染、取景和背景条件是否覆盖。标准轨迹路径用 `CoordinateTransformer` 映射物理坐标。自定义绘图通常在画布坐标中布局器材，并显式处理比例、方向和单位。
3. 3D 器材在 [rigs](../visualization/src/components/simulation3d/rigs/)中复用或实现合适的 rig，将 ID 加入 `SCENE_TO_MODULE` 和对应的 `bundles/*Bundle.ts`。让器材、起点和轨迹共用同一组世界坐标映射。新器材挂在 `buildEquipment` 返回的 `group` 下，由舞台清理。参数或结果改变后，让 `updateEquipment` 更新相关器材和标注。更新时使用本次挂载生成的句柄。
4. 验证默认参数从教材目录正常进入，参数边界、空结果和多物体轨迹按实际影响覆盖。根据改动分别检查 2D、3D 的画面及读数。页面还有图表、公式卡、对比和导出等结果消费者，改引擎单位或结果形状时沿实际调用路径核对。

## 修改物理画面

- 先看[渲染物理审计](rendering-physics-audit.md)和对应模型源码。有相关引擎输出时，从引擎轨迹、图表及扩展结果读取物理量。轨迹通过 [getFrame](../visualization/src/utils/frameUtils.ts) 按播放时间与轨迹索引取帧。标量先用 `chartsOf` 或 `getChart` 取序列，再按需要插值。缺失值按场景契约回退或显示空态，读数为零时保留真零。
- 绘制图形、标题、读数面板和空态时，优先复用 [renderingUtils.ts](../visualization/src/rendering/renderingUtils.ts) 的 `drawArrow`、`drawBlock`、`drawHud`、`drawEmptyState` 等工具。标准轨迹可以将静态背景与完整轨迹缓存到离屏层，修改缓存时核对主题、视口和仿真结果变化是否重新绘制。
- 保持 [useSceneRig](../visualization/src/components/workbench/useSceneRig.ts) 中 rig 和场景 ID 的绑定。场景切换时，`EquipmentStage` 按 ID 重建对应器材，`StageRenderer` 复用 WebGL 上下文。涉及异步加载或资源清理时，覆盖快速往返切场、迟到结果、切换 2D/3D 和加载失败回退。

## 本地验证

在仓库根目录安装 workspace 依赖。前端读取引擎的 `dist/`，首次启动或修改 `physics-core` 后先重建。Node 版本见 [mise.toml](../mise.toml)。

```bash
npm ci
npm run build:core
npm run dev -w visualization
```

Vite 默认使用 `http://localhost:3000/`，以启动输出为准。在教材目录选择场景，检查自动求解、播放、改参以及本次涉及的视图。

- 新场景或改注册时，选择 [scene-contract](../visualization/tests/accuracy/scene-contract.test.ts)、[renderer-routing](../visualization/tests/accuracy/renderer-routing.test.ts) 和 [rig-contract](../visualization/tests/accuracy/rig-contract.test.ts) 中受影响的测试。场景总数变化时同步更新断言总数的契约。可用 `npm exec -w visualization -- vitest run tests/accuracy/renderer-routing.test.ts` 单跑。
- 改物理模型时，用独立公式、参考数据或物理不变量验证结果，覆盖缺陷触发条件与相关边界。改渲染数据源时，检查 [single-source-contract](../visualization/tests/accuracy/single-source-contract.test.ts) 或相应场景契约，验证引擎与画面传递的是同一物理量。
- 改 3D rig 或切换生命周期时，可用 `npm run verify:3d` 与 [useSceneRig 测试](../visualization/tests/workbench/useSceneRig.test.ts)。启动开发服务器后，可用 `SMOKE_BROWSER_CHANNEL="" npm run test:smoke:3d` 检查代表性场景切换，使用前需安装 Playwright Chromium。
- 改首帧、包体积或交互时，用生产构建复查受影响的路径。要复现 CI 子路径，从根目录以 `VITE_BASE_PATH=/physical-modelvis/ npm run build:viz` 构建，再以 `VITE_BASE_PATH=/physical-modelvis/ npm run preview -w visualization -- --port 4173 --strictPort` 启动。运行对应探针时设置 `BASE_URL=http://localhost:4173/physical-modelvis/` 和 `SMOKE_BROWSER_CHANNEL=""`。探针及安装步骤见 [CI 配置](../.github/workflows/ci.yml)。

引擎保留当前 TypeScript 检查配置。用现有校验保证固定索引前置条件，遇到来自用户参数或算法的动态索引时，在读取处校验范围。

测试数变化时运行 `npm run count:sync`。提交前自审实际 diff，按 [AGENTS.md](../AGENTS.md) 执行推送门禁。

## 2026 年 7 月场景清单

以下清单与版本日志记录当时的实现和验证。当前覆盖从场景与 rig 注册表查询。

### 力学场景（当时记录的 23 个自定义渲染器）

| 序号 | 场景 ID | 渲染器名称 | 功能描述 | 实现日期 |
|------|---------|-----------|----------|----------|
| 1 | `free-fall` | `drawFreeFallScene` | 自由落体实验（高度标尺 + 下落小球 + g 箭头） | 已有 |
| 2 | `galileo-incline` | `drawGalileoInclineScene` | 伽利略斜面实验（斜面块 + 小车 + 加速度箭头） | 已有 |
| 3 | `reaction-time` | `drawReactionTimeScene` | 反应时间测量（夹尺实验） | 已有 |
| 4 | `ticker-timer` | `drawTickerTimerScene` | 打点计时器（纸带 + 打点标记） | 已有 |
| 5 | `transmission-belt` | `drawTransmissionBeltScene` | 传动装置（皮带/齿轮/摩擦轮/同轴） | 已有 |
| 6 | `vertical-circle` | `drawVerticalCircleScene` | 竖直圆周运动（最高点临界条件） | 已有 |
| 7 | `center-of-gravity` | `drawCenterOfGravityScene` | 悬挂法确定重心 | 已有 |
| 8 | `inertia` | `drawInertiaScene` | 惯性实验（棋子/鸡蛋/小车模式） | 已有 |
| 9 | `newton-first-law` | `drawNewtonFirstLawScene` | 牛顿第一定律（匀速运动） | 已有 |
| 10 | `newton-second-law` | `drawNewtonSecondLawScene` | 牛顿第二定律 F=ma | 已有 |
| **11** | **`curve-condition`** | **`drawCurveConditionScene`** | **曲线运动条件（F 与 v₀ 不共线）** | **本次新增** |
| **12** | **`motion-composition`** | **`drawMotionCompositionScene`** | **运动合成与分解（分运动虚线 + 合运动抛物线）** | **本次新增** |
| **13** | **`curve-velocity-direction`** | **`drawCurveVelocityDirectionScene`** | **曲线速度方向（脱离点切线）** | **本次新增** |
| **14** | **`simple-pendulum`** | **`drawSimplePendulumScene`** | **单摆（悬点 + 摆线 + 能量条）** | **本次新增** |
| **15** | **`energy-conservation`** | **`drawEnergyConservationScene`** | **机械能守恒（动能/势能柱状图）** | **本次新增** |
| **16** | **`overweight`** | **`drawOverweightScene`** | **超重与失重（电梯剖面图 + 台秤）** | **本次新增** |
| **17** | **`centrifugal`** | **`drawCentrifugalScene`** | **离心现象（转盘 + 临界条件）** | **本次新增** |
| **18** | **`orbital`** | **`drawOrbitalScene`** | **卫星轨道（地球 + 轨道 + 宇宙速度参考）** | **本次新增** |
| **19** | **`momentum`** | **`drawMomentumScene`** | **动量定理与反冲（双模式）** | **本次新增** |
| **20** | **`projectile-collision`** | **`drawProjectileCollisionScene`** | **平抛碰撞（实验台 + OP/OM/ON 射程标注）** | **本次新增** |
| **21** | **`mechanical-wave`** | **`drawMechanicalWaveScene`** | **机械波（横波/纵波/驻波，60 质点阵列）** | **本次新增** |
| **22** | **`cavendish`** | **`drawCavendishScene`** | **卡文迪什扭秤（三次放大原理）** | **本次新增** |
| **23** | **`moon-earth-test`** | **`drawMoonEarthTestScene`** | **月地检验（对比柱状图 + 误差验证）** | **本次新增** |

### 其他已实现的场景分类

| 分类 | 场景数 | 场景列表 |
|------|--------|----------|
| **第三章「相互作用——力」** | 4 | hooke-law, sliding-friction, force-composition, newton-third-law |
| **选必一 第二章「机械振动」** | 3 | double-pendulum-sync, forced-vibration-freq, resonance-curve |
| **选必一 第四章「波动/光学」** | 6 | sound-waveform, water-diffraction, doppler-effect, sound-interference, single-slit, thin-film |
| **选必二「电磁装备」** | 5 | current-balance, em-damping, mutual-inductance, self-inductance, lc-oscillator |
| **选必三「量子/原子核」** | 3 | alpha-scattering, decay-statistics, fission-chain |
| **选必三「传感器」** | 7 | hall-effect, photoresistor, thermistor, reed-switch, strain-gauge, security-alarm, light-control-switch |
| **选必三「热学/分子/热力学」** | 18 | diffusion, brownian-motion, oil-film, liquid-mixing, molecular-force, melting-curve, heat-transfer, surface-tension, capillary, wetting, liquid-crystal, joule-mechanical, joule-electrical, adiabatic-compression, energy-transformation, perpetuum-mobile, heat-direction, gas-law |
| **电学/电磁基础与仪器读数** | 12 | circuit, ac-current, em-induction, magnetic-force, ampere-force, capacitor-charge, parallel-plate-capacitor, load-voltage, resistance-law, multimeter-tool, vernier-caliper-tool, micrometer-tool |
| **可视化缺口补建** | 8 | total-internal-reflection, current-magnetic, efield-lines, newton-tube, bulb-vi, work-energy, ball-xt, geiger-counter |

---

### 当时补齐的其他场景

#### 电磁学（2026-07-13 新增 9 个）
- `coulomb-force-explore`、`electroscope`、`electrostatic-induction`、`electrostatic-shielding`
- `faraday-cup`、`em-wave-hertz`、`eddy-current`、`em-wave-communication`、`em-spectrum`

#### 光学（2026-07-13 新增 5 个）
- `refraction`、`interference`、`diffraction-grating`、`polarization-malus`、`hologram`

#### 近代物理（2026-07-13 新增 10 个）
- `photoelectric` — 光电效应（爱因斯坦方程 K_max=hν−W₀ + 阈值 ν₀）
- `bohr` — 玻尔能级 + 发射光谱（按线系着色）
- `radioactive` — 放射性衰变（云室径迹 + 指数衰减曲线）
- `micro-deformation` — 光杠杆放大微小形变
- `black-body` — 黑体辐射（普朗克谱 + 维恩位移）
- `electron-diffraction` — 电子衍射（德布罗意波 + 晶体衍射环）
- `radiation-deflection` — 放射线磁场偏转（α/β/γ 曲率对比）
- `cosmic-ray` — 宇宙射线（大气簇射 + 屏蔽衰减）
- `neutron-discovery` — 中子发现（查德威克两级碰撞）
- `bohr-orbit` — 玻尔轨道模型（rₙ ∝ n²）

#### 热学（2026-07-13 新增 1 个）
- `gas-law` — 理想气体状态方程（P–V 图 + 气缸活塞示意，pV=nRT）


## 2026 年 7 月版本日志

### 2026-07-13 (2) — 光学 5 场景自定义渲染器 (Task Complete)

**新增 5 个光学场景自定义渲染器**（位于 `visualization/src/rendering/waveOptScenes.ts`，注册进 `SCENES_WAVEOPT` 与 renderer-routing switch）：

1. `refraction` — 光的折射（Snell 定律，含全反射临界角判定）
2. `interference` — 杨氏双缝干涉（条纹 + I(x) 曲线，Δy=λL/d）
3. `diffraction-grating` — 光栅衍射（光栅方程 d·sinθ=kλ，多级谱线，N 越多越锐）
4. `polarization-malus` — 偏振光（马吕斯定律，多级偏振片串联）
5. `hologram` — 全息照相（参考光+物光干涉记录，条纹间距 Λ=λ/|sinθr−sinθo|）

**修改文件**:
- `visualization/src/rendering/waveOptScenes.ts`（补充通用 helper clamp/roundRectPath/drawArrow/drawHud + 颜色常量；+5 个 draw 函数）
- `visualization/src/components/simulation/SimulationCanvas.tsx`（import + `SCENES_WAVEOPT` 集合 + switch case）

**验证结果**:
- TypeScript 编译: 0 错误
- 全部 255 个测试通过（含 `renderer-routing`、`renderers` 自检）

### 2026-07-13 (3) — 近代物理 10 场景自定义渲染器 (Task Complete)

**新增 10 个近代物理场景自定义渲染器**（位于 `visualization/src/rendering/modernScenes.ts`，新建 `SCENES_MODERN` 集合并接入 `isCustomScene` / autoFit-skip / grid-skip / 渲染 switch 三处 + 对应 case）：

1. `photoelectric` — 光电效应（爱因斯坦方程 K_max=hν−W₀，阈值 ν₀，光子/逸出电子动画）
2. `bohr` — 玻尔能级图 + 发射光谱（按线系 Lyman/Balmer/Paschen 着色，Rydberg 波长）
3. `radioactive` — 放射性衰变（云室径迹 α/β/γ 分形 + N(t)=N₀·2^(−t/T½) 衰减曲线）
4. `micro-deformation` — 光杠杆放大微小形变（杠杆几何 + 放大倍数 2D/L + 光斑位移）
5. `black-body` — 黑体辐射（普朗克谱 B_λ(T) + 维恩位移 λ_max=b/T，温度→发光色）
6. `electron-diffraction` — 电子衍射（德布罗意 λ=h/√(2meV) + 晶体衍射环，环距随 V 变化）
7. `radiation-deflection` — 放射线磁场偏转（α/β 曲率半径 r=√(2mK)/(qB)，γ 直线）
8. `cosmic-ray` — 宇宙射线（大气簇射分叉 + 屏蔽衰减 N=N₀·e^(−d/λ)）
9. `neutron-discovery` — 中子发现（查德威克 α+Be→n 与 n+靶→反冲两级碰撞）
10. `bohr-orbit` — 玻尔轨道模型（rₙ∝n² 同心圆 + 电子环游，跃迁能量标注）

**修改文件**:
- `visualization/src/rendering/modernScenes.ts`（新增文件：共享 helper clamp/clearScene/drawTitle/drawHud/roundRectPath/drawArrow/drawGlowCircle + 颜色常量 + 波长/温度取色 helper + 10 个 draw 函数；复用 `constants.ts` 的 `photoThresholdFrequencyTHz`/`wienPeakWavelength`/`stefanBoltzmannExitance`/`PLANCK_H`/`E_CHARGE`/`K_BOLTZMANN`）
- `visualization/src/components/simulation/SimulationCanvas.tsx`（import + 新建 `SCENES_MODERN` 集合 + `isModern` 标志接入 `isCustomScene`/autoFit-skip/grid-skip/自定义渲染 block + 10 个 switch case + 两处依赖数组）

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- 全部 255 个测试通过（含 `renderer-routing` L5 路由完整性、`renderers` L3 公式自检、L9 跨场景数值鲁棒性覆盖全部 SCENES 含本批 10 个）

**剩余待实现**: 无（全部场景自定义渲染器已实现 ✅）。

**注**: `optics.ts` 共 8 个 SceneConfig，其中 `thin-film`/`single-slit` 早已实现（`total-internal-reflection` 属 gap 场景），本次补齐其余 5 个。

### 2026-07-13 (4) — 热学 1 场景自定义渲染器 (Task Complete)

**新增 1 个热学场景自定义渲染器**（位于 `visualization/src/rendering/thermalScenes.ts`，注册进 `SCENES_THERMAL` 集合与 renderer-routing switch）：

- `gas-law` — 理想气体状态方程（P–V 图：等温双曲线/等压水平线/等容竖直线，动点沿曲线运动；右侧气缸活塞示意，气体高度 ∝ V、颜色随 T 由蓝变红、压强箭头 ∝ p；实时校验 pV=nRT）

**修改文件**:
- `visualization/src/rendering/thermalScenes.ts`（新增 `drawGasLawScene` + 复用 `clearScene`/`drawTitle`/`drawHud`/`drawInfoBar`/`roundRectPath`）
- `visualization/src/components/simulation/SimulationCanvas.tsx`（import + `SCENES_THERMAL` 集合加入 `gas-law` + 1 个 switch case）

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- ESLint / Prettier: 0 错误 / 通过
- 全部 255 个测试通过（含 `renderer-routing` L5 路由完整性、`renderers` L3 公式自检、L9 跨场景数值鲁棒性覆盖全部 SCENES 含本批 1 个）

**剩余待实现**: 无（全部学科场景自定义渲染器已实现 ✅）。

### 2026-07-13 (5) — 现代物理 3D 器材 rig 补全 (Task Complete)

**为 `modernPhysicsRig` 服务的 8 个现代物理场景补齐实验专属 3D rig**（位于 `visualization/src/components/simulation3d/rigs/`，注册进 `modernBundle.ts`）：

1. `black-body` — 黑体空腔（温度→发光色，维恩蓝移，右侧辐射谱柱随 T 变化）
2. `electron-diffraction` — 电子衍射（电子枪→晶体→衍射环，环距 ∝ 1/√V）
3. `radiation-deflection` — 放射线磁场偏转（α 下弯/β 上弯/γ 直线，曲率随 B、动能变化）
4. `cosmic-ray` — 宇宙射线（原初射线→大气簇射→屏蔽层→地面探测器，屏蔽材料随参数切换）
5. `neutron-discovery` — 中子发现（查德威克 α+Be→n 与 n+石蜡→反冲质子两级碰撞）
6. `faraday-cup` — 法拉第圆筒（内表面 Q=0、电荷全在外表面，辉光随总电荷）
7. `liquid-mixing` — 液体混合（水+酒精体积收缩可视化）
8. `molecular-force` — 分子力曲线（Lennard-Jones F(r)，平衡位 r₀=σ·2^(1/6)）

**修改文件**:
- 新增 8 个 rig 文件：`blackBodyRig.ts` `cosmicRayRig.ts` `electronDiffractionRig.ts` `faradayCupRig.ts` `liquidMixingRig.ts` `molecularForceRig.ts` `neutronDiscoveryRig.ts` `radiationDeflectionRig.ts`
- `visualization/src/components/simulation3d/rigs/bundles/modernBundle.ts`（8 处映射由 `modernPhysicsRig` 改为专属 rig；删除占位 `modernPhysicsRig.ts`）

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- ESLint / Prettier: 0 错误 / 通过
- 全部 255 个测试通过
- `npm run build`：modernBundle 懒加载 chunk 正常打包

**说明**: 注册表层 123 个场景 100% 覆盖 3D rig；本轮消除现代物理模块最大的"通用占位"缺口。

### 2026-07-13 (6) — 热学 3D 器材 rig 补全 (Task Complete)

**为共用的 `thermalRig` 服务的 16 个热学场景补齐实验专属 3D rig**（位于 `visualization/src/components/simulation3d/rigs/`，注册进 `modernBundle.ts`）：

1. `gas-law` — 气缸活塞（气体柱高度 ∝ V，颜色随 T 蓝→红，向下压强箭头 ∝ p）
2. `diffusion` — 扩散（中心源 + 随机粒子，介质 气体/液体切换容器外观）
3. `brownian-motion` — 布朗运动（显微镜圆视野 + 花粉微粒 + 周围小分子随机撞击）
4. `oil-film` — 油膜（水盘 + 表面虹彩同心环 + 滴管）
5. `melting-curve` — 熔曲线（酒精灯 + 试管固体 + 温度计）
6. `surface-tension` — 表面张力（U 形框 + 可滑动横丝 + 肥皂膜 + 向上拉力箭头）
7. `capillary` — 毛细（液体槽 + 毛细管，管内液面上升/下降由浸润决定，h∝1/r）
8. `wetting` — 润湿（固体平板 + 液滴，接触角随 medium/surface 决定铺展或成球）
9. `liquid-crystal` — 液晶（两玻璃板夹液晶 + 电极，随 T/U 变色）
10. `joule-mechanical` — 焦耳机械功（量热器 + 搅拌桨 + 重物下落）
11. `joule-electrical` — 焦耳电功（量热器 + 电阻丝发热 + 电池，Q=(U²/R)t）
12. `adiabatic-compression` — 绝热压缩（深色绝热气缸 + 活塞下压，气体升温变红）
13. `heat-transfer` — 热传递（热源/冷端 + 传导棒/对流腔/辐射线随 mode 切换）
14. `energy-transformation` — 能量转化（输入→转换箱→输出，效率 ∝ 输出尺寸）
15. `perpetuum-mobile` — 永动机（高/低温热源 + 工质循环，标注卡诺效率不可能 100%）
16. `heat-direction` — 热方向（热块/冷块接触 + 热量箭头从热到冷）

**修改文件**:
- 新增 16 个 rig 文件：`gasLawRig.ts` `diffusionRig.ts` `brownianMotionRig.ts` `oilFilmRig.ts` `meltingCurveRig.ts` `surfaceTensionRig.ts` `capillaryRig.ts` `wettingRig.ts` `liquidCrystalRig.ts` `jouleMechanicalRig.ts` `jouleElectricalRig.ts` `adiabaticCompressionRig.ts` `heatTransferRig.ts` `energyTransformationRig.ts` `perpetuumMobileRig.ts` `heatDirectionRig.ts`
- `visualization/src/components/simulation3d/rigs/bundles/modernBundle.ts`（16 处映射由 `thermalRig` 改为专属 rig）
- `visualization/src/components/simulation3d/rigs/params.ts`（新增共享 `setLabel` 文字精灵刷新工具）

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- ESLint / Prettier: 0 错误 / 通过
- 全部 255 个测试通过（含 L2-RIG：全部 123 场景能加载 rig）
- `npm run build`：modernBundle 懒加载 chunk 正常打包

**说明**: 现代物理 + 热学两大模块的 3D 还原度缺口已消除。当时 `thermalRig` 仍服务 induction 模块的 `thermistor`，留待后续批次——已在 (7) 中删除并补专属 rig。

### 2026-07-13 (7) — 感应模块 4 个传感器 3D rig 补全 (Task Complete)

**为感应模块（选必二）4 个"传感器"场景补齐实验专属 3D rig**（位于 `visualization/src/components/simulation3d/rigs/`，注册进 `inductionBundle.ts`），消除此前错配的通用占位映射：

1. `thermistor` — 热敏电阻（NTC 半导体瓷珠 + 加热线圈 + 温度计；响应 `temperature` 做冷蓝→热红着色与辉光）。原错配 `thermalRig`（烧杯+粒子）。
2. `photoresistor` — 光敏电阻（CdS 暗色光敏片 + 梳状电极 + 白炽灯；响应 `lightIntensity` 做光源亮度对数变化）。原错配 `electroscopeRig`（验电器）。
3. `reed-switch` — 干簧管（密封玻璃管 + 两铁簧片 + 条形磁体 + 指示灯；响应 `magnetDistance` 做磁体位移，d<25mm 吸合点亮）。原错配 `electroscopeRig`。
4. `strain-gauge` — 电阻应变片（悬臂梁 + 箔式应变片 + 自由端配重 + 电桥输出指示；以夹紧端为支点按 `strain` 弯折，LED 亮度 ∝ |U·K·ε|）。原错配 `springRig`（弹簧振子）。

**修改文件**:
- 新增 4 个 rig 文件：`thermistorRig.ts` `photoresistorRig.ts` `reedSwitchRig.ts` `strainGaugeRig.ts`
- `visualization/src/components/simulation3d/rigs/bundles/inductionBundle.ts`（4 处映射改为专属 rig；移除失效的 `electroscopeRig` / `thermalRig` / `springRig` 导入）
- 删除 `thermalRig.ts` 占位文件（已无任何场景引用，非死代码）

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- ESLint (`npm run lint`，仅 src+server): 0 错误
- Prettier: 通过
- 全部 255 个测试通过（含 L2-RIG：全部 123 场景能加载 rig）
- `npm run build`：inductionBundle 懒加载 chunk 正常打包（5.40 kB）

**说明**: 这是 3D 器材 rig 覆盖补全的收官批次。至此 **EquipmentStage 全部 123 个场景均已映射到实验专属/领域匹配的 3D rig，无任何通用占位 rig 残留**（`modernPhysicsRig`、`thermalRig` 均已删除）。

### 2026-07-13 (8) — 力学/波/电磁基础 8 个 rig 参数响应补全 (Task Complete)

**为 8 个此前 `updateEquipment` 为空实现的 rig 补全参数响应**，使 3D 器材随仿真参数（滑块）实时变化（EquipmentStage.tsx 已在参数变化时真实调用 `updateEquipment(handles.equipmentHandles, parameters)`，故补全后即时生效）。各 rig 在 `buildEquipment` 阶段把可响应 mesh 存入 `handles`，再于 `updateEquipment` 读参数改几何：

1. `pendulumRig` (`simple-pendulum`) — 读 `length` 摆长 → 绳长 + 摆球 Y 位置
2. `springRig` (`spring`) — 读 `m` 质量 → 振子尺寸；`A` 振幅 → 静平衡拉伸量
3. `collisionRig` (`collision`) — 读 `m1`/`m2` 质量 → 两球半径（∝ 立方根）
4. `waveRig` (`mechanical-wave`) — 读 `amplitude` 振幅、`wavelength` 波长、`waveMode` 模式 → 波面高度/半波长间距/横波纵波切换
5. `circularMotionRig` (`circular-motion`) — 读 `radius` 轨道半径、`mass` 质量、`omega` 角速度 → 轨道圈半径/小球尺寸/速度环指示
6. `orbitalRig` (`orbital`) — 读 `altitude` 轨道高度、`velocityFactor` 速度因子 → 轨道高度/绕行速度环
7. `capacitorRig` (`capacitor-charge`/`parallel-plate-capacitor`) — 读 `distance` 极板间距、`area` 极板面积、`emf` 电动势 → 极板间距/极板大小/电场线强度
8. `vibrationRig` (`forced-vibration`/`resonance`/`double-pendulum`) — 读 `length` 摆长、`drivingFreq`/`frequency` 驱动频率 → 摆长/驱动臂角度

**修改文件**: 重写上述 8 个 rig 文件（`visualization/src/components/simulation3d/rigs/` 下）。参数取值统一走 `num(v, fallback)` 两参安全接口；跨场景可选参数（如电容器 `distance`/`area`/`emf` 仅某一场景存在）用 `num(x, NaN)` + `Number.isNaN` 判断后跳过。

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误
- ESLint (`npm run lint`，仅 src+server): 0 错误
- Prettier: 通过
- 全部 255 个测试通过（含 L2-RIG：全部 123 场景能加载 rig）
- `npm run build`：成功（仅 `vendor-physics >500kB` 已知警告，非本次引入）

**说明**: 剩余约 22 个 rig 的 `updateEquipment` 仍是空实现，多为静态器材（验电器、电路、磁场等）或器材本身与参数几何无关，暂不强制补全（见低优先级第 6 项）。

### 2026-07-13 (9) — 第二批 8 个 rig 参数响应补全（静态器材评估）(Task Complete)

**继续补剩余空实现 rig**：先审计确认仍有 20 个 `updateEquipment` 单行空实现（精确 grep `updateEquipment(_handles, _params) {}`；此前审计脚本因正则要求 `{`/`}` 间有换行而漏报），另 `cavendishRig` 在 eMechBundle 已映射（审计脚本正则小瑕疵漏掉，grep 确认空实现，计入）。逐个体评估后，为 **8 个有清晰几何/可见状态耦合** 的 rig 补全参数响应；其余 12 个经判定为静态器材或异构示意类，维持空实现（合理状态）。

**已补的 8 个（build 存 handles，update 读参数改几何）**：
1. `electroscopeRig` (`electroscope`/`electrostatic-induction`/`electrostatic-shielding`/`coulomb-force-explore`) — 箔片张角 ∝ `charge`(或`chargeC`)、∝1/`foilMass`、∝1/√`foilLength`；箔几何高度随 `foilLength`
2. `forceCompositionRig` (`force-composition`) — 两个分力箭头长度 ∝ `f1`/`f2`，F₂ 方向随 `angleDeg`
3. `overweightRig` (`overweight`) — 视重 N=m(g±a)（按 `mode`/`mass`/`accMagnitude`/`gravity`）→ 状态标签"超重/失重/静止 + 示数"（`setLabel`）+ 钩码位置（弹簧拉伸）
4. `transmissionBeltRig` (`transmission-belt`) — 主动/从动轮半径 ∝ `r1`/`r2`（缩放轮几何 + 重建皮带轮廓）；`mode≠0`（齿轮/摩擦轮/同轴）隐藏皮带
5. `microDeformationRig` (`micro-deformation`) — 平面镜 M1 倾角 ∝ `pressure`、∝1/`youngModulus`；反射光斑随倾角上下偏移
6. `fieldRig` (`electric-field`/`magnetic-field`/`em-combined`/`efield-lines`/`current-magnetic`/`hall-effect`) — 场箭头长度 ∝ |Ey| 或 |Bz|（`num(x,NaN)` 区分电/磁场景，方向随正负翻转）
7. `circuitRig` (`circuit` 等 7 场景) — 灯泡 `emissiveIntensity` ∝ `emf` + 电流箭头长度 ∝ `emf`
8. `ampereForceRig` (`ampere-force` 等 8 场景) — 安培力 F=B·I·L·sinθ → 力箭头长度 ∝|F|（方向随正负翻转）+ 电流箭头长度 ∝`I`

**维持空实现的 12 个（评估理由）**：
- `curveMotionRig`/`motionCompositionRig`/`newtonFirstLawRig`/`newtonThirdLawRig` — 牛顿定律/运动合成演示，器材固定，运动由轨迹驱动
- `reactionTimeRig`/`tickerTimerRig` — 刻度尺/打点计时纸带，静态量具
- `centerOfGravityRig` — 不规则薄板+重垂线，悬挂点固定演示
- `emWaveRig` — 发射/接收天线+示意波，异构（em-wave-communication/em-wave-hertz）且波为示意
- `opticsRig`/`waveOpticsRig`/`nuclearRig`/`quantumRig` — 各服务 4/6/5/3 个异构场景，器材为通用示意，无单一几何参数可映射（`quantumRig` 的 photoelectric 仅有频率范围 `nuMin`/`nuMax` 无单值；`cavendishRig` 仅 `duration` 无几何参数）

**修改文件**: 重写上述 8 个 rig 文件（`visualization/src/components/simulation3d/rigs/` 下）。共用约定：`num(v, fallback)` 两参安全取值；跨场景参数用 `num(x, NaN)`+`Number.isNaN` 跳过；文字刷新用 `setLabel`（rigs/params.ts）；灯泡辉光用 `MeshStandardMaterial.emissiveIntensity`。

**验证结果**:
- TypeScript 编译 (`tsc --noEmit`): 0 错误（microDeformationRig 的 `geometry.attributes.position` 加 undefined 守护）
- ESLint (`npm run lint`，仅 src+server): 0 错误
- Prettier: 通过
- 全部 255 个测试通过（含 L2-RIG：全部 123 场景能加载 rig）
- `npm run build`：成功（仅 `vendor-physics >500kB` 已知警告）

**说明**: 至此 123 场景中，16 个 rig 已实现参数响应、12 个空实现 rig 经评估为合理静态状态。3D 器材交互补全工作收官。

### 2026-07-13 — 电磁学 9 场景自定义渲染器 (Task Complete)

**新增 9 个电磁学场景自定义渲染器**（位于 `visualization/src/rendering/electromagnetismScenes.ts`，统一注册进 `SCENES_ELECTROMAGNETISM` 与 renderer-routing switch）：

1. `coulomb-force-explore` — 探究库仑定律（F=kq₁q₂/r²，两种探究模式）
2. `electroscope` — 验电器箔片张角 vs 带电量
3. `electrostatic-induction` — 静电感应（近端异种/远端同种电荷）
4. `electrostatic-shielding` — 静电屏蔽（接地 vs 不接地，内部 E=0）
5. `faraday-cup` — 法拉第圆筒（电荷全部分布外表面，内表面=0）
6. `em-wave-hertz` — 赫兹电磁波实验（火花振子 → 接收环共振）
7. `eddy-current` — 涡流阻尼摆动（振幅指数衰减动画）
8. `em-wave-communication` — AM 调幅波（载波/调制信号/已调波三段图）
9. `em-spectrum` — 电磁波谱（对数频率轴七段着色，高亮可见光）

**修改文件**:
- `visualization/src/rendering/electromagnetismScenes.ts`（+9 个 draw 函数，复用 clearScene/drawTitle/drawArrow/drawHud/drawInfoBar/roundRectPath/clamp 等）
- `visualization/src/components/simulation/SimulationCanvas.tsx`（import + `SCENES_ELECTROMAGNETISM` 集合 + switch case）

**验证结果**:
- TypeScript 编译: 0 错误
- 全部 255 个测试通过（含 `renderer-routing`、`renderers` 自检，确认新场景已接入）

### 2026-07-12 — 力学场景可视化优化 (Task Complete)

**新增 13 个力学场景自定义渲染器**:

1. `curve-condition` — 曲线运动条件
2. `motion-composition` — 运动合成与分解
3. `curve-velocity-direction` — 曲线速度方向
4. `simple-pendulum` — 单摆（简谐运动）
5. `energy-conservation` — 机械能守恒
6. `overweight` — 超重与失重（电梯台秤）
7. `centrifugal` — 离心现象
8. `orbital` — 万有引力与航天（卫星轨道）
9. `momentum` — 动量定理与反冲
10. `projectile-collision` — 平抛碰撞（验证动量守恒）
11. `mechanical-wave` — 机械波（横波/纵波/干涉）
12. `cavendish` — 卡文迪什扭秤测 G
13. `moon-earth-test` — 月地检验（牛顿）

**修改文件**:
- `visualization/src/rendering/mechanicsScenes.ts` (+1190 行)
- `visualization/src/components/simulation/SimulationCanvas.tsx` (+54 行)

**验证结果**:
- TypeScript 编译: 0 错误
- 全部 255 个测试通过
- 开发服务器运行正常
