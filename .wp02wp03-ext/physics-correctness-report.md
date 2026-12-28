# 物理正确性测试报告（WP02–WP03 第二增量 E）

## 1. 原则

1. 期望值只来自**解析公式、已知参考值或物理不变量**；
2. 不使用被测求解器的输出作为预期答案（不做「用输出断言输出」）；
3. 每个修复点至少一条独立测试，失败时能定位到公式或单位。

## 2. 新增用例与解析依据

| 主题 | 断言 | 解析依据 | 文件 |
| --- | --- | --- | --- |
| 力的合成特征角 | F(0°)=7、F(90°)=5、F(180°)=1 N | `F=√(F₁²+F₂²+2F₁F₂cosθ)` | `force-composition-consistency.test.ts` |
| 力的合成全程 | 每帧 `|F|`、方向、扫掠角 | `θ(t)=fold(θ₀+360t/T)`、`φ=atan2(F₂sinθ,F₁+F₂cosθ)` | 同上 |
| 力的合成不变量 | `|F₁−F₂|≤F≤F₁+F₂`，随 θ 单调不增 | 平行四边形边界 | 同上 |
| 力的合成 3D | 两分力夹角=扫掠角、合力=矢量和、箭头长=力×比例 | 矢量合成 | 同上 |
| 卡文迪什 | F、τ、θ、Δspot、G 反演 | `F=Gm₁m₂/r²`、`τ=FL`、`θ=τ/k`、`Δspot=D·tan2θ` | `cavendish-physics.test.ts` |
| 卡文迪什比例 | θ∝1/k、Δspot∝D | 上式 | 同上 |
| 纯音采样 | 逐点 `A·sin(2πft)`、RMS=A/√2 | 正弦定义 | `sound-waveform-physics.test.ts`（core） |
| 纯音周期 | 峰间距 = 1/f（100/440/2000 Hz） | 周期定义 | 同上 |
| 复合音 | RMS=`(A/(1+Σh))√((1+Σh²)/2)`、峰值≤A | 谐波叠加与归一化 | 同上 |
| 零振幅 | 全零、无 NaN、`maxDisp=0` | 无声波 | 同上 |
| 噪声 | `|x|≤A` 且非常数 | 幅值约束 | 同上 |
| Nyquist | 采样率≥2f、每周期≥8 点、40 kHz 触发混叠告警 | 采样定理 | 同上 |
| 声波渲染 | 振幅≈40 px、波长像素=λ×标注比例、5000 Hz 不退化为直线 | `y(x)=A·sin(kx−ωt)`、px↔m | `visualization/.../sound-waveform-physics.test.ts` |
| 光敏电阻 | t∈[0,duration]（不是照度）、E∈[0.9E₀,1.1E₀]、`R=R_dark e^(−kE)` | 光电导模型 | `photoresistor-physics.test.ts` |
| 图表坐标 | 双向映射、对数等距、退化区间、非法值 | 坐标变换定义 | `chart-axes.test.ts` |
| 图表叠加 | 阈值线 y = 同一对数域下 `E=L_crit` 的 y（<2 px） | 对数插值 | 同上 |
| 卡文迪什滑块 | 默认值在 step 网格上、DOM 值=声明值 | 控件映射 | `scene-parameter-contract.test.ts` |
| 小灯泡工作点 | (11.0085 V, 0.9915 A)，画布 HUD 同值；曲线末点 = E；r=0 退化为 U=E | 灯特性 `u=i·R₀(1+αi… )` 改写为 `i=u/(R₀(1+αu))` 与负载线 `i=(E−u)/r` 联立二分 | `circuit-bulb-working-point.test.ts`、`physics-data-truth.test.ts` |

### 2.1 小灯泡工作点（独立复查必修 1）

灯泡特性取 `i(u) = u / (R₀(1+αu))`（R₀=10 Ω、α=0.01 V⁻¹），负载线取 `i = (E−u)/r`（E=12 V、r=1 Ω）。两者联立得

```
u² + 108u − 1320 = 0  →  u = (−108 + √(11664+5280)) / 2 = 11.0085 V,  i = 0.9915 A
```

- 测试内用 200 次二分独立求根，**不读** `diagnostics`，再断言引擎 `bulbWorkingU/I` 与画布 `工作点 (11.01 V, 0.992 A)` 文本与之一致（差 < 0.005 V）；
- 旧实现把 `r` 写进灯曲线 `i=u/(R_hot+r)`，联立负载线得 `0.1u² + 10.8u − 132 = 0 → u = 11.085 V, i = 0.915 A`（内阻被计入两次），与本轮实测修复前读数一致；
- 边界：`r=0` 时负载线退化为 `u=E`，工作点 = `(12 V, 12/11.2 A)`；曲线采样改整数步后末点严格等于 E（旧浮点累加只到 11.76 V）。

## 3. 领域覆盖

| 领域 | 本增量 | 既有（`theory-domains.test.ts`） |
| --- | --- | --- |
| 牛顿力学/运动学 | ✅ 力的合成 | ✅ |
| 万有引力 | ✅ 卡文迪什 | ✅ 卫星轨道 |
| 能量/动量 | — | ✅ 碰撞、机械能 |
| 电场/磁场/洛伦兹力 | 部分（霍尔参数） | ✅ |
| 电路/电磁感应 | ✅ 光敏电阻（含电导） | ✅ |
| 波动/干涉/衍射 | ✅ 声波（时域/空间） | ✅ |
| 几何光学 | — | ✅ |
| 热学/分子运动 | — | ✅ |
| 原子物理 | — | ✅ |
| 数据可视化 | ✅ 坐标/刻度/叠加 | — |

未覆盖（本仓库无对应模型或超出本增量）：相对论、流体力学、三维复合场的逐点解析解（只有矢量不变量）。

## 4. 结果

- 新增 51 个独立用例（core +17、viz +34），全部通过；独立复查必修 1 另加 core +4、viz +1 灯泡工作点断言；
- 全量：core 1315 用例 / 135 文件，viz 2307 用例 / 129 文件，合计 **3622**；
- `npm run precheck` PASS（11 层物理自检 11 PASS / 0 FAIL）。

## 5. 复现

```bash
npm run build:core
npx vitest run -w physics-core tests/unit/sound-waveform-physics.test.ts \
  tests/unit/cavendish-physics.test.ts tests/unit/photoresistor-physics.test.ts
npm exec -w visualization -- vitest run tests/rendering/force-composition-consistency.test.ts \
  tests/rendering/sound-waveform-physics.test.ts tests/rendering/chart-axes.test.ts \
  tests/unit/scene-parameter-contract.test.ts
```
