# WP07 能力表 — 模型 × SolverKind

> 由 `scripts/wp07-gen-solver-docs.mjs` 自动生成。符号：**●** 原生算法（默认路径）｜**○** 可显式切换｜**◐** 后续增量 planned（当前不可选）｜**×** 禁用（附理由）

## 1. SolverKind 种类与判定口径

| kind | 中文 | 判定口径 |
| --- | --- | --- |
| `analytical` | 解析解 | 每个采样点由闭式公式直接求值，无跨步递推 |
| `boris` | Boris | 带电粒子半步 kick → 磁场精确旋转 → 半步 kick |
| `euler` | Euler | 显式一阶推进（含随机 Euler–Maruyama、场线弧长欧拉） |
| `rk4` | RK4 | 固定步长四阶 Runge–Kutta（含约束系统细步 RK4） |
| `adaptive` | 自适应步长 | 按误差/曲率/波长自动加密采样或分子步 |
| `symplectic` | 辛积分 | leapfrog / velocity-Verlet，长时能量不漂移 |
| `verlet` | Verlet | 位置式 Verlet（约束/近邻体系） |
| `discrete-event` | 离散事件 | 事件驱动或随机抽样推进，无固定时间步递推 |

## 2. 能力矩阵（114 模型 × 8 算法）

| 模型 | 解析解 | Boris | Euler | RK4 | 自适应步长 | 辛积分 | Verlet | 离散事件 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ac-current` | ● | × | × | × | × | × | × | × |
| `adiabatic-compression` | ● | × | × | × | × | × | × | × |
| `alpha-scattering` | × | × | × | × | × | × | × | ● |
| `ampere-force` | ● | × | × | × | × | × | × | × |
| `black-body` | ● | × | × | × | × | × | × | × |
| `bohr-model` | ● | × | × | × | × | × | × | × |
| `brownian-motion` | × | × | ● | × | × | × | × | × |
| `capacitor-charge` | ● | × | × | × | × | × | × | × |
| `capillary` | ● | × | × | × | × | × | × | × |
| `cavendish` | ● | × | × | × | × | × | × | × |
| `center-of-gravity` | ● | × | × | × | × | × | × | × |
| `centrifugal` | ● | × | × | × | × | × | × | × |
| `circuit` | ● | × | × | × | × | × | × | × |
| `collision-elastic` | ● | × | × | × | × | × | × | × |
| `collision-inelastic` | ● | × | × | × | × | × | × | × |
| `cosmic-ray` | ● | × | × | × | × | × | × | × |
| `coulomb-force-explore` | ● | × | × | × | × | × | × | × |
| `current-balance` | ● | × | × | × | × | × | × | × |
| `current-magnetic-field` | ● | × | × | × | × | × | × | × |
| `curve-condition` | ● | × | × | × | × | × | × | × |
| `curve-velocity-direction` | ● | × | × | × | × | × | × | × |
| `decay-statistics` | × | × | × | × | × | × | × | ● |
| `diffraction-grating` | ● | × | × | × | × | × | × | × |
| `diffusion` | ● | × | × | × | × | × | × | × |
| `doppler` | ● | × | × | × | × | × | × | × |
| `double-pendulum` | ● | × | × | × | × | × | × | × |
| `eddy-current` | ● | × | × | × | × | × | × | × |
| `electric-field-lines` | ● | × | × | × | × | × | × | × |
| `electron-diffraction` | ● | × | × | × | × | × | × | × |
| `electroscope` | ● | × | × | × | × | × | × | × |
| `electrostatic-induction` | ● | × | × | × | × | × | × | × |
| `electrostatic-shielding` | ● | × | × | × | × | × | × | × |
| `em-combined-field` | × | ● | ◐ | ◐ | × | × | × | × |
| `em-damping` | ● | × | × | × | × | × | × | × |
| `em-induction` | ● | × | × | × | × | × | × | × |
| `em-spectrum` | ● | × | × | × | × | × | × | × |
| `em-wave-communication` | ● | × | × | × | × | × | × | × |
| `em-wave-hertz` | ● | × | × | × | × | × | × | × |
| `energy-transformation` | ● | × | × | × | × | × | × | × |
| `faraday-cup` | ● | × | × | × | × | × | × | × |
| `fission-chain` | ● | × | × | × | × | × | × | × |
| `force-composition` | ● | × | × | × | × | × | × | × |
| `forced-vibration` | × | × | × | ◐ | ◐ | ● | × | × |
| `galileo-incline` | ● | × | × | × | × | × | × | × |
| `gas-law` | ● | × | × | × | × | × | × | × |
| `hall-effect` | ● | × | × | × | × | × | × | × |
| `heat-direction` | ● | × | × | × | × | × | × | × |
| `heat-transfer` | × | × | ● | ◐ | ◐ | × | × | × |
| `hologram` | ● | × | × | × | × | × | × | × |
| `inclined-plane` | ● | × | × | × | × | × | × | × |
| `inertia` | ● | × | × | × | × | × | × | × |
| `interference` | ● | × | × | × | × | × | × | × |
| `joule-electrical` | ● | × | × | × | × | × | × | × |
| `joule-mechanical` | ● | × | × | × | × | × | × | × |
| `lc-oscillator` | ● | × | × | × | × | × | × | × |
| `light-control-switch` | ● | × | × | × | × | × | × | × |
| `liquid-crystal` | ● | × | × | × | × | × | × | × |
| `liquid-mixing` | ● | × | × | × | × | × | × | × |
| `load-voltage` | ● | × | × | × | × | × | × | × |
| `magnetic-force` | ● | × | × | × | × | × | × | × |
| `mechanical-wave` | × | × | × | × | ● | × | × | × |
| `melting-curve` | ● | × | × | × | × | × | × | × |
| `micro-deformation` | ● | × | × | × | × | × | × | × |
| `micrometer` | ● | × | × | × | × | × | × | × |
| `molecular-force` | ● | × | × | × | × | × | × | × |
| `momentum` | ● | × | × | × | × | × | × | × |
| `moon-earth-test` | ● | × | × | × | × | × | × | × |
| `motion-composition` | ● | × | × | × | × | × | × | × |
| `multimeter` | ● | × | × | × | × | × | × | × |
| `mutual-inductance` | ● | × | × | × | × | × | × | × |
| `neutron-discovery` | ● | × | × | × | × | × | × | × |
| `newton-second-law` | ● | × | × | × | × | × | × | × |
| `newton-third-law` | ● | × | × | × | × | × | × | × |
| `newton-tube` | ● | × | × | × | × | × | × | × |
| `oil-film` | ● | × | × | × | × | × | × | × |
| `orbital` | × | × | × | ◐ | ◐ | ● | × | × |
| `overweight` | ● | × | × | × | × | × | × | × |
| `parallel-plate-capacitor` | ● | × | × | × | × | × | × | × |
| `perpetuum-mobile` | ● | × | × | × | × | × | × | × |
| `photoelectric` | ● | × | × | × | × | × | × | × |
| `photoresistor` | ● | × | × | × | × | × | × | × |
| `polarization` | ● | × | × | × | × | × | × | × |
| `projectile` | ● | × | ○ | ○ | × | × | × | × |
| `projectile-collision` | ● | × | × | × | × | × | × | × |
| `radiation-deflection` | ● | × | × | × | × | × | × | × |
| `radioactive-decay` | ● | × | × | × | × | × | × | × |
| `reaction-time` | ● | × | × | × | × | × | × | × |
| `reed-switch` | ● | × | × | × | × | × | × | × |
| `refraction` | ● | × | × | × | × | × | × | × |
| `resistance-law` | ● | × | × | × | × | × | × | × |
| `resonance` | ● | × | × | × | × | × | × | × |
| `security-alarm` | ● | × | × | × | × | × | × | × |
| `self-inductance` | ● | × | × | × | × | × | × | × |
| `simple-pendulum` | × | × | × | ◐ | ◐ | ● | × | × |
| `single-slit` | ● | × | × | × | × | × | × | × |
| `sliding-friction` | ● | × | × | × | × | × | × | × |
| `sound-interference` | ● | × | × | × | × | × | × | × |
| `sound-waveform` | ● | × | × | × | × | × | × | × |
| `spring-oscillator` | ● | × | ○ | ○ | × | × | × | × |
| `strain-gauge` | ● | × | × | × | × | × | × | × |
| `surface-tension` | ● | × | × | × | × | × | × | × |
| `thermistor` | ● | × | × | × | × | × | × | × |
| `thin-film` | ● | × | × | × | × | × | × | × |
| `ticker-timer` | ● | × | × | × | × | × | × | × |
| `transmission-belt` | ● | × | × | × | × | × | × | × |
| `uniform-accelerated` | ● | × | ◐ | ◐ | × | × | × | × |
| `uniform-circular-motion` | ● | × | × | × | × | × | × | × |
| `uniform-electric-field` | ● | × | × | × | × | × | × | × |
| `uniform-linear` | ● | × | ○ | ○ | × | × | × | × |
| `uniform-magnetic-field` | ● | × | × | × | × | × | × | × |
| `vernier-caliper` | ● | × | × | × | × | × | × | × |
| `vertical-circle` | × | × | × | ● | ◐ | ◐ | × | × |
| `water-diffraction` | ● | × | × | × | × | × | × | × |
| `wetting` | ● | × | × | × | × | × | × | × |

## 3. 类别级禁用理由

未在模型条目里单独写理由的 (模型, kind) 组合，回退到所属状态类别的模板。类别见能力表 `discretization`。

### `closed-form`（92 个模型）

| kind | 类别级禁用理由 |
| --- | --- |
| Boris | 模型不读电磁场与电荷（无带电粒子状态），Boris 的半步 kick-rotate-kick 是空操作 |
| Euler | 闭式解析解没有状态递推可推进：每个采样点由公式直接求值，套欧拉只会额外引入一阶截断误差 |
| RK4 | 闭式解析解没有 x″=a(t,x,v) 右端函数可积分，RK4 无处施加；强行套用等于把模型公式重写一遍，破坏单一真源 |
| 自适应步长 | 闭式解本身没有离散误差，加密采样不会提高精度（自适应只对数值积分有意义） |
| 辛积分 | 结果已精确，无辛结构保护对象；套辛积分只会引入本不存在的误差 |
| Verlet | 无约束多体/近邻相互作用体系，Verlet 不适用 |
| 离散事件 | 无随机增量或离散状态转移，事件推进没有事件可触发 |

### `stochastic-event`（3 个模型）

| kind | 类别级禁用理由 |
| --- | --- |
| 解析解 | 随机抽样结果没有闭式解，只有统计期望（单次样本不可用解析式复现） |

### `static-scan`（8 个模型）

| kind | 类别级禁用理由 |
| --- | --- |
| Boris | 无带电粒子在电磁场中的运动状态 |
| Euler | 该模型无时间演化（参数扫描 / 仪器读数 / 静态示意），没有可推进的状态 |
| RK4 | 该模型无时间演化，也不存在右端函数，RK4 不适用 |
| 自适应步长 | 无时间轴，自适应步长/自适应采样无意义 |
| 辛积分 | 无动力学方程，辛结构无对象 |
| Verlet | 无约束体系，Verlet 不适用 |
| 离散事件 | 读数由参数直接决定，不存在事件源 |

### `field-trace`（2 个模型）

| kind | 类别级禁用理由 |
| --- | --- |
| Euler | 场线追踪已内置（沿弧长 ds 的显式欧拉），不需要再叠一层时间域欧拉 |

### `particle-em`（1 个模型）

| kind | 类别级禁用理由 |
| --- | --- |

### `constrained-dynamics`（4 个模型）

| kind | 类别级禁用理由 |
| --- | --- |

### `ode-explicit`（4 个模型）

| kind | 类别级禁用理由 |
| --- | --- |

## 4. 逐模型显式理由（与类别模板不同者）

| 模型 | kind | 理由 |
| --- | --- | --- |
| `alpha-scattering` | Euler | 运动是随机碰撞参数抽样驱动的离散事件序列，无逐个时间步的确定性递推 |
| `alpha-scattering` | RK4 | 无确定性右端函数可积分 |
| `alpha-scattering` | Boris | 卢瑟福散射用库仑力解析偏转，不用电磁场推进器 |
| `alpha-scattering` | 自适应步长 | 误差由抽样次数控制，不是步长 |
| `alpha-scattering` | 辛积分 | 无哈密顿时间演化需要保结构 |
| `alpha-scattering` | Verlet | 无约束体系 |
| `brownian-motion` | RK4 | RK4 是确定性推进器，无法承载布朗运动的高斯随机增量（SDE 需 Euler–Maruyama 或 Milstein） |
| `brownian-motion` | Boris | 无电磁场耦合 |
| `brownian-motion` | 自适应步长 | 随机过程的误差由样本数/粒子数控制，缩小步长不降低统计误差 |
| `brownian-motion` | 辛积分 | 随机过程不保持确定性辛结构 |
| `brownian-motion` | Verlet | 随机游走无约束体系 |
| `brownian-motion` | 离散事件 | 步长固定为 Δt，不是事件推进；粒子数抽样在模型内部完成 |
| `current-magnetic-field` | RK4 | 场线是空间弧长参数积分，不是时间演化 |
| `current-magnetic-field` | Boris | 场线追踪不含粒子运动方程 |
| `current-magnetic-field` | 自适应步长 | 弧长步长固定，自适应未实现 |
| `current-magnetic-field` | 辛积分 | 空间场线无辛结构保护需求 |
| `current-magnetic-field` | Verlet | 无约束体系 |
| `current-magnetic-field` | 离散事件 | 无事件源 |
| `decay-statistics` | Euler | 统计实验按指数抽样/计数事件推进，无时间步递推 |
| `decay-statistics` | RK4 | 无右端函数 |
| `decay-statistics` | Boris | 无电磁场耦合 |
| `decay-statistics` | 自适应步长 | 误差由试验次数控制 |
| `decay-statistics` | 辛积分 | 无辛结构 |
| `decay-statistics` | Verlet | 无约束体系 |
| `electric-field-lines` | RK4 | 场线是空间弧长参数积分，不是时间演化；RK4 时间积分器不适用 |
| `electric-field-lines` | Boris | 场线追踪不含粒子运动方程 |
| `electric-field-lines` | 自适应步长 | 弧长步长固定（maxLength/steps），自适应未实现 |
| `electric-field-lines` | 辛积分 | 空间场线无辛结构保护需求 |
| `electric-field-lines` | Verlet | 无约束体系 |
| `electric-field-lines` | 离散事件 | 无事件源 |
| `em-combined-field` | 解析解 | 速度选择器直线分支由模型按 problem 条件自选，无法从外部强制；显式强制 analytical 会让不满足 v=E/B 的问题得到错误直线轨迹 |
| `em-combined-field` | 自适应步长 | 子步长判据已在 Boris 内实现（回旋角 ≤ π/4 告警），无独立自适应积分器 |
| `em-combined-field` | 辛积分 | Boris 磁场旋转即精确辛映射，重复声明无收益 |
| `em-combined-field` | Verlet | 无约束几何体系 |
| `em-combined-field` | 离散事件 | 轨迹连续演化，无离散事件 |
| `forced-vibration` | 解析解 | 受迫阻尼振动虽有稳态解析式，但瞬态+任意初始条件需数值推进；本模型同时产出瞬态轨迹与共振曲线 |
| `forced-vibration` | Euler | 一阶欧拉在共振附近会放大振幅误差（相位滞后直接改变共振曲线读数） |
| `forced-vibration` | Boris | 无电磁场耦合 |
| `forced-vibration` | Verlet | 现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签 |
| `forced-vibration` | 离散事件 | 连续受迫振动，无事件源 |
| `heat-transfer` | 解析解 | 辐射散热遵循斯特藩–玻尔兹曼 T⁴ 律，无初等闭式解（导热/对流两支才是解析 exponential） |
| `heat-transfer` | Boris | 无电磁场耦合 |
| `heat-transfer` | 辛积分 | 热传导不是哈密顿系统，无辛结构 |
| `heat-transfer` | Verlet | 无约束体系 |
| `heat-transfer` | 离散事件 | 连续温度演化，无事件源 |
| `mechanical-wave` | 解析解 | 时间维虽是闭式行波，但结果的空间采样始终按 λ/8 自适应；把整条结果标成 analytical 会掩盖"采样算法随波长变化"这一事实 |
| `mechanical-wave` | RK4 | 波形是闭式行波，无时间步递推；用 RK4 推进等于把解析波形改成数值解，破坏既有读数 |
| `mechanical-wave` | Euler | 同上：闭式波形无需步进，欧拉只会引入相位误差 |
| `mechanical-wave` | Boris | 无电磁场耦合 |
| `mechanical-wave` | 辛积分 | 无动力学方程需要保结构积分 |
| `mechanical-wave` | Verlet | 介质质点位置由波形函数决定，不是约束动力学 |
| `mechanical-wave` | 离散事件 | 无事件源 |
| `orbital` | 解析解 | 开普勒轨道只在二体、无摄动、无碰撞时成立；本模型含中心天体半径与触地截断，需数值推进 |
| `orbital` | Euler | 一阶欧拉在引力中心场中轨道会虚假进动/内落 |
| `orbital` | Boris | 无电磁场耦合（引力场不是洛伦兹力） |
| `orbital` | Verlet | 现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签 |
| `orbital` | 离散事件 | 触地事件已由步内二分插值截断，不需要独立事件积分器 |
| `projectile` | Boris | 无电磁场耦合（只有恒定重力），Boris 的磁场旋转无对象 |
| `projectile` | 自适应步长 | 恒定加速度下 RK4 已达机器精度，自适应步长无收益 |
| `projectile` | 辛积分 | 恒定加速度的辛积分与 RK4 同为精确（y′′′=0），无额外收益 |
| `projectile` | Verlet | 无约束体系；且 Verlet 对非保守外力无优势 |
| `projectile` | 离散事件 | 落地是单次穿越事件（已由 stop 判据处理），不需要事件积分器 |
| `simple-pendulum` | 解析解 | 大摆角下 θ″=−(g/L)sinθ 无初等解；小角度近似会伪造周期（既有模型已实测大摆角周期偏离 2π√(L/g)） |
| `simple-pendulum` | Euler | 一阶欧拉能量单调漂移，长时会把等幅振动算成衰减 |
| `simple-pendulum` | Boris | 无电磁场耦合 |
| `simple-pendulum` | Verlet | 现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签 |
| `simple-pendulum` | 离散事件 | 连续振动，无事件源 |
| `spring-oscillator` | Boris | 无电磁场耦合 |
| `spring-oscillator` | 自适应步长 | RK4 固定步已足够（简谐振动周期内 20+ 步即达 1e-9 相对误差），自适应步长未实现 |
| `spring-oscillator` | 辛积分 | 解析解本身精确；辛积分只在需要长时数值积分时才有优势 |
| `spring-oscillator` | Verlet | 解析解已含阻尼与重力，Verlet 无增益 |
| `spring-oscillator` | 离散事件 | 无事件源（平衡位置穿越是读数标记，不是事件推进） |
| `uniform-accelerated` | Boris | 无电磁场耦合 |
| `uniform-accelerated` | 自适应步长 | 匀变速运动 RK4 已精确，自适应无收益 |
| `uniform-accelerated` | 辛积分 | 匀变速运动无辛结构差异 |
| `uniform-accelerated` | Verlet | 无约束体系 |
| `uniform-accelerated` | 离散事件 | 无事件源 |
| `uniform-linear` | Boris | 无电磁场耦合 |
| `uniform-linear` | 自适应步长 | 零加速度下任何积分器都精确，自适应无收益 |
| `uniform-linear` | 辛积分 | 零加速度下无辛结构差异 |
| `uniform-linear` | Verlet | 无约束体系 |
| `uniform-linear` | 离散事件 | 无事件源 |
| `vertical-circle` | 解析解 | 绳/杆/环约束的大角度圆周运动无初等闭式解（径向约束力分段），必须数值积分 |
| `vertical-circle` | Euler | 一阶欧拉会让"绳松弛/脱轨"判据提前或滞后触发，改变教学结论 |
| `vertical-circle` | Boris | 无电磁场耦合 |
| `vertical-circle` | Verlet | 现有实现是细步 RK4，非 Verlet 族 |
| `vertical-circle` | 离散事件 | 脱轨/松绳是连续判据的穿越检测，不是离散事件推进 |

## 5. 统计

| 原生算法 | 模型数 |
| --- | --- |
| 解析解 | 104 |
| Boris | 1 |
| Euler | 2 |
| RK4 | 1 |
| 自适应步长 | 1 |
| 辛积分 | 3 |
| 离散事件 | 2 |
| **合计** | **114** |

可显式切换算法的模型：`projectile`、`spring-oscillator`、`uniform-linear`

后续增量 planned 非空的模型：`em-combined-field`(euler+rk4)、`forced-vibration`(rk4+adaptive)、`heat-transfer`(rk4+adaptive)、`orbital`(rk4+adaptive)、`simple-pendulum`(rk4+adaptive)、`uniform-accelerated`(euler+rk4)、`vertical-circle`(symplectic+adaptive)
