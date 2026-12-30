# WP07 迁移清单 — 模型 → 当前算法 → SolverKind

> 本文件由 `scripts/wp07-gen-solver-docs.mjs` 从能力表（`physics-core/src/solver/capabilities.ts`）
> 与审计数据（`docs/wp07/model-solver-audit.json`）自动生成，**不要手改**。
> 「当前算法证据」的行号对应当前工作树的模型 `solve()`。

- 模型总数：**114**（`ModelType` 全覆盖，含审计口径分歧 1 处，见表末）
- 场景覆盖：**123** 个场景全部落到已登记模型；其中被场景使用的模型 **113** 个，已注册但当前无场景的模型 **`collision-inelastic`**
- 建议 SolverKind = 能力表 `native[0]`，即现有默认路径实际执行的算法（本增量不改变它）

| # | 模型 modelType | 场景数 | 当前算法证据 | 建议 SolverKind | 可选切换 | 后续增量 planned |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `ac-current` | 1 | L55-73 正弦闭式 | 解析解 | 解析解 | — |
| 2 | `adiabatic-compression` | 1 | L69-75 绝热曲线闭式 | 解析解 | 解析解 | — |
| 3 | `alpha-scattering` | 1 | L76-78 随机碰撞参数抽样 | 离散事件 | 离散事件 | — |
| 4 | `ampere-force` | 1 | L60 F=BIL·sinθ | 解析解 | 解析解 | — |
| 5 | `black-body` | 1 | L48-52 普朗克公式闭式 | 解析解 | 解析解 | — |
| 6 | `bohr-model` | 2 | L54-79 能级跃迁闭式 | 解析解 | 解析解 | — |
| 7 | `brownian-motion` | 1 | L73-87 高斯随机游走 | Euler | Euler | — |
| 8 | `capacitor-charge` | 1 | L111-127 指数闭式 | 解析解 | 解析解 | — |
| 9 | `capillary` | 1 | L88-91 h=2σcosθ/ρgr | 解析解 | 解析解 | — |
| 10 | `cavendish` | 1 | L108-117 力矩扫描闭式 | 解析解 | 解析解 | — |
| 11 | `center-of-gravity` | 1 | L71-103 几何闭式 | 解析解 | 解析解 | — |
| 12 | `centrifugal` | 1 | L88-111 圆周闭式 | 解析解 | 解析解 | — |
| 13 | `circuit` | 2 | L103-149 参数扫描闭式 | 解析解 | 解析解 | — |
| 14 | `collision-elastic` | 1 | L75-95 碰后匀速闭式 | 解析解 | 解析解 | — |
| 15 | `collision-inelastic` | 0 | L42 继承 solve 闭式 | 解析解 | 解析解 | — |
| 16 | `cosmic-ray` | 1 | L77-83 指数衰减闭式 | 解析解 | 解析解 | — |
| 17 | `coulomb-force-explore` | 1 | L130-137 库仑扫描闭式 | 解析解 | 解析解 | — |
| 18 | `current-balance` | 1 | L105-110 指数趋稳闭式 | 解析解 | 解析解 | — |
| 19 | `current-magnetic-field` | 1 | L253-255 ds 欧拉场线 | 解析解 | 解析解 | — |
| 20 | `curve-condition` | 1 | L79-82 闭式匀加速 | 解析解 | 解析解 | — |
| 21 | `curve-velocity-direction` | 1 | L142-163 圆弧+切线 | 解析解 | 解析解 | — |
| 22 | `decay-statistics` | 1 | L41-51 随机衰变计数抽样 | 离散事件 | 离散事件 | — |
| 23 | `diffraction-grating` | 1 | L90-113 光栅强度闭式 | 解析解 | 解析解 | — |
| 24 | `diffusion` | 1 | L98-100 高斯浓度闭式 | 解析解 | 解析解 | — |
| 25 | `doppler` | 1 | L165-170 多普勒闭式 | 解析解 | 解析解 | — |
| 26 | `double-pendulum` | 1 | L79-83 小角简谐闭式 | 解析解 | 解析解 | — |
| 27 | `eddy-current` | 1 | L105-108 温升闭式 | 解析解 | 解析解 | — |
| 28 | `electric-field-lines` | 1 | L248-253 ds 欧拉场线 | 解析解 | 解析解 | — |
| 29 | `electron-diffraction` | 1 | L45-47 德布罗意波长闭式 | 解析解 | 解析解 | — |
| 30 | `electroscope` | 1 | L92-99 电荷扫描闭式 | 解析解 | 解析解 | — |
| 31 | `electrostatic-induction` | 1 | L119-129 距离扫描闭式 | 解析解 | 解析解 | — |
| 32 | `electrostatic-shielding` | 1 | L78-79 场强扫描闭式 | 解析解 | 解析解 | — |
| 33 | `em-combined-field` | 1 | L236-249 半步旋转Boris | Boris | Boris | Euler / RK4 |
| 34 | `em-damping` | 1 | L95-99 指数闭式 | 解析解 | 解析解 | — |
| 35 | `em-induction` | 1 | L67-87 正弦闭式 | 解析解 | 解析解 | — |
| 36 | `em-spectrum` | 1 | L164-181 频谱扫描闭式 | 解析解 | 解析解 | — |
| 37 | `em-wave-communication` | 1 | L93-96 正弦调制闭式 | 解析解 | 解析解 | — |
| 38 | `em-wave-hertz` | 1 | L75-119 正弦闭式 | 解析解 | 解析解 | — |
| 39 | `energy-transformation` | 1 | L103-116 效率曲线闭式 | 解析解 | 解析解 | — |
| 40 | `faraday-cup` | 1 | L81-82 读数闭式 | 解析解 | 解析解 | — |
| 41 | `fission-chain` | 1 | L38-43 N=N₀·k^g 闭式 | 解析解 | 解析解 | — |
| 42 | `force-composition` | 1 | L71-85 角度扫描闭式 | 解析解 | 解析解 | — |
| 43 | `forced-vibration` | 1 | L143-148 速度Verlet | 辛积分 | 辛积分 | RK4 / 自适应步长 |
| 44 | `galileo-incline` | 1 | L433-435 匀加速闭式 | 解析解 | 解析解 | — |
| 45 | `gas-law` | 1 | L94-97 等值线闭式 | 解析解 | 解析解 | — |
| 46 | `hall-effect` | 1 | L104-107 线性扫描闭式 | 解析解 | 解析解 | — |
| 47 | `heat-direction` | 1 | L37-43 指数闭式 | 解析解 | 解析解 | — |
| 48 | `heat-transfer` | 1 | L140-146 辐射显式欧拉 | Euler | Euler | RK4 / 自适应步长 |
| 49 | `hologram` | 1 | L96-122 余弦条纹闭式 | 解析解 | 解析解 | — |
| 50 | `inclined-plane` | 1 | L141-183 分段闭式 | 解析解 | 解析解 | — |
| 51 | `inertia` | 1 | L111-137 分段闭式 | 解析解 | 解析解 | — |
| 52 | `interference` | 1 | L85-89 强度闭式扫描 | 解析解 | 解析解 | — |
| 53 | `joule-electrical` | 1 | L60-62 W=P·t 闭式 | 解析解 | 解析解 | — |
| 54 | `joule-mechanical` | 1 | L78-85 累积功闭式 | 解析解 | 解析解 | — |
| 55 | `lc-oscillator` | 1 | L77-86 简谐闭式 | 解析解 | 解析解 | — |
| 56 | `light-control-switch` | 1 | L158-168 光照扫描闭式 | 解析解 | 解析解 | — |
| 57 | `liquid-crystal` | 1 | L103-107 透射率闭式 | 解析解 | 解析解 | — |
| 58 | `liquid-mixing` | 1 | L84-90 配比扫描闭式 | 解析解 | 解析解 | — |
| 59 | `load-voltage` | 1 | L102-108 负载扫描闭式 | 解析解 | 解析解 | — |
| 60 | `magnetic-force` | 1 | L108-120 回旋闭式 | 解析解 | 解析解 | — |
| 61 | `mechanical-wave` | 1 | L134-149 λ/8 自适应选点 | 自适应步长 | 自适应步长 | — |
| 62 | `melting-curve` | 1 | L84-87 分段温度闭式 | 解析解 | 解析解 | — |
| 63 | `micro-deformation` | 1 | L95-101 载荷扫描闭式 | 解析解 | 解析解 | — |
| 64 | `micrometer` | 1 | L72-77 读数闭式 | 解析解 | 解析解 | — |
| 65 | `molecular-force` | 1 | L72-78 Lennard-Jones 闭式 | 解析解 | 解析解 | — |
| 66 | `momentum` | 1 | L61-68 冲量闭式 | 解析解 | 解析解 | — |
| 67 | `moon-earth-test` | 1 | L119-125 平方反比扫描 | 解析解 | 解析解 | — |
| 68 | `motion-composition` | 1 | L58-61 闭式速度合成 | 解析解 | 解析解 | — |
| 69 | `multimeter` | 1 | L73-78 偏转闭式 | 解析解 | 解析解 | — |
| 70 | `mutual-inductance` | 1 | L87-92 正弦互感闭式 | 解析解 | 解析解 | — |
| 71 | `neutron-discovery` | 1 | L54-56 反冲质量扫描 | 解析解 | 解析解 | — |
| 72 | `newton-second-law` | 1 | L128-135 分段闭式 | 解析解 | 解析解 | — |
| 73 | `newton-third-law` | 1 | L95-125 分段闭式 | 解析解 | 解析解 | — |
| 74 | `newton-tube` | 1 | L78-89 含阻落体闭式 | 解析解 | 解析解 | — |
| 75 | `oil-film` | 1 | L69-73 直方图/浓度闭式 | 解析解 | 解析解 | — |
| 76 | `orbital` | 1 | L112-150 速度Verlet | 辛积分 | 辛积分 | RK4 / 自适应步长 |
| 77 | `overweight` | 1 | L142-145 匀加速闭式 | 解析解 | 解析解 | — |
| 78 | `parallel-plate-capacitor` | 1 | L83-118 电容扫描闭式 | 解析解 | 解析解 | — |
| 79 | `perpetuum-mobile` | 1 | L109-113 卡诺效率闭式 | 解析解 | 解析解 | — |
| 80 | `photoelectric` | 1 | L61-82 光电方程闭式 | 解析解 | 解析解 | — |
| 81 | `photoresistor` | 1 | L98-102 光照扫描闭式 | 解析解 | 解析解 | — |
| 82 | `polarization` | 1 | L80-83 马吕斯链式闭式 | 解析解 | 解析解 | — |
| 83 | `projectile` | 1 | L88-96 抛体闭式 | 解析解 | 解析解 / Euler / RK4 | — |
| 84 | `projectile-collision` | 1 | L112-128 抛体闭式 | 解析解 | 解析解 | — |
| 85 | `radiation-deflection` | 1 | L51-59 圆弧闭式 | 解析解 | 解析解 | — |
| 86 | `radioactive-decay` | 2 | L72-76 指数衰减闭式 | 解析解 | 解析解 | — |
| 87 | `reaction-time` | 1 | L90-96 自由落体闭式 | 解析解 | 解析解 | — |
| 88 | `reed-switch` | 1 | L111-124 滞回状态判定 | 解析解 | 解析解 | — |
| 89 | `refraction` | 2 | L72-96 Snell 扫描闭式 | 解析解 | 解析解 | — |
| 90 | `resistance-law` | 1 | L84-122 电阻定律扫描 | 解析解 | 解析解 | — |
| 91 | `resonance` | 1 | L92-97 稳态幅频闭式 | 解析解 | 解析解 | — |
| 92 | `security-alarm` | 1 | L89-92 距离阈值判定 | 解析解 | 解析解 | — |
| 93 | `self-inductance` | 1 | L89-93 指数闭式 | 解析解 | 解析解 | — |
| 94 | `simple-pendulum` | 2 | L167-170 速度Verlet | 辛积分 | 辛积分 | RK4 / 自适应步长 |
| 95 | `single-slit` | 1 | L69-79 sinc² 强度闭式 | 解析解 | 解析解 | — |
| 96 | `sliding-friction` | 1 | L75-78 闭式减速 | 解析解 | 解析解 | — |
| 97 | `sound-interference` | 1 | L82-89 相位差闭式 | 解析解 | 解析解 | — |
| 98 | `sound-waveform` | 1 | L88-107 正弦叠加闭式 | 解析解 | 解析解 | — |
| 99 | `spring-oscillator` | 2 | L86-89 SHM 闭式解 | 解析解 | 解析解 / Euler / RK4 | — |
| 100 | `strain-gauge` | 1 | L95-97 应变扫描闭式 | 解析解 | 解析解 | — |
| 101 | `surface-tension` | 1 | L71-74 线性扫描闭式 | 解析解 | 解析解 | — |
| 102 | `thermistor` | 1 | L94-97 阻温扫描闭式 | 解析解 | 解析解 | — |
| 103 | `thin-film` | 1 | L197-201 薄膜反射率闭式 | 解析解 | 解析解 | — |
| 104 | `ticker-timer` | 1 | L108-111 匀加速闭式 | 解析解 | 解析解 | — |
| 105 | `transmission-belt` | 1 | L105-147 圆周闭式 | 解析解 | 解析解 | — |
| 106 | `uniform-accelerated` | 4 | L48-51 闭式匀加速 | 解析解 | 解析解 | Euler / RK4 |
| 107 | `uniform-circular-motion` | 1 | L73-76 圆周闭式 | 解析解 | 解析解 | — |
| 108 | `uniform-electric-field` | 1 | L44-47 闭式匀强场 | 解析解 | 解析解 | — |
| 109 | `uniform-linear` | 2 | L33-36 闭式 x₀+v·t | 解析解 | 解析解 / Euler / RK4 | — |
| 110 | `uniform-magnetic-field` | 1 | L75-78 圆弧闭式解 | 解析解 | 解析解 | — |
| 111 | `vernier-caliper` | 1 | L61-64 读数闭式 | 解析解 | 解析解 | — |
| 112 | `vertical-circle` | 1 | L112 细步RK4积分 | RK4 | RK4 | 辛积分 / 自适应步长 |
| 113 | `water-diffraction` | 1 | L74-85 单缝强度闭式 | 解析解 | 解析解 | — |
| 114 | `wetting` | 1 | L96-100 接触角闭式 | 解析解 | 解析解 | — |

## 适配理由（逐模型）

| 模型 | 状态类别 | 适配理由 | 备注 |
| --- | --- | --- | --- |
| `ac-current` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：e=Eₘ·sinωt, 有效值 E_eff=Eₘ/√2, 变压器 U₁/U₂=n₁/n₂ | — |
| `adiabatic-compression` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：压缩冲程绝热过程: T2=T1*r^(gamma-1), p2=p1*r^gamma, 验证 p*V^gamma=常数 | — |
| `alpha-scattering` | `stochastic-event` | α 粒子散射按随机碰撞参数抽样 + 解析偏转逐次推进，属事件驱动的蒙特卡洛 | 随机源已收敛为确定性伪随机（全仓曾唯一使用 Math.random 的模型，现已可复现） |
| `ampere-force` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：F = BIL·sinθ; 控制变量法: F-I, F-L, F-sinθ 直线 | — |
| `black-body` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：普朗克黑体辐射: 维恩位移律+斯特藩-玻尔兹曼定律 | — |
| `bohr-model` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：氢原子能级、发射/吸收光谱 (巴尔末公式) | — |
| `brownian-motion` | `stochastic-event` | 布朗运动用 Euler–Maruyama 固定步推进（高斯增量 σ=√(2DΔt)），是随机微分方程的显式欧拉格式 | 随机源为确定性种子（可复现），故全场景 golden 对拍稳定 |
| `capacitor-charge` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：RC 暂态电路: 充电/放电指数曲线, 时间常数 τ=RC, ln(U_c)-t 直线验证 | — |
| `capillary` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：毛细上升 h=2σcosθ/(ρgr), 浸润/不浸润 | — |
| `cavendish` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：三次放大测万有引力常量 G: 力矩→扭转→光杠杆; 扭秤实验 | — |
| `center-of-gravity` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：基于二力平衡原理, 通过两次不同点的悬挂线交点确定均匀密度薄板的重心 (形心) | — |
| `centrifugal` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：转盘上物块因向心力不足沿惯性方向滑出的离心运动 (F_实 < m·ω²·r) | — |
| `circuit` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：串并联电阻、全电路欧姆定律、电功率、小灯泡伏安特性 | — |
| `collision-elastic` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：两个物体在一维方向上发生碰撞（弹性或非弹性） | — |
| `collision-inelastic` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：两个物体在一维方向上发生非弹性碰撞，恢复系数 e ∈ [0,1) | — |
| `cosmic-ray` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：μ 子计数率 vs 海拔高度 / 屏蔽材料 | — |
| `coulomb-force-explore` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：库仑定律 F=k\|q₁q₂\|/r² 控制变量实验: F-q 直线 / F-1/r² 直线 | — |
| `current-balance` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电流天平安培力平衡实验：m·g = n·B·I·l，展示倾角、电流、质量关系 | — |
| `current-magnetic-field` | `field-trace` | 直导线/圆线圈磁场由毕奥–萨伐尔闭式求值；磁感线在 extra 通道按弧长显式欧拉追踪 | 同 electric-field-lines：主结果解析，extra 中的场线为欧拉追踪 |
| `curve-condition` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：探究物体做曲线运动的条件: 合力与速度是否共线 | — |
| `curve-velocity-direction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：质点做曲线运动时, 某点的速度方向沿曲线在该点的切线方向 | — |
| `decay-statistics` | `stochastic-event` | 衰变统计按随机抽样逐次计数（直方图统计），属离散事件蒙特卡洛 | — |
| `diffraction-grating` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：光栅主极大谱线: d*sin(theta)=k*lambda, 缺级分析 | — |
| `diffusion` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：菲克定律: MSD=2Dt, 高斯浓度分布 | — |
| `doppler` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：运动声源的频率偏移: 靠近频率升高, 远离频率降低 | — |
| `double-pendulum` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：两个单摆的位移-时间对比图: 同相/反相 | — |
| `eddy-current` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：交变磁场中的涡流热功率与趋肤效应分布 | — |
| `electric-field-lines` | `field-trace` | 场内矢量由库仑叠加闭式求值；场线在 extra 通道由沿弧长 ds 的显式欧拉追踪 | 主结果（场矢量/读数）是解析的；extra.fieldLines 是欧拉追踪结果。SolverKind 判定以主结果为准 |
| `electron-diffraction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：德布罗意波长 + 多晶衍射环 (验证物质波) | — |
| `electroscope` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：箔片张角 θ 与带电量 q 的定量关系 (θ = arcsin(k·q²/(4mgL))) | — |
| `electrostatic-induction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：孤立中性导体近端/远端等量异号感应电荷分布与有界箔片张角 (静电感应) | — |
| `electrostatic-shielding` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：导体内 E=0; 接地 vs 不接地的屏蔽效果对比 | — |
| `em-combined-field` | `particle-em` | 二维匀强电磁复合场：B 为主时用 2D 特化 Boris（半步电场 kick → 精确磁场旋转），满足速度选择器条件时退化为解析直线解 | meta.solver 随 problem 变化：速度选择器且初速匹配 → analytical；否则 numerical(Boris)。3D/非匀强/组合场不在本模型，走 physics/boris3d.ts + composition.ts |
| `em-damping` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电磁阻尼 (涡流转矩衰减) 与电磁驱动 (异步加速) | — |
| `em-induction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：法拉第定律 ε=−NdΦ/dt、磁通量 Φ=BAcosθ、切割 ε=BLv | — |
| `em-spectrum` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电磁波频谱分布、各波段特征与光子能量可视化 | — |
| `em-wave-communication` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电磁波载波、AM/FM 调制、传播与解调的可视化 | — |
| `em-wave-hertz` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：LC振荡+振子火花放电; 接收电动势∝距离⁻²; 驻波图示 | — |
| `energy-transformation` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：三种能量转化 (摆 / 发电机 / 光伏) 的能量柱 + 效率曲线 | — |
| `faraday-cup` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：空腔导体电荷仅分布外表面; 探针接触内/外壁测量结果对比 | — |
| `fission-chain` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：k=临界, 链式反应指数 N_gen = N0·k^gen | — |
| `force-composition` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：验证互成角度两个力的平行四边形定则，求合力大小与方向 | — |
| `forced-vibration` | `constrained-dynamics` | 受迫阻尼振动按 velocity-Verlet 细分步推进（驱动力随时间显式求值） | — |
| `galileo-incline` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：伽利略"冲淡重力"理想实验 (必修一第四章) — 斜面运动 + 对接斜面能量守恒 + 水平外推牛顿第一定律 | — |
| `gas-law` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：pV=nRT、等温/等压/等容 p-V-T 过程曲线 | — |
| `hall-effect` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：霍尔效应: UH = I*B/(n*q*t), 霍尔系数 RH = 1/(n*q) | — |
| `heat-direction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：克劳修斯表述: 热量自发从高温传向低温 | — |
| `heat-transfer` | `ode-explicit` | 导热/对流用闭式指数解，辐射支路用 4 子步显式欧拉；整体标签为 numerical | 混合算法模型：同一结果的 x_t 三条曲线来自两种算法。映射到 SolverKind 时以"含数值积分的支路"为准 |
| `hologram` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：全息记录与再现: 物光与参考光的干涉条纹 | — |
| `inclined-plane` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：物体在斜面上受重力、支持力和摩擦力作用的运动 | — |
| `inertia` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：牛顿第一定律 — 三种惯性现象演示: 棋子打击 / 鸡蛋落水 / 小车急停 | — |
| `interference` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：杨氏双缝干涉条纹分布、单缝透明薄片相移与光强曲线 | — |
| `joule-electrical` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电流热效应测定热功当量: W=V²t/R, Q=McΔT, J=W/Q | — |
| `joule-mechanical` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：重物下落带动搅拌器, 测定机械功与水吸热的关系 J=W/Q | — |
| `lc-oscillator` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：T=2π√(LC), q=Q₀·cosωt, 电场能与磁场能相互转化 | — |
| `light-control-switch` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：光敏电阻 + 分压 + 三极管驱动 + 继电器 光控开关原理 | — |
| `liquid-crystal` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：向列/胆甾液晶的透射率随温度/电压变化曲线 + 颜色偏移 | — |
| `liquid-mixing` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：酒精与水混合后体积收缩 (~3%), 分子间隙减小 | — |
| `load-voltage` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：闭合电路欧姆定律 U=E−Ir: U-R 曲线与 U-I 直线, 拟合 E 和 r | — |
| `magnetic-force` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：F=BIL·sinθ 安培力; F=qvB·sinφ 洛伦兹力; 圆周运动半径 | — |
| `mechanical-wave` | `closed-form` | 机械波为闭式行波解，但介质采样点按 λ/8 自适应加密（间距随波长变化），故算法族记为 adaptive | 时间维是闭式求值；"adaptive" 指空间采样自适应。固定等间距采样曾让波形退化为折线（#160） |
| `melting-curve` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：晶体熔化平台 (T=T_m), 非晶体连续软化 | — |
| `micro-deformation` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：用光杠杆放大法演示桌面微小形变, 研究 ∆h 与光点位移 ∆s 的关系 | — |
| `micrometer` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：L = a + b + n×0.01 mm; 精度 0.01 mm; 读数练习 | — |
| `molecular-force` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：Lennard-Jones 势: U(r)=4ε[(σ/r)^12-(σ/r)^6] | — |
| `momentum` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：动量定理 F·Δt = Δp 与反冲现象 (动量守恒) | — |
| `moon-earth-test` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：验证牛顿猜想: a_月 = g·R²/r² ≈ g/3600 (r≈60R) | — |
| `motion-composition` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：合运动 = 水平匀速 (x=vx·t) + 竖直匀加速 (y=½·a·t²), 用以演示运动的合成与分解 | — |
| `multimeter` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：切换档位 DCV/ACV/Ohm/DCA; 指针读数; 欧姆档中值电阻 | — |
| `mutual-inductance` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：两线圈互感：M=k*sqrt(L1*L2)，次级感生电动势 E2=-M*dI1/dt | — |
| `neutron-discovery` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：查德威克: 动量+能量守恒 → m_n ≈ m_p | — |
| `newton-second-law` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：物体在恒定合外力作用下的匀变速运动 (F=ma) | — |
| `newton-third-law` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：作用力与反作用力大小相等、方向相反、作用在两个物体上 | — |
| `newton-tube` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：硬币与羽毛在真空/空气中下落的双体自由落体对照实验 | — |
| `oil-film` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：油酸单分子油膜: d = V_oil / S ~ 10⁻¹⁰ m | — |
| `orbital` | `constrained-dynamics` | 中心引力场用 velocity-Verlet（辛）推进，触地用步内二分插值求事件时刻 | — |
| `overweight` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电梯加速/减速过程中的超重与失重现象 (N = m(g+a_y)) | — |
| `parallel-plate-capacitor` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：C=εr·S/(4πkd) 控制变量实验: C-1/d, C-S, C-εr 三条直线 | — |
| `perpetuum-mobile` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：卡诺循环 T-S 图 + 效率上限 ηmax = 1 − Tc/Th + 第二定律判定 | — |
| `photoelectric` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：爱因斯坦光电方程 hν=W₀+eU_c, 截止电压-频率线性 | — |
| `photoresistor` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：光电导效应: R=R_dark*exp(-k*E), 光照越强电阻越小 | — |
| `polarization` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：马吕斯定律: I = I_0*cos^2(theta); 起偏/检偏 | — |
| `projectile` | `ode-explicit` | 抛体落在通用 ODE 右端登记表内（a=(0,−g)），因此可显式切换 euler/rk4 与解析解对拍 | 落地截断语义不同：解析路径按 tLand 缩放采样点数，积分路径用 y<groundY 事件停止 —— 对拍时按时刻对齐而非按点序号 |
| `projectile-collision` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：平抛等时性 + 动量守恒验证: m1*OP = m1*OM + m2*ON | — |
| `radiation-deflection` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：α/β/γ 在匀强磁场中的偏转轨迹对比 | — |
| `radioactive-decay` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：指数衰变 N=N₀e^(−λt)、半衰期、云室粒子径迹 | — |
| `reaction-time` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：利用自由落体位移公式 h = ½gt² 测量被测者反应时间 | — |
| `reed-switch` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：干簧管磁控开关: 回差特性、磁铁驱动与线圈驱动 | — |
| `refraction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：Snell 定律 n₁sinθ₁=n₂sinθ₂、全反射临界角 | — |
| `resistance-law` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：R=ρ·L/S 控制变量实验: R-L, R-1/S, 材料电阻率比较 | — |
| `resonance` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：A-f 共振峰: 不同阻尼下的振幅-驱动频率曲线 | — |
| `security-alarm` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：干簧管磁控开关 + 门窗防盗报警逻辑、门状态-簧片状态真值表 | — |
| `self-inductance` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：RL 电路暂态过程：通电指数上升、断电指数衰减 | — |
| `simple-pendulum` | `constrained-dynamics` | 单摆按 velocity-Verlet 推进角变量并按稳定性自动细分内部子步，长时机械能守恒 | — |
| `single-slit` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：单缝远场衍射图样: 中央主极大宽度 2*lambda/a | — |
| `sliding-friction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：探究滑动摩擦力 f = μN 与正压力、动摩擦因数的关系 | — |
| `sound-interference` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：两相干声源的干涉: 波程差决定加强/减弱 | — |
| `sound-waveform` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：声音时域波形: 乐音/复合音/噪声 | — |
| `spring-oscillator` | `ode-explicit` | 弹簧振子的 mẍ=−k(x−x_eq)−cẋ 沿轴可独立写出，故可切换 euler/rk4 与四支解析解（无阻尼/欠阻尼/临界/过阻尼）对拍 | 阻尼支路：解析解按 dampingType 选四支闭式解；通用积分器则直接对阻尼项做数值推进 |
| `strain-gauge` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：电阻应变片 ΔR/R-Kε 关系、全桥电路输出、应力应变测量 | — |
| `surface-tension` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：F_sigma = 2·sigma·L, sigma 随温度线性降低 | — |
| `thermistor` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：NTC / PTC 热敏电阻阻温特性曲线、温控应用原理 | — |
| `thin-film` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：薄膜等厚干涉: 两界面 Fresnel 复振幅反射率与真实相对半波损失 | — |
| `ticker-timer` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：用纸带点迹研究匀变速直线运动, 中间时刻瞬时速度, 逐差法求加速度 | — |
| `transmission-belt` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：皮带/齿轮/摩擦轮/同轴传动轮边缘线速度等大、角速度与半径的关系 | — |
| `uniform-accelerated` | `closed-form` | 匀变速直线/竖直运动为闭式解；待模型公开加速度访问器后即可解锁通用积分器对拍 | 迁移路线：加速度现在由模型私有 extractAcceleration（重力 / 斜面 / 摩擦三分支）组合，尚无公开右端函数；先抽 accelerationFor(problem) 再登记到 solver/ode-models.ts，否则同一 problem 会出现两套加速度真源 |
| `uniform-circular-motion` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：物体在水平面内做匀速圆周运动，用于演示向心力、线速度、角速度关系 | — |
| `uniform-electric-field` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：带电粒子在匀强电场中的运动（抛物线轨迹） | — |
| `uniform-linear` | `ode-explicit` | 匀速直线 a≡0，用于验证"切换积分器后仍与解析解逐位一致"的基线 | 欧拉与 RK4 都应给出与解析解在浮点误差内一致的轨迹 |
| `uniform-magnetic-field` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：带电粒子在匀强磁场中的匀速圆周运动（洛伦兹力） | — |
| `vernier-caliper` | `static-scan` | 无时间演化的读数/参数扫描/静态示意：L = 主尺 + K×(1/N) mm, N=10/20/50 分度; 读数练习 | — |
| `vertical-circle` | `constrained-dynamics` | 竖直圆周（绳/杆/环）沿约束做细步 RK4 角变量积分，并在脱轨处切到抛体解析演化 | meta.solver 历史上标为 analytical（本次未改：123 场景与渲染层都读该标签）。实际算法是 RK4 —— 这正是本增量要显式化的口径差异 |
| `water-diffraction` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：水波通过狭缝的衍射图样: 缝宽与波长之比决定衍射明显度 | — |
| `wetting` | `closed-form` | 闭式解析解（逐采样点公式求值，无跨步递推）：接触角实验：润湿 (θ<90°) 与不润湿 (θ>90°) 的判断依据 | — |

## 口径说明：五处「meta.solver 标签 ≠ 实际算法」

| 模型 | `meta.solver` | 实际算法 | 处置 |
| --- | --- | --- | --- |
| `vertical-circle` | `analytical` | 细步 RK4 约束积分 | 保留标签（123 场景与渲染层都读它），能力表登记 `native=rk4` + `metaLabel=analytical`，测试锁为白名单例外 |
| `mechanical-wave` | `analytical` | 闭式行波 + λ/8 自适应空间采样 | 登记 `native=adaptive`，`notes` 说明 adaptive 指空间采样 |
| `em-combined-field` | `analytical` **或** `numerical` | 速度选择器分支解析 / 其余 Boris | `metaLabel=computed`，`native=[boris, analytical]` 两值登记 |
| `heat-transfer` | `numerical` | 导热/对流解析 + 辐射 4 子步欧拉 | 登记 `native=euler`，`notes` 说明混合支路 |
| `electric-field-lines` / `current-magnetic-field` | `analytical` | 场矢量解析 + 场线沿弧长显式欧拉 | 主结果按解析登记，`notes` 标注 `extra` 通道的欧拉追踪 |

## 审计口径分歧（复核后以能力表为准）

| 模型 | 初次审计 | 最终 SolverKind | 理由 |
| --- | --- | --- | --- |
| `brownian-motion` | discrete-event | Euler | 布朗运动用 Euler–Maruyama 固定步推进（高斯增量 σ=√(2DΔt)），是随机微分方程的显式欧拉格式 |
