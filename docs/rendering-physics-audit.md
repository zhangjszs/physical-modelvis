# 渲染层物理对账审计 (2026-08-02)

> 目的:识别"双源物理"场景——physics-core 引擎已有模型输出结果,但 Canvas 渲染层自算物理公式,
> 导致画面与引擎数值可能不一致。本清单是阶段 3(渲染单一真源)的迁移依据。

> **⚠️ 关于本文件中的测试数**:下文各阶段条目里出现的"测试数:core NNN / viz NNN / total NNN"
> 是**该阶段完成当时的历史快照**,用于记录里程碑,不代表当前值,也不应被引用为现状。
> 当前测试数的**单一真源**是 `README.md` 顶部测试数行(带 `<!-- test-count -->` 标记),
> 由 `npm run count` 实跑、`npm run count:check` 在 precheck/CI 中拦截漂移。
> 本文的**迁移进展表**随渲染改动同步更新;计数快照保持历史原样,以免篡改里程碑记录。

## 物理常量口径

引擎计算一律引用 `physics-core/src/units/constants.ts` 的 `PHYSICS_CONSTANTS`,
**不在模型内联字面量**。约定如下：

- **重力加速度**取 `PHYSICS_CONSTANTS.g.value = 9.8`（教材口径），
  `g_precise = 9.80665` 供高精度场合显式选用；`applicableRange`/讲解文案中的
  "g=9.8" 属展示文本，可直接书写。
- **库仑常数 k / 真空磁导率 μ₀ / 摩尔气体常量 R / 基本电荷 e / 光速 c**
  同理走 constants；`R` 已在 #13 中补入常量表。
- `ParameterSpec.defaultValue` 虽是 UI 元数据，但同样收敛到 constants
  （`defaultValue: PHYSICS_CONSTANTS.g.value`），使口径**无例外**，不必记忆特例。
- 该约定由 `physics-core/tests/unit/constants-single-source.test.ts` 固化：
  剥离注释与字符串后扫描 `src/models/*.ts`，出现物理常量字面量即失败。

---

## 审计方法

1. 从 `SimulationCanvas.tsx` 提取 113 个 `sceneId -> drawFn` 路由
2. 从 `scenes/scenes/*.ts` 提取 105 个 `sceneId -> model` 映射
3. 对每个 drawFn 函数体做静态分析,按数据源分类:
   - **C-轨迹**:调用 `getFrame()` / 读 `.trajectories` — 引擎驱动,安全
   - **C-charts**:读 `simulationResult.charts` — 引擎驱动,安全
   - **A-动态自算**:使用 `currentTime` + 物理公式(`Math.sin/cos/sqrt`)— 双源风险
   - **B-静态自算**:不使用 `currentTime`(纯仪器/示意图)— 双源风险低
   - **B-数值自算**:自算数值但无时间依赖 — 双源风险中

## 分类统计

| 分类 | 数量 | 说明 |
|------|-----|------|
| C-轨迹 | 15 | 引擎驱动 |
| C-charts | 9 | 引擎驱动 |
| A-动态自算 | 27 | **高危,优先迁移** |
| B-静态自算 | 36 | 多为仪器读数场景（#55 校正 34→37；#59 移除幻影 double-slit→36）|
| B-数值自算 | 30 | 数值关系自算（#55 校正：原表头 13，实测条目 30）|

## A 类:高危动态双源 (27)

> 有引擎模型,渲染层用 `currentTime` + 公式自算运动/波形。画布画面与引擎 trajectory/charts 可能漂移。

| sceneId | model | drawFn |
|---------|-------|--------|
| ac-current | ac-current | drawAcCurrentScene |
| bohr-orbit | bohr-model | drawBohrOrbitScene |
| capillary | capillary | drawCapillaryScene |
| eddy-current | eddy-current | drawEddyCurrentScene |
| em-damping | em-damping | drawEmDampingScene |
| em-induction | em-induction | drawEmInductionScene |
| em-wave-hertz | em-wave-hertz | drawEmWaveHertzScene |
| heat-direction | heat-direction | drawHeatDirectionScene |
| hologram | hologram | drawHologramScene |
| inertia | inertia | drawInertiaScene |
| joule-mechanical | joule-mechanical | drawJouleMechanicalScene |
| lc-oscillator | lc-oscillator | drawLCOscillatorScene |
| light-control-switch | light-control-switch | drawLightControlSwitchScene |
| liquid-crystal | liquid-crystal | drawLiquidCrystalScene |
| mechanical-wave | mechanical-wave | drawMechanicalWaveScene |
| moon-earth-test | moon-earth-test | drawMoonEarthTestScene |
| mutual-inductance | mutual-inductance | drawMutualInductanceScene |
| orbital | orbital | drawOrbitalScene |
| perpetuum-mobile | perpetuum-mobile | drawPerpetuumMobileScene |
| projectile-collision | projectile-collision | drawProjectileCollisionScene |
| reed-switch | reed-switch | drawReedSwitchScene |
| security-alarm | security-alarm | drawSecurityAlarmScene |
| simple-pendulum | simple-pendulum | drawSimplePendulumScene |
| sound-waveform | sound-waveform | drawSoundWaveformScene |
| transmission-belt | transmission-belt | drawTransmissionBeltScene |
| vertical-circle | vertical-circle | drawVerticalCircleScene |
| water-diffraction | water-diffraction | drawWaterDiffractionScene |

## B 类:静态/数值自算 (60 · 去重后：静态 36 + 数值 30 − 6 重复)

> 静态仪器绘图(游标卡尺、多用电表等)自算合理;数值自算(电路读数、光学关系)需在迁移时核对常量。

B-静态自算 (36):bohr / center-of-gravity / force-composition / cavendish / circuit / resistance-law /
load-voltage / multimeter-tool / vernier-caliper-tool / micrometer-tool / bulb-vi /
parallel-plate-capacitor / coulomb-force-explore / electroscope / electrostatic-induction /
electrostatic-shielding / faraday-cup / efield-lines / em-spectrum / magnetic-force / ampere-force /
current-magnetic / molecular-force / oil-film / cosmic-ray / neutron-discovery / wetting /
joule-electrical / energy-transformation / single-slit / thin-film /
refraction / total-internal-reflection / black-body / electron-diffraction / micro-deformation

B-数值自算 (30):diffraction-grating / polarization-malus / interference / doppler-effect /
photoelectric / hall-effect / thermistor / photoresistor / strain-gauge / gas-law / capacitor-charge /
radioactive / decay-statistics / alpha-scattering / fission-chain / heat-transfer / diffusion /
brownian-motion / melting-curve / surface-tension / joule-electrical / liquid-mixing / perpetuum-mobile /
heat-direction / adiabatic-compression / energy-transformation / load-voltage / resistance-law / vernier-caliper-tool / micrometer-tool

> **去重与别名说明（#55）**：
> - 上述 6 个场景同时出现在 B-静态与 B-数值两类（既有静态仪器示意、又含数值自算关系）：`resistance-law` / `load-voltage` / `vernier-caliper-tool` / `micrometer-tool` / `joule-electrical` / `energy-transformation`。故 B 类唯一场景数 = 36 + 30 − 6 = **60**（#55 校正原表头 34+13=47 系误计；#59 进一步移除幻影 `double-slit` 使 B-静态 37→36、并集 61→60）。
> - 原 `double-slit(sound-interference)` 为误合并：`sound-interference` 已在第 3 批迁引擎（新建 `drawSoundInterferenceScene`、读引擎 `charts`），属**已迁移**场景，不在 B 类。**#59 进一步核实**：拆分后保留的 `double-slit` 本身仍**非注册 sceneId**（真实“双缝干涉”场景为 `interference`，已列于 B-数值），故已从 B-静态清单移除。

## 阶段 3 迁移进展 (2026-08-02)

首轮迁移 3 个力学场景,抽查量化分歧后全部改为消费引擎结果:

| 场景 | 迁移前分歧 | 迁移方式 |
|------|-----------|---------|
| `orbital` | vFactor=1.2 时引擎椭圆率 1.57, 画面画匀速圆, 分歧 **102.6%** | 卫星位置/速度箭头读 `getFrame`, 按轨道半径比例映射到屏幕; 椭圆形状与不均匀角速度由引擎积分决定 |
| `simple-pendulum` | θ₀=60° 引擎周期 2.150s vs 小角度近似 2.007s, 偏差 **7.1%** | 摆角读 `charts.theta_t` (度), 能量条读 `charts.pe_t/ke_t`, 线性插值; 无引擎结果时回退原公式 |
| `vertical-circle` | 引擎最高点 v=0 (机械能守恒) 而渲染无速度概念 | 位置读 `getFrame` 轨迹角度, HUD 增加当前速度 v (引擎积分值) |

契约测试 `visualization/tests/accuracy/single-source-contract.test.ts`(4 用例)固化:
引擎椭圆性/周期非线性/速度非匀速的物理不变量,渲染层若回退自算公式即拦截。

## 第 2 批迁移进展 (2026-08-02)

力学剩余 + 波形类,契约测试 4 → 9 用例:

| 场景 | 迁移方式 | 备注 |
|------|---------|------|
| `transmission-belt` | **不迁移 (B 类语义)** | 引擎仅输出静态关系 charts (omega_comparison/v_surfaces/r_omega_inverse/gear_ratio), 无逐时轨迹; 转轮动画属渲染层合理示意图 |
| `projectile-collision` | 引擎输出碰后双球平抛轨迹; 2D/3D 位置读 `getFrame(..., 0/1)`; 落点与动量读 `diagnostics.maxValues` (OP/OM/ON/tFall/v1After/v2After/pBefore/pAfter) | 旧引擎只采样入射球未碰撞轨迹, 2D 自算 0.3 s 桌面滑行, 3D 误用水平导轨并丢弃 y. 现改为桌沿碰撞后两球分别落到 OM/ON; 回退保留 |
| `inertia` | 读引擎双轨迹 `getFrame(sim, t, 0/1)` (上下物体), 像素映射 `x·scale+cx, groundY−y·scale` | 回退原 shake 自算 |
| `sound-waveform` | 读 `charts.waveform_t` (x 轴 ms), 行波快照等效时移 `t_eng=(t−x/vPx) mod duration` 二分插值, `vPx=ω/k` | 与原 sin(kx−ωt) 恒等; 回退保留 |
| `mechanical-wave` | tracked 质点 (数量随 λ 自适应, 间距 ≤ λ/8; x=−1..3) 间线性插值驱动画布粒子, `engineCount=trajs.length−1` 去掉末尾 snapshot | **附带修复引擎干涉公式 bug** (见下); 2026-10-26 追加: 原固定 9 点间距 = 0.5 m = 默认 λ → 全部同相 → 波形退化为直线, 改为自适应采样 (λ/4 仍呈尖刺三角波 → λ/8); 回退保留 |
| `lc-oscillator` | 读 `charts.x_t/y_t/ke_t/pe_t` (μC/mA/μJ, x 轴 μs, 覆盖 2T), `interp()` 二分插值 + mod 2e6; q/i/Ee/Em 与 Q/I 曲线数组均改引擎 | 键名≠语义名 (q_t/i_t/Ee_t/Em_t), 类型强转访问; 回退保留 |

### 引擎 bug 修复:mechanical-wave 干涉方向

- 原公式 `sin(ωt + dir2·k·x + φ2)`, dir2=−1 时两列波**同向传播**, 不产生驻波 (旧单测是 ωt=12π 巧合假阳性)
- 修复为 `sin(ωt − dir2·k·x + φ2)`: dir2=−1 → ωt+kx 反向传播, 形成驻波
- 单测改为: 波节 x=(2n+1)λ/4 处振幅 < 0.02, 波腹 x=nλ/2 处振幅 > 0.15 (λ=0.4, 波节/波腹均落 tracked 质点)
- 教训: 断言抄模型行为会被"巧合"骗过 (12π·0=0), 必须从物理先推导期望值

### 契约测试新增 (4 → 9)

| 场景 | 断言 |
|------|------|
| sound-waveform | 复合音谐波成分 (峰值间距≠T); 时域波形与行波快照等效时移一致 |
| mechanical-wave | tracked 质点轨迹 (间距 ≤ λ/8, 索引取自 extra.trackedX); snapshot 起伏; 干涉驻波节点/波腹 (λ=0.4) |
| lc-oscillator | q(0)=1μC, i(0)≈0, q/i 90° 相位差, 能量守恒 Ee+Em=Q₀²/2C |

core 测试数 881 → 917 (机械波单测重构 + 断言补齐), viz 393 → 402。

## 第 3 批迁移进展 (2026-08-02)

波形类剩余,契约测试 9 → 12 用例:

| 场景 | 迁移方式 | 备注 |
|------|---------|------|
| `water-diffraction` | HUD 读 `maxValues.ratio/halfWidthAngle`; 波前动画保留 (引擎无逐时数据) | **附带修复引擎极小值边界误检** (见下); 新增引擎单测 6 例 |
| `em-wave-hertz` | HUD 读 `maxValues.frequency/wavelength/currentEmf_mV`, HUD 增加 ε 项 | **修复场景定义 bug**: buildProblem `bodies: []` 违反引擎契约 (至少一个物体), 补虚拟 antenna 物体 |
| `sound-interference` | **新建渲染函数** `drawSoundInterferenceScene` (原渲染错配: 复用了光双缝 `drawDoubleSlitScene`) | 操场俯视 2D 干涉热图 (与引擎同式采样) + 观察点数值读引擎 maxValues (λ/Δr/I_ratio) + flags 判定; 回退同式自算 |

### 引擎 bug 修复:water-diffraction 极小值边界误检

- 原极小值检测无边界排除, θ=±60° 扫描边界处 I=0.035<0.1·A0 且单调递减, 被误记为第一极小 (firstMinimaDeg=59.4°)
- 修复: 仅检测 |θ| < θ_max − Δθ 内的局部极小, firstMinimaDeg 现为 ±30° (arcsin(λ/a))
- 新增 `water-diffraction.test.ts` 6 例: 主极大/半宽/极小位置/边界排除/强弱衍射

### 契约测试新增 (9 → 12)

| 场景 | 断言 |
|------|------|
| water-diffraction | 中央主极大 = A0; 半宽 = arcsin(λ/a); I(±30°)≈0 |
| em-wave-hertz | 波长 = c/f; 电流波形峰值间距 = T (多峰值平均) |
| sound-interference | 观察点 I_ratio 与独立公式一致; scan_line 含加强/减弱交替 (≥3 次跳变) |

core 测试数 917 → 923, viz 402 → 405。

## 第 4 批迁移进展 (2026-08-02): 电磁/传感类, 契约测试 12 → 17

| 场景 | 迁移方式 | 备注 |
|------|---------|------|
| `mutual-inductance` | 读 `charts.primary_current_vs_time/secondary_emf_vs_time` (x 轴 s, 周期 T=1/f), `interpSeries` mod T; I1now/E2now/波形曲线/HUD M·E2pk 均改引擎 | 相位断言: E2 峰值处 I1≈0 (dI1/dt 最大) |
| `em-induction` | 读 `charts.x_t/y_t` (单匝 Φ mWb / ε mV, x 轴 ms, 20ms 周期); meter 读引擎 ε, HUD Φ = 引擎单匝 × N | **引擎陷阱: x_t 是单匝磁通 B·A·cos(ωt), 未乘 N; N 只体现在 ε**; 自算回退保留 |
| `eddy-current` | 读 `maxValues.eddyPower_W/skinDepth_mm`, 温升轨迹 `getFrame(sim, t, 0)`; HUD 增加 P/δ, 信息栏温度 | P 随 B² 正比 (两解对比断言) |
| `security-alarm` | 读 `maxValues.alarmFlag/reedStateFlag` (0/1), 滞回判定由引擎 (x_t 为 0~60mm 状态扫描曲线, 过渡区 y=0.5) | 渲染只消费 maxValues 标志位; 过渡区仅存在于引擎扫描曲线 |
| `reed-switch` | 读 `maxValues.currentField_mT (K/d³)/currentState`, 吸合/释放阈值判定由引擎; HpullShow/HrelShow 改引擎值 | **替代旧自算公式 200/(1+(d/10)²)**, 物理改为偶极场 K/d³ (数量级一致) |

### 契约测试新增 (12 → 17)

| 场景 | 断言 |
|------|------|
| mutual-inductance | 副线圈 E2 峰值间距 = T=20ms; E2 峰时 I1≈0 (90° 相位) |
| em-induction | Φ(t) 单匝振幅 = B·A = 5 mWb, 周期 20ms; ε 振幅 = N·B·A·ω; Φ 过零 (符号翻转) 时 \|ε\| 最大 |
| eddy-current | 功率 > 0, 温升轨迹单调不减, P ∝ B² (0.2T vs 0.4T → 4 倍) |
| security-alarm | 吸合区 d=5: alarm=0/reed=1; 断开区 d=40: alarm=1/reed=0; 过渡区 d=20: 扫描曲线 y=0.5 |
| reed-switch | H = 100/d³ (d=1→100mT, d=3→3.7mT); 吸合/断开状态随阈值; 过渡区 H 在释放~吸合之间 |

core 测试数 923, viz 405 → 410。

## 第 5 批迁移进展 (2026-08-02): 1c 覆盖抽查收尾, 契约测试 17 → 21

A 类剩余 11 场景逐一评估 (渲染自算 vs 引擎数据), 结论 4 需迁移 / 7 可保留:

| 场景 | 迁移方式 | 备注 |
|------|---------|------|
| `light-control-switch` | 24h 曲线整条读 `charts.x_t` (h/lux, 夜间 0.5/白天峰值 50100 分段模型), 当前照度/时刻点插值; R_LDR/V_B 读 `maxValues.rLdr/vB` (幂律 R=1e6·L^-0.7), 状态读 `lightOnFlag/transistorOnFlag` | **漂移最重**: 原 LDR 指数模型 1e6·e^(-7L) + 整段正弦 24h 曲线均与引擎不同; HUD 标签 V_cc → V_B (引擎 LDR 在下分压拓扑) |
| `moon-earth-test` | 柱状图/误差/HUD 全部读 `maxValues.aMoon/aFromSquareInv/gOver3600/relDiff_pct/ratioRr/r` | **最隐蔽**: 渲染完全硬编码常量 (R/r/T/g) 不读 params, 改参必漂移; 公转动画保留示意 |
| `ac-current` | 双波形曲线读 `charts.x_t (e-t, ms/V) / y_t (u2-t)`, 当前时刻指示点 + 瞬时值插值; 峰值/频率/匝比读 maxValues | 波形原为 phase 自算正弦, 现引擎序列驱动 (2 周期); 回退 drawSineChart 保留 |
| `em-damping` | τ_c 读 `maxValues.tauC_s`; 底部衰减曲线读 `charts.angular_velocity_vs_time` (s/rad·s⁻¹, ω=ω₀·e^(-t/τ)) | 原自算摆角衰减, 现引擎 ω(t) 直接消费; 摆角动画保留示意; 无铝框对比曲线引擎无数据, 保留自算 |

7 个可保留 (动画示意/公式逐字一致): liquid-crystal / heat-direction / joule-mechanical / hologram / capillary / bohr-orbit / perpetuum-mobile。
其中 liquid-crystal 透射率-温度曲线与 capillary 材料常量存在静态分歧 (分段线性 vs Tarasov; ρ_汞 13500 vs 13534、汞+石蜡 θ 140° vs 150°), 标记低优先级清理。

### 契约测试新增 (17 → 21)

| 场景 | 断言 |
|------|------|
| ac-current | 双曲线覆盖 2 周期 (40ms@50Hz); e 振幅=Em, u2 振幅=Em·0.1; 同相; maxValues.frequency/peakEmf/turnsRatio |
| em-damping | ω(t) 单调衰减 100→<1 rad/s; τ_c=J/(0.5·σ·R⁴·B²) 解析值; omega0_rad_s |
| light-control-switch | 夜晚 0.5lx: 灯亮/导通, R_LDR=1e6·0.5^-0.7, V_B>0.7V; 白天 50000lx: 灯灭; 24h 曲线夜间段 0.5、峰值>49000 |
| moon-earth-test | a_月≈0.00272 m/s²; g/3600≈9.80665/3600; aFromSquareInv≈gOver3600; relDiff<5% |

core 测试数 923, viz 410 → 414。

## 迁移建议

阶段 3 迁移顺序:
1. **力学优先**(simple-pendulum ✅ / vertical-circle ✅ / orbital ✅ / transmission-belt / projectile-collision / inertia)— 轨迹明确,直接用 `getFrame(simulationResult, currentTime)`
2. **波形类**(sound-waveform / mechanical-wave / water-diffraction / lc-oscillator / em-wave-hertz)— 用引擎 waveform_t / A_f_drive 等 charts
3. **电磁/传感**(em-induction / eddy-current / mutual-inductance / security-alarm / reed-switch)— 核对模型输出 charts 字段名后迁移
4. **B 类仪器场景** (2026-10-08 #66 收口后已过时, 见「M3 批次 5」节): B-数值已按 M3 批次 1–5 逐量决策
   (迁移 20 景 / 豁免 2 景 heat-direction + perpetuum-mobile), B-静态仍保留自算 + 常量/单位核对 (#55)

## 注意

- `drawThinFilmScene` 同时出现在动态和静态判定中(函数体含静态绘制 + 动态标注),迁移时以实际渲染需求为准
- 部分 A 类场景的模型可能只输出静态结果(如 capillary 的液面高度),"动态"来自渲染层的示意动画——这类场景需人工判断:引擎无轨迹时,自算动画是合理设计,不必强制迁移

## 第 6 批迁移进展 (2026-08-11): 低优先级清理收尾, 契约测试 21 → 23

audit 第 5 批标记的 2 个"可保留但存在静态分歧"场景完成对齐:

| 场景 | 迁移方式 | 备注 |
|------|---------|------|
| `liquid-crystal` | 透射率-温度曲线改读引擎 `charts.x_t` (Tarasov Δn(T)/Δn(0)=(1−T/Tc)^0.22, 取扫描区间点并外扩一点; 窄区间单点不退化); Tc/Vth 读 `maxValues.clearingPointDegC/thresholdVoltageV`; HUD 增 T% (maxValues.transmittancePct) | 原渲染分段线性 (±3°C 台阶 0.85→0.15) 与引擎 Tarasov 曲线分歧; 回退保留原分段线性。**附带引擎校准**: transmittance 系数 0.25 → 2.5 (Δn∈[0,0.2] → 相位 [0,π/2], 峰值 100%), 原系数下透射率峰值仅 2.45% 全程贴地, 教学不可见 |
| `capillary` | 常量对齐引擎: ρ_汞 13500 → 13534 kg/m³; 汞+石蜡 θ 140° → 150° (补 isMercury+isParaffin 分支, 原仅水+石蜡有 105° 分支) | 引擎 `capillary.ts:57-65` 为 13534 / (玻璃 140°, 石蜡 150°); Jurin 公式不变 |

### 契约测试新增 (21 → 23)

| 场景 | 断言 |
|------|------|
| liquid-crystal | x_t 曲线采样点 (0/15/30/35/40/50/90℃) 与 Tarasov 独立复算一致 (T>Tc 透射率≈0, 旧分段线性回退在此为 0.15 会被拦截); maxValues.transmittancePct = 工作点复算值 |
| capillary | mv.density=13534 / thetaDeg=150°; hMm 与 Jurin 复算 (σ=0.487, r=0.5mm) 一致; 旧常量 (13500/140°) 复算偏差 >1e-4 可检测 |

viz 测试数 1159 → 1161。

## 第 7 批迁移进展 (2026-09-28): bohr-orbit 部分迁移 (#30, Depends on #20)

第 5 批曾把 `bohr-orbit` 列入"7 个可保留" (静态绘图合理) —— 该豁免理由覆盖不了**随时间变化的电子角动画** (#20)。
本次逐量决策:

| 场景部位 | 处置 | 备注 |
|------|------|------|
| 轨道半径 rₙ | 已迁: 读引擎 `charts.x_t` (n, E), r ∝ 1/\|E\| ∝ n², 无结果回退 n² 布局 | 引擎改 E₁ 时画面跟随; 实现 `readEngineOrbitRadii` (`atomicModelScenes.ts`) |
| 电子角位置 | 豁免 (装饰动画): 引擎 bohr 模型无电子位置输出 (trajectories 为单点占位), 量子模型本无经典轨道相位; 角速度 1.2/n 纯视觉示意 | 豁免理由记于 `drawBohrOrbitScene` 注释, 不再视为"笼统保留" |

### 契约测试新增 (bohr-orbit × 3)

| 场景 | 断言 |
|------|------|
| bohr-orbit | x_t (n, E) 与 E_n=-13.6/n² 独立复算一致 (n=1..6); r₄/r₁≈16、r₂/r₁≈4; null/空 charts/NaN 点一律回退 null; 源码含 `readEngineOrbitRadii(simulationResult)` + `engineRadii ??` 回退 + 豁免注释 |

`drawBohrScene` (能级/里德伯硬编码) 见 #31 (同批收尾):

| 场景部位 | 处置 | 备注 |
|------|------|------|
| 能级标注 E(n) | 已迁: 读引擎 `charts.x_t` (n→E 映射, `readEngineBohrLevels`), 无结果回退 −13.6/n² | 左侧能级图数值 |
| 谱线波长 | 已迁: 读引擎 `charts.y_t` (按 n₂ 升序, 元素 i ↔ n₂=n₁+1+i), 无结果回退里德伯公式 | 右侧光谱条带; 回退常量 R∞=1.097e7 (引擎真源 `maxValues.R_inf`) |
| 跃迁 ΔE (bohr-orbit 右侧) | 已迁: 取引擎能级差 \|E(n₂)−E(n₁)\|, 无结果回退 13.6·(1/n₁²−1/n₂²) | 与 drawBohrScene 共用 `readEngineBohrLevels` |

### 契约测试新增 (bohr × 3)

| 场景 | 断言 |
|------|------|
| bohr | `maxValues.R_inf`=1.097e7 / `E1_eV`=−13.6 / `baseN`=2; y_t 巴尔末 4 条谱线与里德伯公式一致 (Hα∈(650,660)nm); ΔE(3→2)≈1.89eV; 缺 n=1 时回退 null; 源码含 `readEngineBohrLevels` + `['y_t']` + `Rydberg` 回退 |

## 第 8 批迁移进展 (2026-09-29): #20 剩余范围收尾 — 逐量决策

#20 剩余的 4 组自算点逐一复核 (渲染源码 + 引擎输出对照), 结论 3 处数值已迁引擎 / 其余装饰动画逐行豁免。
本批之后 #20 验收项"audit 每行有明确处置"闭环: 下表每行 = 已迁 / 豁免+理由, 无"笼统保留", 无待迁项。

| #20 定位 | 场景部位 | 处置 | 备注 |
|------|------|------|------|
| `nuclearScenes.ts:118` 脉冲靶核发光 | 靶核 pulse | 豁免 (装饰动画): 引擎无"靶核发光强度"输出 (charts 为散射角直方图 + 示例轨迹); pulse 仅为存在感示意 | 注释记于 `drawAlphaScatteringScene` 脉冲处 |
| `nuclearScenes.ts:136` α 入射进度 | 入射 α 位置 | 豁免 (装饰动画): 引擎无"当前入射粒子随时间位置"输出; progress 仅为入射示意 | 同上注释; 计数器已读引擎 `charts.x_t`, k 已迁引擎 (见下) |
| `nuclearScenes.ts:210,222` 大角度闪烁 | 闪烁标注 | 豁免 (装饰动画): 与 pulse 同理, 闪烁频率无物理含义 | 同上注释覆盖 |
| `alpha-scattering` k 与示意径迹 | 碰撞参数 k、出射角与播放时长 | 2D/3D 共用引擎分段示意径迹；读取 `maxValues.k`，无结果只保留公式预览；板书公式 `k = 2Ze²/(4πε₀·5Eₖ)` 与引擎同口径并代入当前引擎值 | 出射角与 +x 夹角为 θ，时间轴使用配置时长，非实际微观运动时间；k 系数契约不变（5 为模型固定系数，板书不再写成缺省 5 的 `2Ze²/(4πε₀Eₖ)`） |
| `decay-statistics` 底部进度 | 采样进度条/闪烁点 | 豁免 (装饰动画): 直方图 + 高斯拟合已读引擎 `charts.x_t/y_t`; 进度仅为蒙特卡洛采样示意 | 注释记于 `drawDecayStatisticsScene` 底部 |
| `fission-chain` 激活相位/脉冲 | 级联点亮时序 | 豁免 (装饰动画): 引擎输出每代中子数 + 累计裂变, 无逐节点屏幕坐标; activationPhase 仅为点亮时序 | 注释记于 `drawFissionChainScene`; 每代 N_g 已读引擎, 无结果回退 k^g |
| `diffusion` | D 系数已迁 + 粒子位置豁免 | D 读引擎 `maxValues.diffusionCoeff`, 无结果回退 `D₀·(T/300)^1.5`; 粒子 drift/jitter 为装饰动画豁免 (引擎 trajectories 单点占位, 浓度曲线已读引擎 `charts.x_t`) | 实现 `readEngineDiffusionCoeff` (`molecularKineticScenes.ts:76`); 注释记于粒子处 |
| `brownian-motion` | D 系数已迁 + 轨迹位置豁免 | D 读引擎 `maxValues.diffusionCoeff` (Stokes-Einstein), 无结果回退本地公式; 轨迹/小分子抖动为装饰动画豁免 (μm 量级经示意放大, 定量 x(t) 已读引擎 `charts.x_t`) | 实现 `readEngineBrownianCoeff` (`molecularKineticScenes.ts:280`); 注释记于轨迹处 |
| `chapter5Scenes.ts:638` 竖直圆回退角 | `omega*currentTime` | 已迁 (早先批次) + 回退豁免: 有引擎时位置/速度取 `getFrame` (非匀速); `angle` 仅无引擎回退 (匀速占位) | 注释记于 `drawVerticalCircleScene`; HUD 速度取 frame.velocity |
| `emWaveScenes.ts:63,138` 交变电流回退 | 自算正弦/drawSineChart | 回退保留 (防御空结果): 有引擎时 u/u2/峰值/频率/匝比读引擎 charts/maxValues | 注释记于 `drawAcCurrentScene` 瞬时值处 |
| `emWaveScenes` 赫兹行进波纹 | 6 波纹相位 | 豁免 (装饰动画): 引擎驻波为 t=0 包络快照, 无逐时行进波; 波纹仅为传播方向示意, f/λ/ε 已读引擎 | 注释记于 `drawEmWaveHertzScene` 波纹处 |
| `emWaveScenes` AM 三段图 | 载波/音频/已调波 | 豁免 (装饰动画): 引擎真实高频 (MHz) 无法逐像素展示, 此处 22/2 压缩周期为原理示意 | 注释记于 `drawEmWaveCommunicationScene` |

### 契约测试新增 (#20 × 11)

| 场景 | 断言 |
|------|------|
| diffusion | D 与 `1e-5·(T/300)^1.5` 独立复算一致; `readEngineDiffusionCoeff` 非法输入回退 null; 源码含 `readEngineDiffusionCoeff(simulationResult)` + 豁免注释 |
| brownian-motion | D 与 Stokes-Einstein 独立复算一致; 非法输入回退 null; 源码含 `readEngineBrownianCoeff(simulationResult)` + 豁免注释 |
| alpha-scattering | k 与 `2·Z·e²/(E·5.0)` 独立复算一致；板书公式 `2Ze²/(4πε₀·5Eₖ)` 的系数代回后等于引擎 `maxValues.k` 与同屏读数；2/5/10 秒时间轴、前向/后向与 θ 的独立复算、2D 取引擎径迹与帧；核发光是唯一装饰动画豁免 |

## 第 9 批迁移进展 (2026-09-29): vertical-circle 临界徽标模型相关 (#34)

`drawVerticalCircleScene` 的最高点通过性徽标曾硬编码绳模型公式
(`critical=√(g·L)`, 不分 modelType) —— 杆模型低速下与引擎
(`vMin=0`、`flags.passesTop=true`) 结论相反 (红色"最高点速度不足"误报)。

| 场景部位 | 处置 | 备注 |
|------|------|------|
| 临界值 v_top_min | 已迁: 读引擎 `maxValues.vMin`, 无结果回退模型相关公式 (杆→0, 绳/环→√(g·L)) | 实现 `readEngineVerticalCircle` (`chapter5Scenes.ts`); 回退 g=9.8 与引擎默认值一致 (场景无 gravity 参数) |
| 通过性徽标/文案 | 已迁: 读引擎 `flags.passesTop`, 无结果回退 `v0>=critical` | 杆低速 (v0=1, L=1) 现显示通过, 与引擎一致; 绳/环行为不变; HUD `v_top_min` 同源 |

### 契约测试新增 (#34 × 3)

| 场景 | 断言 |
|------|------|
| vertical-circle | 杆 v0=1/L=1: `vMin`=0 且 `passesTop`=true; 绳同参数: `vMin`≈√9.8 且 `passesTop`=false; helper 非法输入回退; 源码含 `readEngineVerticalCircle(simulationResult)` + `passesTop` + `isRod` 回退 |

## M3 批次 1 迁移进展 (2026-10-07): 光学波动 + 波粒二象 (#62), 契约用例 +10

B-数值批次迁移第 1/5 批。逐场景逐量决策 (规则 A 全量 / B 局部 / C 豁免, 见 #62);
charts 访问走 #82 类型化访问层 `chartsOf(simulationResult, model)`。豁免表 22 → 17 项。

| 场景 | 决策 | 消费方式 | 备注 |
|------|------|------|------|
| `diffraction-grating` | B 局部 | k_max 读 `maxValues.orderMax` (引擎按 \|sinθ\|≤1 截断, 与 floor(d/λ) 同式) | 主极大射线 θ_k=asin(kλ/d) 与引擎 principalMaxima 逐字同式, 作为示意图保留自绘; 引擎 grating_intensity 曲线主极大为针状峰 (N=500 峰宽 < 采样步长), 无对应画布元素可替换 |
| `polarization-malus` | B 局部 | 最终出射光强 I (HUD/副标题/末片强度条) 读 `maxValues.Ifinal` | 中间片强度引擎未产出序列, 逐片级联自算与引擎 `polarization.ts` 逐字同式保留 (示意); 无结果回退级联末值 |
| `interference` | B 局部 | 条纹间距 Δy (HUD/副标题) 读 `maxValues.deltaYmm` | 屏上条纹带与光强曲线为**像素空间示意图** (纵轴是像素而非物理坐标; 引擎 x_t 为物理 mm 远场曲线), 标定不同故保留自绘, 注释在案 |
| `doppler-effect` | B 局部 | 前 (θ=0°) / 后 (θ=180°) 观察者 f′ 由 `charts.fprime_vs_theta` 插值 (`interpSeries`), 非有限回退同式 f′=f·v/(v∓v_s) | 波前圆推进为装饰示意; 引擎 maxValues.fObserved 对应场景 dirAngle 而非固定 θ=0, 故取 θ 扫描曲线插值保证两观察者读数与 dirAngle 无关 |
| `photoelectric` | **A 全量 (曲线) + B (读数)** | Ek-ν 直线整条读 `charts.y_t` 点列 (止于引擎采样域上界); ν₀ 读 `maxValues.thresholdFrequency_THz`; HUD K_max 与动画电子由 y_t 插值 (`kAt`) | 无引擎结果回退同式自算 (ν₀=W₀/h, 斜率 h/e, 常数取共享 `PHYSICS_CONSTANTS`); 引擎 `photoelectric.ts` 局部 h=6.626e-34 为截断字面量 (与 units/constants 的 6.62607015e-34 有 1e-5 相对差), 教学不可见, 回退取精确值 |

### 契约用例新增 (#62 × 10, 每场景 2 例)

| 场景 | 断言 |
|------|------|
| diffraction-grating | `orderMax`=min(4, floor(2/0.55))=3; 曲线中央主极大=1、±θ 对称、远离 0 级趋零; 源码含 `mvGrating?.orderMax ?? Math.min(orderMax` |
| polarization-malus | `Ifinal`=cos²(0)·cos²(45°)=0.5、`transmission`=0.5; multi_scan 在 45° 处=0.5; 源码含 `mvMalus?.Ifinal ??` + `cascaded` |
| interference | `deltaYmm`=2.4; x_t 在 ±Δy 处=1 (主极大)、±Δy/2 处=0 (暗纹); 源码含 `mvInterf?.deltaYmm ??` |
| doppler-effect | `fObserved`=548.39、`fBeat`=48.39; θ 扫描 0°/180° 插值=548.39/459.46; 源码含 `chartsOf(simulationResult, 'doppler')?.fprime_vs_theta` + `interpSeries(thetaScan` + `Number.isFinite(engF)` |
| photoelectric | `thresholdFrequency_THz`≈556.1 (CODATA); y_t 末点 (1500, K≈3.90); 首点 x≥ν₀; x_t 末点与 y_t 数值一致; 源码含 `chartsOf(simulationResult, 'photoelectric')` + `mvPhoto?.thresholdFrequency_THz ??` + `kAt(nuMax)` + `ekSeries?.points` |

## M3 批次 2 迁移进展 (2026-10-07): 传感器元件 (#63), 契约用例 +8

B-数值批次迁移第 2/5 批。逐场景逐量决策 (规则 A 全量 / B 局部 / C 豁免, 见 #62);
charts 访问走 #82 类型化访问层 `chartsOf(simulationResult, model)`。豁免表 17 → 13 项。
本批为 M3 证据最硬一批: `thermistor` 系 #61 worked example; `photoresistor` 旧渲染漏温度修正 (又一真双源, T≠25℃ 画面偏离引擎)。

| 场景 | 决策 | 消费方式 | 备注 |
|------|------|------|------|
| `thermistor` | B 局部 | 实时 R (HUD/副标题/公式末值) 读 `maxValues.resistance` (引擎 NTC B 方程在目标温度求解, 与回退式逐字同式, 零漂移) | R-T 曲线/温度计/滑杆为示意图保留自算: 引擎 charts.x_t 采样域 [250,400]K 远窄于画面量程 [200,600]K 且峰值标记 T 可越域, 直取断线; 引擎 y_t (lnR–1/T, 仅 NTC 分支产出) 本画面不展示故不消费, 天然规避 PTC 分支 y_t 缺失 |
| `hall-effect` | B 局部 | V_H 表头/HUD 读数读 `maxValues.hallVoltageAbs_mV` (引擎 \|U_H\| 的 mV 幅值, 与回退式 \|Vh\|·1000 逐字同式, 零漂移) | 场景 carrierType 恒 'electron' → 带极性 hallVoltage_mV<0, 画面取幅值; 载流子偏转/上下表面 +/− 极性等示意保留 |
| `photoresistor` | **A 全量 (曲线) + B (读数)** | R-E 曲线整条读 `charts.x_t` (引擎对数采样、含温度修正 R_dark(T)=R_dark·exp(−0.02·(T−25))); 工作点 R 读 `maxValues.workResistance_Ohm` | **修旧渲染漏温度项双源**: T≠25℃ 时旧自算 R_dark·exp(−k·E) 偏离引擎; 阈值线按实际绘制域 log 重标定; 昼夜判定/灯光/滑杆示意保留; 无结果回退含同源 TEMP_COEFF |
| `strain-gauge` | B 局部 | ΔU 表/HUD 读 `maxValues.deltaUMV`, ΔR/R 读 `maxValues.deltaROverR` (引擎 ΔR/R=K·ε、全桥 ΔU=U_K·K·ε/4, 与回退式逐字同式, 零漂移) | ΔR=120Ω·ΔR/R 用标称阻值 (引擎无绝对 R 输出); ΔU-ε 曲线/形变示意保留: 引擎 charts.y_t 采样域 [−2000,2000]με 窄于画面 [−5000,5000] 且峰值可越域; 无结果回退同式 |

### 契约用例新增 (#63 × 8, 每场景 2 例)

| 场景 | 断言 |
|------|------|
| thermistor | `resistance`=1e4·exp(3950·(1/300−1/298.15))≈9094.5; `modeFlag`=0; x_t 在 T=300 (采样点) =resistance; 源码含 `mvTherm?.resistance ??` + `示意图` |
| hall-effect | `hallVoltageAbs_mV`=I·B/(n·q·t)·1e3 (q=CODATA e); `hallVoltage_mV`<0、abs=−signed; 源码含 `mvHall?.hallVoltageAbs_mV ??` + `示意` |
| photoresistor | T=25 `workResistance_Ohm`=1e6·exp(−0.2); T=75 =T25·e^−1 (温度修正、减半); x_t 覆盖 E=100 与 maxValues 同值 (2%); 源码含 `chartsOf(simulationResult, 'photoresistor')` + `mvPhoto?.workResistance_Ohm ??` + `reSeries?.points` |
| strain-gauge | `deltaROverR`=2.1e−3、`deltaUMV`=2.625mV; y_t 电桥曲线存在; 源码含 `mvStrain?.deltaROverR ??` + `mvStrain?.deltaUMV ??` + `示意` |

## M3 批次 3 迁移进展 (2026-10-07): 热学定律 (#64), 契约用例 +6

B-数值批次迁移第 3/5 批。逐场景逐量决策 (规则 A/B/C, 见 #62 + 十八次滚动口径更新: charts 走 `chartsOf`/`getChart`, 禁 `as unknown as Record`)。
热学引擎多为**平衡态标量** (`diagnostics.maxValues`)、本批画面未绘逐时曲线 → 迁移项均落 **B 局部** (面板读数读 maxValues, 过程/动画示意保留)。
豁免表 13 → **10** (迁 B 销名 3 项; 2 项判 C 留表并改写理由)。**audit B 类计数口径未动** (B-静态 36 / B-数值 30 / 去重 60)。

| 场景 | 决策 | 消费方式 | 备注 |
|------|------|------|------|
| `joule-electrical` | B 局部 | HUD P/Q/ΔT 读 `maxValues.powerW/workTotalJ/deltaT_K` (引擎 P=V²/R、W=P·t、ΔT=W/(M·c水), c水=4184 与引擎 C_WATER 同源, 与回退式逐字同式) | 电路/电阻发热曲线/箭头示意保留; 兼 B-静态∩B-数值重复项, 本批为唯一处理归属 (不两处各迁) |
| `adiabatic-compression` | B 局部 | HUD 终温 T2 读 `maxValues.T2_K` (引擎 gamma 在侧, T2=T1·r^(γ−1), 与回退式逐字同式) | 活塞压缩动画 (progress) 为示意保留; T0/r 为输入回显 (读 param) |
| `energy-transformation` | B 局部 | 有用/损耗读 `maxValues.Eout_J/Eloss_J` (引擎 Eout=Ein·η、Eloss=Ein−Eout, η=efficiency param, 与回退式逐字同式) | 能量柱高度 (输入/有用/损失比例) 与箭头示意保留; 兼 B-静态∩B-数值重复项 |

本批另有 2 项判 **C**（沿用阶段 C 第 5 批「可保留」清单，**不进迁移进展表 · 无契约用例**，豁免理由登记于 #61 豁免表 note）：
- heat-direction：热流方向为动画示意; Qdot=k·ΔT 取 arb 单位速率; 引擎 x_t/y_t 是 T–t 演化序列但本画面不绘该曲线 → 无对应可消费标量。
- perpetuum-mobile：卡诺效率 1−Tc/Th 与引擎逐字同式; 转轮为动画示意。

### 契约用例新增 (#64 × 6, 迁 B 的 3 景各 2 例)

| 场景 | 断言 |
|------|------|
| joule-electrical | `powerW`=14.4、`workTotalJ`=4320、`deltaT_K`=4320/2092≈2.065; x_t 末点=总功; 源码含 `mvJoule?.powerW ??` / `workTotalJ` / `deltaT_K` + `示意` |
| adiabatic-compression | `gamma`=1.4、`T2_K`=300·9^0.4≈722.5; x_t 在 r=9 处=T2; 源码含 `mvAdia?.T2_K ??` + `示意` |
| energy-transformation | `Eout_J`=85、`Eloss_J`=15、`eta`=0.85、Ein=Eout+Eloss; 源码含 `mvEnergy?.Eout_J ??` / `Eloss_J` + `示意` |

## M3 批次 4 迁移进展 (2026-10-08): 气体分子 / 静能 / 核 (#65), 契约用例 +8

B-数值批次迁移第 4/5 批。逐场景逐量决策 (规则 A/B/C, 见 #62 + 十八次滚动口径更新: charts 走 `chartsOf`/`getChart`, 禁 `as unknown as Record`)。
本批共同点: 引擎侧确有逐时/序列数据, 渲染层却在自算, 属漂移风险较高的一批 — 4 景全部落 **B 局部** (无 C)。
豁免表 10 → **6** (迁 B 销名 4 项)。**audit B 类计数口径未动** (B-静态 36 / B-数值 30 / 去重 60)。

| 场景 | 决策 | 消费方式 | 备注 |
|------|------|------|------|
| `gas-law` | B 局部 | 过程曲线整条读 `charts.x_t` (等温/等压 x=V(L)/y=p(kPa) 与画布同单位; 等容 x=T(K), 取画布 T 窗内点、V 恒 V0 成垂直线); 动点 P 由曲线插值 (`interpSeries`); R 读 `maxValues.R` | **收敛 R 双源（结构性）**: 旧渲染 `GAS_CONSTANT_R=8.314` 与引擎 `PHYSICS_CONSTANTS.R=8.314` 为两处独立定义、**数值同值无差**，现归一为引擎 `maxValues.R` 单一来源; 动画相位 sweep 为演示示意 (非引擎时间), 但曲线/动点/R 全部取自引擎; 无结果回退旧自算 |
| `liquid-mixing` | B 局部 | HUD Vmix/ΔV 读 `maxValues.finalVolume/deltaV` (经 `readEngineLiquidMix` helper) | **修真漂移**: 旧渲染 `V−0.04·min(Vw,Va)` 与引擎摩尔分数加权模型不一致 (默认 50/50mL 下旧值 98.0 vs 引擎 97.71); 量杯/分子示意保留 |
| `capacitor-charge` | B 局部 | τ 读 `maxValues.tau`; Uc(t) 由 `charts.Uc_t` 插值 (t 钳制到引擎域 [0, tMax], 充满后冻结渐近值); 充电视觉 ratio 由引擎 Uc/E 导出 | 充/放电非周期故用钳制 (非 mod); 电路符号为示意保留; 无结果回退旧自算 |
| `radioactive` | B 局部 | N-t 曲线整条读 `charts.x_t` (201 点@duration=tEnd, 与画布时域一致); 动点/读数 N(t) 由插值给出 | tNow 周期 sweep 为演示 (mod 回绕); 云室径迹为装饰示意保留 (引擎 trajectories 为抽象坐标, 与云室像素映射不同); B-静态∩B-数值重复项 `decay-statistics`/`fission-chain` 豁免未动 |

### 契约用例新增 (#65 × 8, 4 景各 2 例)

| 场景 | 断言 |
|------|------|
| gas-law | `finalPressurePa`=202600、`finalVolumeM3`=0.0112、`finalTemperatureK`=273.15、`R`=引擎真源值（教材口径 8.314）; x_t 101 点、首点 (6.72L, nRT/V); 源码含 `chartsOf(simulationResult, 'gas-law')` + `interpSeries(engCurve` + `mvGas?.R` + `示意` |
| liquid-mixing | `finalVolume`≈97.71 (独立摩尔分数复算)、`deltaV`、`contractionPercent` 自洽; 源码含 `readEngineLiquidMix(simulationResult)` + `finalVolume` + `示意` |
| capacitor-charge | `tau`=0.1、`tMax`=0.5; Uc_t 121 点、t=τ 处≈6.3212、末点≈9.9326; 源码含 `chartsOf(simulationResult, 'capacitor-charge')` + `interpSeries(ucSeries` + `mvCap?.tau` + `示意` |
| radioactive | `decayConstant`=ln2/10、t=10 处=500、t=0 处=1000、`finalAtoms`=31.25; 源码含 `chartsOf(simulationResult, 'radioactive-decay')` + `interpSeries(nSeries` + `示意` |

## M3 批次 5 迁移进展 (2026-10-08): 电路 + 测量仪器 (#66, 收口批), 契约用例 +8

B-数值批次迁移第 5/5 批, **M3 收口**。逐场景逐量决策 (规则 A/B/C, 见 #62 + 十八次滚动口径更新)。
本批 4 景全部落 **B 局部** (无 C) —— #66 立单时的“仪器类大概率落 C”猜想被证伪:
vernier-caliper / micrometer 引擎输出为真实读数计算 (主尺/对齐线/量化读数), 非占位。
豁免表 6 → **2** (迁 B 销名 4 项; 剩余 2 项为 heat-direction / perpetuum-mobile 两个带理由 C 保留,
表中已无「待迁」)。**audit B 类计数口径未动** (B-静态 36 / B-数值 30 / 去重 60)。

| 场景 | 决策 | 消费方式 | 备注 |
|------|------|------|------|
| `load-voltage` | B 局部 | 工作点 I/U 整组读 `maxValues.operatingCurrent/operatingVoltage`; R 标牌显示 U₀/I₀=R₀; 表针由引擎 U 驱动 | **修两真问题**: (1) 旧渲染 loadRMax 单位 kΩ 未换算 (10kΩ 当 10Ω 用); (2) 算术中点 vs 引擎几何平均 R₀=√(Rmin·Rmax)=100Ω; 回路示意保留 |
| `resistance-law` | B 局部 | HUD 电阻读 `maxValues.baseResistance` | **修真漂移**: 旧渲染铁档用 2.82e-8 (实为铝值) vs 引擎 RESISTIVITY.Fe=1.0e-7 (铁档旧画面偏小约 3.5 倍); 导线示意保留 |
| `vernier-caliper-tool` | B 局部 | 读数三量 (主尺/对齐线/读数) 整组读 `maxValues` (全组有效才采用, 否则整体回退) | 旧渲染 L 显示未量化的输入 size; 卡尺零位仍按物理输入定位 (读数为量化测量值); 刻度尺示意保留; 兼 B-静态∩B-数值重复项, 本批为唯一处理归属 |
| `micrometer-tool` | B 局部 | 读数三量 (a/n/reading) 整组读 `maxValues` (全组有效才采用, 否则整体回退) | 引擎 b 恒 0 (半毫米已折入 a 的 0.5 取整); 千分尺示意保留; 兼 B-静态∩B-数值重复项, 本批为唯一处理归属 |

### 契约用例新增 (#66 × 8, 4 景各 2 例)

| 场景 | 断言 |
|------|------|
| load-voltage | `operatingCurrent`=12/102、`operatingVoltage`=1200/102、拟合 E/r≈12/2; 源码含 `mvLV?.operatingCurrent` / `operatingVoltage` + `示意` |
| resistance-law | `resistivity`=1.68e-8、`baseResistance`≈0.021390、R-L 在 L=1 处=R₀; 源码含 `mvRes?.baseResistance` + `示意` |
| vernier-caliper-tool | `mainScaleMM`=23、`K`=8、`precision`=0.05、`reading`=23.4; 源码含 `mvVernier?.mainScaleMM` / `reading` + `示意` |
| micrometer-tool | `a`=5.5、`n`=25、`reading`=5.75; 源码含 `mvMicro?.a` / `reading` + `示意` |

### M3 收口记 (2026-10-08, #66)

- B-数值 30 场景逐量决策完成: 迁移 5 批共 **20 景** (批次 1: 5 / 批次 2: 4 / 批次 3: 3 / 批次 4: 4 / 批次 5: 4) +
  豁免 **2 景** (heat-direction / perpetuum-mobile, 带理由 C 保留) + 其余 8 景早先批次已迁/已覆盖
  (以「已迁场景 → 契约覆盖对照」差集守卫为准, 7 项例外不变)。
- 豁免表 22 → **2**, 无「待迁」残留。B 类计数口径未动 (B-静态 36 / B-数值 30 / 去重 60)。
- 本文件「迁移建议」第 4 条与 `docs/plan.md` B3 段的「B 类仪器场景保留自算」旧口径已按实况改写 (见下)。

## 审计副产物:模型层方向 bug 修复 (2026-08-02)

覆盖审计(1c)为最后 2 个零覆盖模型补测试时,新测试抓出 1 个**真实物理 bug**:

| 模型 | bug | 修复 |
|------|-----|------|
| `uniform-magnetic-field` | 洛伦兹力方向反了:q>0, Bz>0, v=(1,0) 时物理 F=qv×B=(0,−qBz) 应向下弯(圆心 (0,−R),顺时针),原实现圆心 (0,+R)、逆时针旋转 | `perpX/Y` 取反 + 旋转角 `-sign·ωt` (`uniform-magnetic-field.ts:64-79`) |

- 该场景 `magnetic-field` 渲染层只画 ⊗ 符号网格(无粒子/轨迹/图表),画面不受影响,但引擎轨迹与 HUD 数值此前是错的
- 新增 20 个断言测试(`uniform-magnetic-field.test.ts` 10 个 + `uniform-circular-motion.test.ts` 10 个),core 测试数 861 → 881
- 教训:渲染层"自算示意图"反而掩盖了引擎层错误;补测试时断言要先推导物理而非抄模型行为

## 阶段 D:3D 场景切换稳定性 (2026-08-02)

Playwright 实测 123 场景发现 **43 个场景**报 `updateEquipment failed: Cannot read properties of undefined`
(此前交接文档预估"3 个 CRASH",实际范围更大)。根因不是 rig 实现 bug,而是**场景切换竞态**:

- `<LazyEquipmentStage key={currentScene} rig={rig} />` 中,场景切换时 `key` 先变、`rig` state 后更新
- 中间 commit 用**上一场景的 rig** 挂载新 key 的 EquipmentStage(buildEquipment 正确,handles 是旧场景的)
- 随后 `setRig(新rig)` 更新,key 未变 → 组件不重挂 → updateEquipment effect 用**新 rig + 旧 handles** → 崩
- 首次切换不崩(rig 未缓存时中间有 spinner 空窗),chunk 缓存后必现 → 表现为间歇性

修复(`ProjectileScene.tsx`):
- rig 改为**按场景 ID 缓存**(`rigCacheRef`),渲染条件加 `rigReady` 校验:挂载时 rig 必属当前场景
- 移除"旧 rig 先挂载"的中间态,错配路径被彻底关闭

回归保护:
- `tests/rendering/rigs-build.test.ts`:124 → 126(共享 rig 交叉参数 + 空/极端参数契约)
- `tests/rendering/equipment-stage.test.tsx`(新增 5 例):EquipmentStage 挂载/参数/场景切换行为,
  断言 remount 后 updateEquipment 必须消费本 rig 自己的 handles(引用相等)
- `scripts/verify-3d-smoke.cjs`(新增):14 个代表性场景 × 2 轮切换冒烟,实测通过

测试数:core 923 / viz 545 / total 1468

## 阶段 D 续:视觉与交互打磨 (D4, 2026-08-02)

1. **视角预设按钮**(EquipmentStage 新增):默认/侧视/俯视/正视四档,右上角玻璃拟态按钮组,
   相对初始注视点偏移切换相机(侧视 +x / 俯视 +y / 正视 +z),点"默认"恢复初始视角。
   浏览器实测:4 档切换零 console error,active 高亮正确。
2. **阴影调优**(primitives.ts):DirectionalLight shadow mapSize 2048 → 4096,
   PCFShadowMap + radius=3/bias=-0.0005 缓解硬边锯齿;VSMShadowMap 有 light bleeding 风险,不采用。
3. **视觉一致性审查结论**:48 个 rig 的 worldScale 全部统一 **0.16**(实测无例外),
   环境(createEnvironment 地面/网格/光照)为全局共享单实现 → 视觉规范已天然统一,无需逐 rig 改造。

## 阶段 E-1:渲染性能优化 (2026-08-02)

1. **轨迹绘制批处理**(CanvasRenderer):`drawTrajectory` 增加可选 `endIndex`;
   ≥60 点的大轨迹按 alpha/线宽分 **8 档**,每档一条 path 一次 stroke(原每段一次
   beginPath/stroke,2D/3D 同构);小轨迹(<60 点)保持逐段,视觉精细度优先。
2. **每帧零分配轨迹**(SimulationCanvas):`countPastPoints` 二分 upper_bound 求已播放点数,
   以 `endIndex` 传给 drawTrajectory —— 消除每帧 `filter+map` 两个数组分配;
   `allPositions` 按 points 引用缓存(仅新仿真结果时重建)。
3. **机械波粒子自适应**(mechanicalWaveScenes):粒子数 = 画布宽/11px(24~140),小画布不再浪费
   绘制调用;每帧仅对 9 个 tracked 质点各取一次 `getFrame`(O(9) 次二分),粒子位移用
   单调游标在线性插值(摊销 O(1)/粒子) —— 替代原每粒子 1~2 次 getFrame 二分 + 对象分配。
4. **扩散场景**(molecularKineticScenes):粒子数按区域面积自适应(700px²/粒子,cap 200);
   颜色改为 16 级预生成阶梯缓存(原每帧每粒子构造 `rgb(...)` 字符串)。
5. **布朗轨迹**(molecularKineticScenes):80 段逐段 stroke → 按 alpha/线宽分 8 档合并 stroke。
6. 验证:viz 全量 545 通过、tsc/lint/prettier 干净;E-1 冒烟
   (scripts/verify-e1-render-smoke.cjs:抛体/自由落体/机械波/扩散/布朗,含播放)零错误;
   3D 冒烟(verify-3d-smoke.cjs 14 场景 × 2 轮)零错误。

## 阶段 E-4:OCR 多题分离与结构化 (2026-08-02)

1. **后端多题化**(server/ocr-proxy.ts):Prompt 改为返回 `{"problems":[{...}]}` 数组结构,
   每题含 index(1 起递增)/type(single-choice|multiple-choice|fill-blank|essay)/
   options/answer/given/formulas;max_tokens 2000 → 3000。
2. **归一化纯函数**(server/ocr-utils.ts 新增):stripJsonFence(剥围栏)+
   normalizeRecognizeResult(兼容 `{problems:[...]}` / 单题对象 / 数组三形态,
   字段类型校验、非法项过滤、题号补齐);解析失败返回 502「未识别到有效题目」。
3. **前端多题导航**(OCRPanel):题号按钮组(active 高亮)逐题切换、题型中文标签、
   公式展示;「加载仿真」作用于当前题;场景模板映射与数值参数映射抽为
   src/components/ocr/ocrUtils.ts 纯函数(resolveScene / buildSceneParams / inferProblemTypeLabel)。
4. **入口修复**:OCRPanel 此前是孤儿组件(README 声称顶栏有入口但从未挂载),
   已挂载到 App.tsx 顶栏;后端健康检查从挂载时改为面板打开时,避免页面加载噪音。
5. **测试**:server/ocr-utils.test.ts(12 例,多题/兼容/过滤/题号)+
   tests/ocr/ocrUtils.test.ts(10 例,场景解析/参数映射/题型标签);
   冒烟 scripts/verify-ocr-mount.cjs(入口存在→打开→状态显示→关闭,零错误;
   favicon 404 与 3001 未启动噪音按预期过滤)。
6. 测试数:core 1039 / viz 1207 / total 2246 (2026-09-28 实测, 以 README 顶部 `<!-- test-count -->` 标记为单一真源)。

## 阶段 E-5:实验导学 (2026-08-02)

1. **数据层**(src/scenes/guidance.ts):`SceneGuidance{sceneId, goal, steps[]}` 结构;
   12 个核心场景(抛体/自由落体/匀变速/斜面/碰撞/弹簧/电场/磁场/复合场/单摆/机械波/扩散/光电)手写精编步骤,
   每步含 操作/观察/paramFocus(关联参数);其余场景 `buildFallback` 按场景名与参数自动生成 4 步通用引导。
2. **约束自检**:测试强制 paramFocus 必须存在于场景 parameters(本次修正了 electric-field 无 v0、
   em-combined 为 Ex、mechanical-wave 为 waveMode、photoelectric 为 W0/nuMin 等参数名偏差)。
3. **UI**(GuidancePanel.tsx):顶栏「📖 导学」入口;面板含实验目标、进度条、步骤卡(操作/观察/参数 chips)、
   上一步/下一步/重新开始;切换场景自动回到第 1 步。
4. **关键坑**:GuidancePanel 最初 fixed 定位在 .top-bar(带 backdrop-filter)内被当作 containing block,
   "下一步"按钮被舞台视图按钮拦截 — 改用 `createPortal(..., document.body)` 渲染遮罩解决。
5. **测试与冒烟**:guidance.test.ts 8 例;verify-guidance-smoke.cjs 覆盖精编推进/回退/关闭、
   切「直流电路」回退场景(4 步 + goal 含场景名)。
6. 测试数:core 923 / viz 575 / total 1498。

## 阶段 E-6:数据导出 CSV (2026-08-02)

1. **纯函数导出**(src/utils/exportCsv.ts):
   - `trajectoriesToCsv`:多物体轨迹合并列(time + body1 x/y/vx/vy + body2 ...),行数取最长轨迹,缺帧留空;数字截断 6 位小数,非有限值转空串。
   - `chartsToCsv`:遍历 charts,仅 ChartSeries(有 points)生成块,ForceDiagram 自动跳过;块格式 `# 键 — yLabel (yUnit)` + header + 数据行;块间空行分隔。
   - `downloadCsv`:Blob 加 UTF-8 BOM(`\uFEFF`),Excel 直接打开不乱码。
2. **UI**(ExportDataButton.tsx):阶段栏「导出数据」下拉菜单,三项(轨迹 CSV / 图表 CSV / 全部 CSV);无仿真结果时按钮 disabled。
3. **挂载**:ProjectileScene stage-actions 区域。
4. **测试**:exportCsv.test.ts 13 例覆盖格式化/转义/多物体/缺帧/图表块/ForceDiagram 跳过/下载流程。
5. 测试数:core 923 / viz 588 / total 1511。

## 已迁场景 → 契约覆盖对照 (2026-09-28 核定, 2026-09-29 #35 增补至 7 项例外)

覆盖清单**以 `visualization/tests/accuracy/single-source-contract.test.ts` 各 it 首段的 sceneId 为准**(每条用例自述场景, 注释不复制清单以免二次过时)。本节只登记两侧的**例外与复核方法**:

- **豁免 (既定不需契约)**:`transmission-belt` — 引擎仅输出静态关系 charts、无逐时轨迹, 转轮动画属渲染层合理示意图(见第 2 批迁移表"不迁移 (B 类语义)")。
- **豁免 (装饰动画, 无数值迁移)**:`decay-statistics`、`fission-chain` — 第 8 批逐量决策为纯装饰豁免 (采样进度条/级联点亮时序), 定量部分 (直方图/高斯拟合、每代中子数) 早先批次已读引擎, 本批无新增引擎消费故不补契约。
- **误入项**:`uniform-magnetic-field` 见于"审计副产物: 模型层方向 bug 修复"表, 不属迁移进展表, 不计入对照。
- **契约侧多出项**:`newton-second-law`、`bohr-orbit`、`bohr` 有契约用例但不在迁移进展表(补迁/部分迁移场景, 以用例为准; `bohr` 系 #31 加用例时漏登记, #35 补上)。

复核方法(两集合差集应**恰为本节登记的 7 项例外**, 多出任何一项即为覆盖缺口):

```bash
# 迁移进展表中的场景
grep -oE '^\| `[a-z0-9-]+`' docs/rendering-physics-audit.md | grep -oE '`[a-z0-9-]+`' | tr -d '`' | sort -u
# 契约已覆盖的场景
grep -oE "scene\('[a-z0-9-]+'\)" visualization/tests/accuracy/single-source-contract.test.ts | grep -oE "'[a-z0-9-]+'" | tr -d "'" | sort -u
```

**新增迁移场景时, 同步在契约文件补 ≥1 用例**(引擎端独立公式复算 + 渲染消费端源码契约), 否则回退自算无人拦截。

> **机器守卫 (#61)**: 上述手工 grep 差集已固化为 `visualization/tests/accuracy/single-source-coverage.test.ts`
> **差集守卫**(对称差 ≠ 7 项例外即失败, 例外清单以该测试内 `EXCEPTIONS` 常量登记, 与本节互链);
> 同文件的**消费守卫**登记了 B-数值自算场景「draw 函数体未消费引擎结果」豁免表(首版 22 项, 待迁),
> 供 #62–#66 迁移逐项销名、防回退自算。手工命令保留作备用口径。

---

## #55 步骤2: B 类场景常量/单位核对记录 (2026-10-01 · agent qoder-20261001T163330Z)

> 对应 B3「B 类仪器场景保留自算, 仅核对常量与单位一致」。本表逐项核对 61 个 B 类 sceneId 的
> **场景 UI 单位**(`parameters[].unit`) → **`buildProblem` 换算** → **引擎侧值/`ParameterSpec.unit`** 三者是否自洽。
>
> **方法(可复现)**:一次性脚本 `tsx` 导入 `getAllScenes()` + 引擎 `getModel()`,对每个 B 类场景以
> 默认参数调用 `buildProblem(defaults)` 探针,直接读出**引擎侧实际数值**(换算已生效),与场景 UI
> 单位/默认值逐项比对;`ParameterSpec.unit` 同名参数自动比对单位串。非正则解析,数据来自运行时对象。
>
> **结论**:60 个真实 sceneId 的**单位换算数值全部正确**(含 kPa→Pa、L→m³、mm→m、μm/μF→m/F、
> cP→Pa·s、GPa→Pa、×10ⁿ 标度电荷/速度/质量、指数→Hz、kΩ→Ω 等),无漏换算/数量级错误。
> 3 项**非物理数值**问题见文末「核对发现」, 已各自另立 issue #58/#59/#60(本 issue 内不改数值)。

### 核对表

图例:`换算✓`=场景 UI 单位经 buildProblem 正确换算为引擎单位(列出引擎侧实读值);
`同单位`=UI 与引擎同单位、无换算;`F1/F2/F3`=见「核对发现」。

| sceneId | 换算/单位核对 | 结论 |
|---|---|---|
| bohr | series/maxN 无量纲; seriesB→'Balmer' | 一致 |
| center-of-gravity | vertices m(引擎), shapeType 无量纲 | 一致 |
| force-composition | f1/f2 N、angleDeg ° 同单位 | 一致 |
| cavendish | m1/m2 kg、distance/mirrorDist m、torsionConst N·m/rad 同单位; armLength=1 m 硬编码 | 一致 |
| circuit | emf V、r/r1/r2/r3 Ω; internalResistance/resistance 仅改名值不变 | 一致 |
| resistance-law | length m、diameter mm 同单位; 引擎内 d/1000 mm→m; ρ Cu1.68e-8/Fe1.0e-7/Nichrome1.1e-6 ✓ | 一致 |
| load-voltage | emf V、internalResistance Ω; loadRange[loadRMin Ω, loadRMax kΩ→**10000 Ω**] | 换算✓ |
| multimeter-tool | mode/range/testValue 无量纲(选档示数) | 一致 |
| vernier-caliper-tool | objectSize mm 同单位 | 一致 |
| micrometer-tool | thickness mm 同单位 | 一致 |
| bulb-vi | emf V、r/R_bulb Ω(→circuit 改名) | 一致 |
| parallel-plate-capacitor | area m²、epsilonR 无量纲; **distance 1 mm→0.001 m**(×1e-3) | 换算✓ |
| coulomb-force-explore | q1/q2 μC、distance cm 同单位(引擎亦 μC/cm) | 一致 |
| electroscope | charge μC、foilLength cm、foilMass g 同单位 | 一致 |
| electrostatic-induction | chargeC μC、separation/distanceAC cm 同单位 | 一致 |
| electrostatic-shielding | externalField V/m、cavityCharge μC 同单位 | 一致 |
| faraday-cup | totalCharge μC、probe 无量纲 | 一致 |
| efield-lines | q/dipoleCharge nC、plateVoltage V(引擎 field-lines 无 ParameterSpec 冲突) | 一致 |
| em-spectrum | **freqMinExp=1→10 Hz、freqMaxExp=16→1e16 Hz**(10^exp) | 换算✓ |
| magnetic-force | B T、I A、L m、theta °; **q 1.6×10⁻¹⁹→1.6e-19 C、v 1×10⁶→1e6 m/s、mass 9.1×10⁻³¹→9.1e-31 kg** | 换算✓ |
| ampere-force | B T、I A、L m、angle ° 同单位 | 一致 |
| current-magnetic | current A、turns/radius 无量纲/同单位 | 一致 |
| molecular-force | **epsilon 1×10⁻²¹→1e-21 J、sigma 0.34 nm→3.4e-10 m** | 换算✓ |
| oil-film | oilConcentration、drops/mL、filmArea cm² 同单位; drops=1 硬编码 | 一致 |
| cosmic-ray | altitude m 同单位 | 一致 |
| neutron-discovery | alphaEnergy MeV、targetMass u 同单位 | 一致 |
| wetting | medium/surface 无量纲枚举→liquidMode/surfaceMode | 一致 |
| joule-electrical | voltage V、resistance Ω、time s、waterMass kg 同单位 | 一致 |
| energy-transformation | inputEnergy J、efficiency 无量纲 同单位 | 一致 |
| double-slit | **注册表无此 sceneId**;真实「双缝干涉」= `interference`(见 F1) | **F1→#59 已修** |
| single-slit | slitWidth mm、wavelength nm、screenDist m 同单位 | 一致 |
| thin-film | thickness/wavelength nm 同单位; incAngle °→incidentAngleDeg 'deg'(F2); substrateIndex | 一致 |
| refraction | n1/n2 无量纲; angle °→incidentAngleDeg(改名值不变) | 一致 |
| total-internal-reflection | 同 refraction(n1/n2/°), mode 无量纲 | 一致 |
| black-body | temperature K 同单位 | 一致 |
| electron-diffraction | accVoltage V 同单位; crystalLattice=0.213 nm 硬编码(量级合理) | 一致 |
| micro-deformation | pressure N、laserDist/mirrorDist m; **youngModulus 10 GPa→1e10 Pa**(×1e9); thickness/tableLength 引擎内 | 换算✓ |
| diffraction-grating | wavelength nm、orderMax/slitCount 无量纲; **gratingConstant/slitWidth 'um' vs 'μm'**(F2,值不换算,μm 原生) | 一致 |
| polarization-malus | initIntensity/nPolarizers 无量纲; angles °→polarizerAngles 'deg'(F2) | 一致 |
| interference | wavelengthNm nm、slitSeparationMm mm、screenDistanceM m(名称内嵌单位=场景同单位) | 一致 |
| doppler-effect | soundSpeed/sourceSpeed m/s、sourceFreq Hz 同单位; directionAngle °→'deg'(F2) | 一致 |
| photoelectric | workFunction eV、freqMin/MaxTHz THz(改名值不变, 单位内嵌) | 一致 |
| hall-effect | current A、magneticField T、chargeDensity m⁻³、thickness m 同单位 | 一致 |
| thermistor | temperature/BValue K、R0 Ω 同单位; B=3950 K、T0=298.15 K 引擎内 ✓ | 一致 |
| photoresistor | darkResistance Ohm、sensitivity 1/lx、lightIntensity lx 同单位; temperature °C→temperatureCelsius(值不变) | 一致 |
| strain-gauge | strain με、gaugeFactor 无量纲、bridgeVoltage V 同单位 | 一致 |
| gas-law | n mol→moles、T0 K; **p0 101.3 kPa→101300 Pa**(×1e3)、**V0 22.4 L→0.0224 m³**(/1e3) | 换算✓ |
| capacitor-charge | resistance Ω、emf V; **capacitance 100 μF→1e-4 F**(×1e-6) | 换算✓ |
| radioactive | N0 个→initialAtoms、halfLife/tEnd s(→duration) 同单位 | 一致 |
| decay-statistics | meanCount/nTrials 无量纲 | 一致 |
| alpha-scattering | alphaEnergy MeV、targetZ 无量纲; foilThickness=1e-6 m 硬编码(量级合理) | 一致 |
| fission-chain | multiplicationFactor/generations 无量纲 | 一致 |
| heat-transfer | ambientTemp/initialTemp K、time s; materialType='copper'(引擎) | 一致 |
| diffusion | temperature K、particleCount 无量纲; gridSize=1e-6 m 硬编码 | 一致 |
| brownian-motion | liquidTemp K、duration s; **particleRadius 1 μm→1e-6 m**、**fluidViscosity 1 cP→0.001 Pa·s**(×1e-3) | 换算✓ |
| melting-curve | meltingPoint °C、heatingRate °C/min、duration min(→timeConfig 1200 s ×60) ✓; latentHeat=334 J/g（冰，即 334 kJ/kg）✓ | 换算✓ |
| surface-tension | sliderLength **4 cm→0.04 m**、temperature °C 换算✓; **但 σ_水取值三方不一致 + 渲染自算**(见 F3) | **F3** |
| liquid-mixing | volumeWater/Alcohol mL 同单位 | 一致 |
| perpetuum-mobile | hotTemp/coldTemp K 同单位 | 一致 |
| heat-direction | hotTemp/coldTemp K、thermalConductivity W/(m·K) 同单位 | 一致 |
| adiabatic-compression | initialTemp K、compressionRatio 无量纲(+gamma=1.4 双原子) | 一致 |

### 核对发现(均另立 issue #58/#59/#60, 本 issue 内不改物理数值)

- **F1 · `double-slit` 为幻影 sceneId（✅ #59 已修）**:B-静态清单登记的 `double-slit` 在 `visualization/src` 中**无对应 `id:'double-slit'` 场景**;真实「双缝干涉」场景 id 为 `interference`(已列于 B-数值)。故 B 类「61 个唯一场景」实际含 1 个不存在的 id(真实唯一 sceneId = 60),且 `doubleSlitIntensity` 仅是 `rendering/constants.ts` 的绘图辅助函数名。→ 建议修正 B-静态清单(以 `interference` 计/去重)与并集计数口径（→ issue #59）。**#59 已执行**：从 B-静态清单移除 `double-slit`，B-静态 37→36、并集 61→60，分类统计表与去重说明同步。
- **F2 · 引擎 `ParameterSpec.unit` 记号 split(可自动化模式)**:引擎侧角度单位串存在 `'deg'`(13 处:polarization/doppler/hologram/wetting/single-slit/water-diffraction/double-pendulum/thin-film)与 `'°'`(17 处)并存;长度单位 `'um'`(diffraction-grating/hologram)与 `'μm'` 并存。场景侧统一用 `'°'`/`'μm'`。**纯 UI 记号差异,无数值/换算影响**(同为度 / 同为微米、buildProblem 不换算)。因属可正则检出的模式 → 记为潜在门禁候选,是否收口交规划者判定（→ issue #60）。
- **F3 · surface-tension σ_水三方取值不一致 + headline 值自算(单源缺口)**:① `rendering/constants.ts` 单一真源 `SIGMA_WATER_20C=0.0728`(IAPWS,仅 `renderers.test.ts` L3 断言使用),② 引擎 `surface-tension.ts` 硬编码 `sigma0=0.072`,③ 渲染 `drawSurfaceTensionScene` 亦硬编码 `sigma0=0.072` **并自算 `F=2σ(L/100)` 展示 headline σ/F,未消费引擎 `forceCurve` charts**(仅底部 σ-T 曲线读 `charts.y_t`)。②=③(0.072)但≠①(0.0728),三者约 1% 偏差;温度模型亦不同(②加法 β=1.5e-4 vs ③①乘法 −0.002·σ₀)。`drawCapillaryScene` 亦硬编码 0.072 复现同模式。→ 属常量取值不一致 + 有引擎数据却自算,违单源约定（→ issue #58）。

## 3D 风格统一复核 (2026-10-15): 外科式收口 — 123 场景

一次性脚本 `.scratch/scan-3d-unified.mjs` 对 `SCENE_TO_MODULE` 全 123 sceneId 静态扫描 8 面红旗(R1–R8), 结论与本审计 **阶段 D 第 493-494 行**一致: **视觉统一到 projectile 基准在仓库口径中已基本达成**, 多数红旗为**有意为之且被测试锁死的场景差异**, 不追求字面"空集"。

- **实际修复(2 处真正 R3 缺口, commit `1b28b29`)**: `springRig`(弹簧自由端每帧接振子球心 X) + `newtonSecondLawRig`(细线随小车缩短、砝码随悬挂段下降, 补 onAnimate)。clean 12→14。门禁全绿: rigs-build 137/137、accuracy+workbench 942/942、precheck exit 0(11 层 PASS)。
- **R1/R6 豁免(归一化正确, 改动即回归)**: orbital/moon-earth(`2.0/rOrbit` 归一化, `rigs-build.test.ts` L115-125 硬断言 `|p.x|<10`)、vertical-circle(1 世界单位=1 米贴合圆环)、newton-tube(竖直管归一化)。
- **R2 豁免(无地面接触语义)**: orbital/moon-earth、simple-pendulum(悬空, 已显式 false)、vertical-circle/centrifugal/circular-motion(环轨球在 pivot 高度)、三类测量工具(无落体球)。
- **R3 豁免(静态/参数驱动, 无需每帧接 ballPos)**: 场向箭头(electric-field/efield-lines/current-magnetic/hall-effect)、hooke-law(F=kx 静态)、force-composition(结点固定)、uniform-accelerated(静态参考线)。
- **R4 整体豁免(99)**: em/modern/optics/induction 抽象场景无 `equipment/` 实物对应物(场线/粒子/能级/波形/黑体谱/分子/传感器), 裸几何合理。
- **R5**: resistance-law 缺标牌 → 可读性增强项(非硬约束), 后续可选。
- **R7**: cavendish 软命中 — `onAnimate` 用 `ctx.time` 算悬丝扭转装饰包络(扭秤无 trajectory), 非引擎自算, 不违单源; 豁免。
- **浏览器实测覆盖(一次性 headless harness, 非门禁)**: 遍历教材目录去重 123 个 sceneId, 逐景判 `canvas.getContext('webgl2')` — **123/123 均为 3D 首帧, 0 CRASH / 0 ERROR**(主扫 107 + 折叠侧栏滚动不可达的 16 景补测)。产物 `.scratch/unify-3d/browser-coverage{,-rest}.json`(gitignored)。
- **未 push 之前**: 本轮 2 处 rig 修复 + 本审计段已 push 至 main。
- **M9 课堂核心场景坐标纠错 — #157 `uniform-accelerated` 竖直运动修复 (2026-10-25)**: 补齐初始高度参数 `height` (m, 默认 20, 范围 1–200, 步长 1) 并写入 `buildProblem` 初始 `y`；显示名统一为「竖直运动（自由落体/上抛）」。`verticalMotionRig` 的释放点 (`getOrigin` / `launcherBase` / `releaseLabel`)、高度标尺 (`heightRuler`)、最高点 (`apexMarker` / `apexLabel`) 与球/残影/轨迹统一采用 `BALL_RADIUS + y * WORLD_SCALE` 真实物理映射，严格区分相对上升高度 $\Delta h = v_{0y}^2/(2g)$ ($v_{0y}>0$) 与绝对最高点高度 $H_{\max} = h_0 + \Delta h$，$v_{0y} \le 0$ 不再出现虚增最高点或负上升时间；同步课堂教案与导学说明。
- **M9 — #158 `inclined-plane` 板面接触与全程支撑 (2026-10-25)**：`inclineRig` 将引擎笛卡尔 XY 仅等比缩放/平移，再沿法向偏移半板厚与球半径，不再对 x 二次投影。面板 build/update 共用几何，长度覆盖真实完整采样的有向沿面范围（含负位移），移除无碰撞语义的红挡板及地面夹高。`EquipmentStage` 仅透传本次引擎结果上下文，a 标牌读取引擎加速度（静止为 0）。真实生产浏览器默认板长 4.128 world，主球到板上表面距离 0.1800000009 world；完整 Float32 轨迹距离范围 0.1799998733–0.1800001282，t0→3 切向位移 3.528 world。回归覆盖 5°/30°/85°、build/update/变角、静止、减速与有向负位移；初始/中段/末段截图：`docs/screenshots/issue-158-t{0,1.5,3}.png`。
- **M9 — #157 首次退回后的几何与标牌收口 (2026-10-25)**：侧臂/实体圆柱退至 z=-0.6，实际球道最小净空约 0.12 world；接料垫嵌入地面，使实际顶面 y≈0（Float32 误差 -2.24e-10），与既定球底、主轨迹及残影接触面一致。局部多行标牌按真实字宽分配纹理，近重合的释放/最高点读数共用一牌；纹理尺寸变化时替换 CanvasTexture 并释放旧 GPU 资源，避免参数变化后 GPU 仍采旧字。同尺寸只更新纹理。移除为测试添加的 userData 文本回显与文案/默认值断言；新增真实实体净空和实际垫面距离红绿回归。生产浏览器 32 组高度/初速/重力参数的真实字形与像素边界均不裁切；默认与变参后直接读回 GPU 字形 alpha，与实际 canvas 不同像素数为 0。截图及边界纹理：`docs/screenshots/issue-157-*.png`。引擎、主球/轨迹/残影的既定高度映射不变。

> 完整例外论证见会话产物 `.scratch/unify-3d/FINAL.md`(gitignored, 不入库)。

### 真实浏览器复审：3D 示意与量纲边界

- 力合成的扫描结果以力向量和夹角存入兼容轨迹字段，保留既有交互式 F–θ 图和自绘矢量，不显示伪质点状态。卡文迪许扭秤与月地检验同样只展示原始物理量；月地 3D 采用标明未按比例的静态地月方向示意，数值取 `diagnostics.maxValues`，不复用近地卫星轨道。
- α 散射模型的示意径迹坐标为 fm，速度没有实际计算。3D 按统一示意比例绘制全部引擎径迹与粒子，不叠加假定的折线；数据抽屉显示引擎散射角统计和 fm 坐标，不以米或米/秒解释其兼容字段。
- 伽利略实验的可见水平面长度覆盖引擎实际行程，自动取景同时纳入可见器材和真实轨迹；不通过修改仿真数据缩短画面。多普勒读数分行且保持字高；原始模型图表遇到引擎定义的非有限断点时分段绘制，不跨越无定义区间。

### 窄屏板书复审：独立文字带与可滚动装置

- 对手机真实截图中标题/HUD 重叠、底部文字被裁的板书（竖直运动、碰撞、三类带电粒子场景、机械波、卫星轨道、胡克定律、伽利略斜面、牛顿第一/第二定律、牛顿管、反应时间、打点计时、惯性和超失重），保留原有物理读数与回退口径；窄屏将标题、实时读数和说明分带排版，实际字宽决定换行，示意图只占剩余空间。宽屏保持原布局。
- LC 电磁振荡、机械能守恒和电阻定律的多组件/并列图表采用已有的宽板书横向滚动布局；不缩小字号，不隐藏公式。
- 普通矮屏将单摆/抛体实时读数停靠到舞台外，避免覆盖器材和真实轨迹；原超矮横屏单摆口径保留。光电标题与工具栏间距经实际小屏复核。

### 3D 器材长读数独立呈现

水波衍射、全息、自感、扩散、布朗、油膜、表面张力、液晶、电功热、热传递、热力学方向性、电子衍射已通过实际窄屏截图确认长标牌投影过小或越界。
独立读数区只读取对应 rig 现有 Sprite 的 userData.text，隐藏重复的 3D 标牌，不改变数据单位、数值或引擎逻辑。
旧有单摆/抛体专用浮层与非目标场景不受影响。

## WP02 物理正确性与数据真源 (2026-12-28)

以 WP01 全量浏览器审计 (`audit-wp01`) 为输入复核并修复 6 处「画面数值与引擎不一致」的严重项，同时把刻度域与时间轴口径收敛为可复用契约。

- **力的合成 `force-composition`**：引擎伪轨迹固定从 0° 起扫，默认帧画共线分力 (7 N)，HUD/公式却按参数 θ₀=90° 标注，同帧并列 `cos90°` 与 `F=7.000 N`。改为伪轨迹时间轴锚定 θ₀ 并折返扫过 0°~180°；F-θ 曲线按 0°→180° 独立采样；2D 公式/HUD/信息条一律读引擎当前扫描角。回归：`physics-core/tests/unit/force-composition.test.ts`（首帧=θ₀、逐点余弦定理、折返闭合）。
- **热敏电阻 `thermistor` / 光敏电阻 `photoresistor`**：`drawMiniChart` 先按线性量程加 12% 余量使 yMin<0，`logY` 判定失败后**静默退化**为线性轴，出现负电阻刻度。新增 `miniChartDomain`：对数轴在对数空间留余量并保证 yMin>0；纵轴按整十进位补刻度。回归：`visualization/tests/rendering/mini-chart-log-axis.test.ts`。
- **光控开关 `light-control-switch`**：曲线用（退化后的）线性域绘制，临界照度虚线另按 log 域单独换算，两坐标系错开约 28.8 px。叠加线复用 `miniChartDomain`/`miniChartY`，与曲线共用同一份域。回归：`visualization/tests/rendering/physics-data-truth.test.ts`。
- **小灯泡伏安特性 `bulb-vi`**：纵轴量程取短路电流 E/r=12 A，而曲线峰值 <1 A，曲线被压在图底约 8% 高；两轴无数值刻度。量程改取数据上限；补网格与两轴数值刻度；负载线按图框裁剪；工作点改分段线性求根并画投影线。
- **声音波形 `sound-waveform`**：行波快照用 `vPx = ω/k = v` (m/s) 当 px/s，每像素恰好跨一个周期，波形被采样成恒定相位恒为直线。引入 `PX_PER_METER = 40` 与 λ 标注同口径；横轴明示「距离 x（演示比例 1 m = 40 px）」。实测振幅由 0.5 px 恢复到 40.5 px。
- **卡文迪什扭秤测 G `cavendish`**：参数 `step: 0` 使原生 range 退化为整数步进并把默认 1e-4 夹到 min=1e-10，滑块拖不动。`SceneParameter` 增 `scale: 'log'`（`NumberField` 支持对数滑块），但生产参数保持 DOM 物理值与 Schema 一致：`k` 改为 `step=1e-7`、量程 `1e-6..1e-3`，滑块行程 10% 处即默认值且拖动有效。回归：`visualization/tests/unit/scene-parameter-contract.test.ts`（全 123 场景 step 合法、量程与默认值合规）。

时间轴口径同时写入数据面：`PlaybackPlan` 增 `axisKind`（physical / demonstration / none）与 `axisNote`，播放条显式标注「物理时间轴 · 引擎求解时长」或「教学演示时间 · 非物理时刻」，明确水波/全息等演示轴与卫星轨道 7200 s 物理轴的区别，不改动任何物理量。

## WP02–WP03 第二增量 (2026-12-28)

在既有 6 项修复与统一时间轴之上补缺口，重点是把「坐标 / 采样 / 能力」三件事收敛到公共契约，并排查同类问题。

- **公共图表坐标系统**：仓库原有 3 份 `drawMiniChart`（`renderingUtils`、`chapter2Scenes`、`emEquipmentScenes`）与多处调用方自算的 `(v-min)/(max-min)`。新增 `rendering/chartAxes.ts` 的 `AxisScale`（线性/对数、`position`/`valueAt` 双向映射、刻度、退化与非法域）与 `ChartFrame`（`px/py/xAt/yAt`）；`drawMiniChart` 返回该帧，阈值线/工作点/尖峰通过 `marks`/`points` 共用同一投影。对数轴仅在数据全为正时启用，否则 `degraded` 并在画面标注「对数轴不可用」。回归：`visualization/tests/rendering/chart-axes.test.ts`（含光控阈值线落在曲线上的黑盒断言）。
- **声音波形采样**：固定 500 点在 f=5000 Hz、duration=0.5 s 时采样率仅 1 kHz，输出混叠假波形。引擎改按最高有效频率（复合音取 3f）× 每周期 16 点取采样数（上限 20000），达上限仍不足 Nyquist 时写入告警，并输出 `sampleIntervalMs/sampleRateHz/samplesPerPeriod`；渲染端空间比例自适应保证 λ≥24 px，标注实际比例与采样信息，零振幅标注「无声波」。回归：`physics-core/tests/unit/sound-waveform-physics.test.ts`、`visualization/tests/rendering/sound-waveform-physics.test.ts`。
- **播放能力声明**：`PlaybackPlan` 增 `capabilities`（playback/pause/step/timeline/parameterSweep/reset），控件据此启用；单步改读 `sampleTimesS`（动态=一个引擎采样、演示轴=`duration/120`），播放中单步先暂停；时间读数与滑块步长随步长自适应（电磁复合场 1e-4 s 不再显示 0.00）。静态场景禁用时间轴并说明。回归：`visualization/tests/unit/playback-plan.test.ts`。
- **浮点参数量程**：全 123 场景排查 range 控件。放弃「把 33 个宽量程参数改成对数滑块」的方案——对数滑块会让 DOM 的 `min/max/value` 变成 0–1000 的坐标，破坏 Slider / NumberInput / Scene Schema 三者一致（WP01 审计也会判为参数不一致）。改为保持物理值渲染并修正 `step`：卡文迪什 k 由 `step=0`（拖不动）改为 `step=1e-7`、量程 `1e-6..1e-3`；另记录 4 个超宽线性量程（电感、载流子密度、万用表量程/测试电压）为 WP04 遗留项。回归：`visualization/tests/unit/scene-parameter-contract.test.ts`、`physics-core/tests/unit/cavendish-physics.test.ts`。
