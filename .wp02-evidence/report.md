# WP02 交付报告 — 物理正确性与数据真源统一（P0）

- 仓库：`zhangjszs/physical-modelvis` · 工作目录 `/workspace/physical-modelvis-h8jlev41`
- 分支：`trae/agent-c80f161cb9839f7c`
- 基线：`fb5c7be`（WP03 播放层收口）；原始审计基线 `fa8d487`
- 本阶段提交：`053a6a9`（代码与回归）+ `05c0061`（证据与报告）；远端推送 BLOCKED
- 输入：`/home/trae/shared/audit-wp01/`（issues.md / matrix.json / evidence/ / shots/）

## 状态汇总

| 交付项 | 状态 | 说明 |
| --- | --- | --- |
| 6 项审计确认缺陷修复 | PASS | 逐条复现 → 根因 → 修复 → 单测 + 真浏览器前后对比 |
| 系统性 WP02 审计（渲染自算/重复计算/单位/参数映射） | PARTIAL | 参数与刻度契约已门禁化；27 项 A 类「动态自算」未全部迁移（属 WP04 视觉重构范围） |
| 时长双口径（物理轴 / 演示轴） | PARTIAL | 口径写入 `PlaybackPlan` 并在播放条标注；5 个具名场景已覆盖，其余场景沿用同一机制但未逐景撰写文案 |
| 分领域独立理论预期测试 | PARTIAL | 8 个领域 18 用例全绿，覆盖 18 个代表模型（113 个模型中的 15.9%） |
| 真实计算/近似/示意/装饰的区分与标注 | PARTIAL | 播放轴口径 + 声波横轴比例 + 力的合成扫描轴已标注；全量场景标注入库需 WP04 配合 |
| 全量回归（core + viz + precheck） | PASS | 见「测试结果」 |
| CI / Pages / 推送 | BLOCKED | 沙箱无远端写凭证，未 push；CI 与 Pages 未运行 |
| 性能基准（WP08） | NOT_TESTED | 本阶段无性能改动，未取新基准 |

## 1. 复现证据（修复前）

探针：`.wp02-evidence/repro.mjs`（Playwright + Chrome，1440×900，截取画布文字与像素）。
原始输出：`.wp02-evidence/before/report.json`，截图 `.wp02-evidence/before/*.png`。

| 场景 | 期望 | 实测（修复前） |
| --- | --- | --- |
| 力的合成 2D 默认帧 | θ=90° 时 F=√(3²+4²)=5.000 N，画面画 90° 平行四边形 | HUD `θ=90° / F=7.000 N`、弧标 `θ=0°`、公式 `√(3²+4²+2×3×4×cos90°)=7.000 N` |
| 热敏电阻 R-T | 纵轴对数刻度，无负电阻 | 纵轴刻度 `7.5e+6` / `-8.0e+5`，曲线贴底 |
| 光敏电阻 R-E（双对数） | 双对数直线，无负电阻 | 纵轴刻度 `1.1e+6` / `-1.2e+5`，曲线为线性双曲线 |
| 光控开关 24h 照度 | 临界照度虚线与曲线在 10 lx 处相交 | 曲线按线性绘制、虚线按 log 定位，同一点纵向错开 28.8 px（209.3 vs 180.5）；纵轴仅 1 个科学计数刻度 |
| 小灯泡伏安特性 | 曲线看清非线性与工作点，两轴有刻度 | 纵轴量程 12 A（=E/r），曲线仅占图高 26/313 = **8.3%**，两轴无数值刻度 |
| 声音波形 | 正弦/复合波，振幅对应 A=0.8 | 826×413 画布蓝色曲线像素恒在 y=206，**振幅 0.5 px**（直线） |
| 卡文迪什 k 滑块 | 默认 1e-4、可平滑调节 | `step=0`，滑块 value=1e-10（min），数值框 0.0001，拖动后仍 0.0001 |

## 2. 根因与修复

### 2.1 力的合成：伪轨迹扫描角与参数角双源
- **根因**：引擎把「夹角扫描」当作时间轴，固定从 0° 起扫（`sweepAngle = i/N·180°`），而 HUD/公式/关键帧用参数 `angleDeg`。默认帧 `t=0` 落在扫描起点 0°，于是画面画共线分力 7 N，文字却标 θ=90°；公式把 `cos90°` 与扫描得到的 `7.000 N` 并列。
- **修复**：伪轨迹时间轴锚定用户夹角 —— `θ(t)=fold(θ₀+360°·t/T)`（`fold(a)=a≤180°?a:360°−a`），首帧即 θ₀、全程覆盖 0°~180° 且末帧回到 θ₀；F-θ 曲线改为按 0°→180° 单调独立采样（曲线描述物理关系，不随动画方向）；2D 的 HUD / 公式框 / 信息条一律改读引擎当前扫描角，并单列「θ₀=90° → F₀=5.000 N」。
- **实际值**：HUD `θ=90° F=5.000 N`、公式 `cos90° = 5.000 N`、φ=53.13°；3D 标牌同步为 `θ=90° → F_合=5.00N`（2D/3D 一致）。

### 2.2 热敏/光敏电阻：对数轴静默退化
- **根因**：`drawMiniChart` 先给**线性**量程上下各加 12% 余量，使全正数据（电阻）的 `yMin<0`；随后 `const useLogY = logY && yMin > 0 && yMax > 0` 判定失败，静默回退线性轴 —— 负电阻刻度与「双对数」标题自相矛盾。
- **修复**：新增 `miniChartDomain`，对数轴在**对数空间**留 8% 十倍程余量并保证 `yMin>0`；线性轴保留 `clampYZero`；纵轴按整十进位（10³/10⁴/10⁵…）补数值刻度与横向网格。
- **实际值**：热敏纵轴 `1e4 / 1e5 / 1e6 / 1e7`，光敏 `1e4 / 1e5 / 1e6`，无负值。

### 2.3 光控开关：两条线两套坐标系
- **根因**：曲线退化线性（同上），而临界照度虚线另写死 `log10(0.5)…log10(50000)` 映射 —— 曲线与虚线的坐标系不同。
- **修复**：`miniChartDomain` / `miniChartY` 导出为公共刻度域，曲线与叠加线共用同一份域；光敏电阻的竖阈值线同样改用 `miniChartX`。
- **实际值**：`L_crit=10 lx` 虚线 y=174.67，与 log 域映射完全一致（单测断言误差 <1 px）。

### 2.4 小灯泡伏安特性：量程取错 + 无刻度
- **根因**：`iMax = max(0.1, E/r)` 取的是**短路电流** 12 A，而灯泡曲线峰值 <1 A，曲线被压在图底 8.3%；轴只画轴名不画刻度；工作点用「与扫描点绝对误差 <2%」撞点，交点常找不到。
- **修复**：纵轴量程取曲线数据上限 ×1.15、横轴取到 E；补 6×5 网格与两轴数值刻度（V / A）；负载线按图框上边界裁剪；工作点改**分段线性求根**并画投影虚线 + 坐标标注。
- **实际值**：曲线占图高 87%，工作点 `U=11.08 V, I=0.915 A, P=10.15 W`（独立解 `0.1v²+10.8v−132=0 → v=11.08 V`，一致）。

### 2.5 声音波形：px ↔ m 换算错误导致逐像采样同相
- **根因**：行波快照取 `vPx = ω/k = v = 340` 却当作 **px/s** 使用（`k` 的单位是 m⁻¹，`x` 是像素）。默认 f=440 Hz 时每前进 1 px 对应 1/340 s ≈ 2.94 ms，与周期 2.27 ms 同量级错拍 —— 实际每像素恰好跨约一个周期，采样恒在同一相位，波形退化为直线。
- **修复**：引入 `PX_PER_METER = 40`（与既有 λ 标注 `λ×40` 同口径），`tEng = t − x/(v·PX_PER_METER)`；回退公式同步改为 `sin(k·x/40 − ωt)`；画布明示「横轴: 距离 x（演示比例 1 m = 40 px）」。
- **实际值**：振幅 0.5 px → **40.5 px**（A=0.8×50 px），λ 标注 30.9 px 与曲线周期一致。

### 2.6 卡文迪什 k 滑块：`step: 0`
- **根因**：原生 `input[type=range]` 的 `step=0` 非法，浏览器退化为整数步进；`value=1e-4` 不在 `min + k·1` 网格上，被夹到 min=1e-10。数值框仍显示 1e-4，两者脱节。
- **修复**：`SceneParameter` 增 `scale?: 'linear' | 'log'`；`NumberField` 对数滑块把 0..1000 映射为 `10^(logMin + t·Δlog)`（保留 6 位有效数字），数字输入用 `step="any"`；k 声明 `scale: 'log'` 并保留 `step: 0`（连续可调，已在既有 `parameter-ranges` 门禁登记）。
- **实际值**：滑块 `0..1000`、初始 750（=10⁻⁴）；拖到 0.6 → 7.45e-6，画面/引擎同步更新。

## 3. 系统性审计结果（WP02 条款 2）

| 审计项 | 结论 | 证据/处置 |
| --- | --- | --- |
| 渲染层自算物理量 | 仍有 30 个渲染文件、71 处 `currentTime × Math.*` 组合（含装饰性动画） | 已修 force-composition / sound-waveform 两处「自算与引擎冲突」；其余 A 类迁移属 WP04 视觉重构，未在本阶段强改 |
| 重复计算与硬编码演示数据 | `light-control-switch` 无引擎时用 `sin()×40000` 兜底曲线、`photoresistor` 兜底 `R_dark=1e6` | 保留为「无引擎结果」回退（有引擎时一律消费 charts/maxValues）；已在渲染审计文档标注 |
| SI 与显示单位换算 | 本轮发现 1 处真实错误：声波 px↔m（见 2.5） | 已修；温度/电阻/照度等既有换算复核无异常 |
| 物理量名称/单位/精度/维度 | 图表刻度缺单位与数值（btn 见 2.4） | 小灯泡两轴补 V/A 与数值刻度；miniChart 补十进制刻度 |
| 默认参数与 buildProblem 映射 | 未发现新的静默兜底项 | 新增 `scene-parameter-contract.test.ts`：123 场景 step/量程/默认值 + `buildProblem` 可产出 bodies/constraints、duration>0 |
| 参数变化是否真正影响求解与画面 | force-composition θ 只影响文字、不影响画面（严重） | 已修：θ 改变即改变首帧平行四边形 |
| 对数轴退化 | 通用缺陷（任意 logY 调用点都可能触发） | `miniChartDomain` 统一处理，回归覆盖热敏/光敏/光控 |

## 4. 时长双口径（WP02 条款 3）

`PlaybackPlan` 增 `axisKind: 'physical' | 'demonstration' | 'none'` 与 `axisNote`（含人读换算），播放条显示：

- 物理轴：`物理时间轴 · 引擎求解时长`，tooltip `物理时间轴: 引擎求解时长 T = 7200.00 s ≈ 2.00 h`（卫星轨道默认 120 min）；
- 演示轴：`教学演示时间 · 非物理时刻`，note 区分「时长由场景参数控制」与「引擎仅输出静态占位点，使用 6 s 演示时长」；
- 静态：`静态示意 · 调参更新`。

具名场景处置（**未篡改任何物理量**）：

| 场景 | 引擎时间轴 | 控件口径 | 现标注 |
| --- | --- | --- | --- |
| 水波衍射 | 引擎占位轴远长于演示（WP03 用例断言 `total > duration`） | 参数 `模拟时长`（默认 1 s） | demonstration（参数控制） |
| 全息 | 参数 `模拟时长`（默认 1 s） | 同参数 | demonstration |
| 玻尔 / 油膜 | 0 s（单点静态） | 不提供播放 | static / none |
| 卫星轨道 | 7200 s（120 min 真实积分） | 同引擎 | physical + `≈2.00 h` |

## 5. 分领域独立理论预期测试（WP02 条款 4）

新增 `physics-core/tests/unit/theory-domains.test.ts`（8 describe / 18 it / 约 40 断言，全绿）。所有期望值在测试内用教材公式独立推导，常量取自 `PHYSICS_CONSTANTS`。

| 领域 | 模型 id | 独立理论关系 |
| --- | --- | --- |
| 牛顿力学与运动学 | `projectile` | R=v²sin2θ/g、H=v²sin²θ/2g、v₀=0 时 t=√(2h/g) |
| 能量与动量 | `collision-elastic`、`spring-oscillator` | 动量/动能守恒解析解、T=2π√(m/k)、首过平衡 T/4 |
| 电场/磁场/洛伦兹力 | `uniform-magnetic-field`、`em-combined-field` | r=mv/(qB)、T=2πm/(qB)、速度选择器 v=E/B |
| 电路与电磁感应 | `circuit`、`capacitor-charge`、`em-induction` | I=E/(R+r)、U=E−Ir、τ=RC、ε=NBAω |
| 波动/干涉衍射 | `single-slit`、`interference`、`mechanical-wave` | sinθ₁=λ/a、Δx=λL/d、v=λf |
| 几何光学 | `refraction` | n₁sinθ₁=n₂sinθ₂、sinC=n₂/n₁ |
| 热力学与分子运动 | `gas-law` | 等温 p₁V₁=p₂V₂、等压 V/T 常量 |
| 原子物理 | `bohr-model`、`photoelectric` | Eₙ 由 mₑe⁴/8ε₀²h² 独立推导、E_kmax=hν−W₀、ν₀=W₀/h |

**覆盖率**：18 / 113 个模型（15.9%）纳入独立理论断言；8 / 8 重点领域均有覆盖。
**未覆盖清单**：力学（`uniform-accelerated`、`newton-tube`、`inclined-plane` 未单列）、热学（`melting-curve`、`diffusion`、`brownian-motion`）、原子（`radioactive` 半衰期、`decay-statistics`）、电磁（`mutual-inductance`、`self-inductance`）、光学（`thin-film`、`diffraction-grating`、`polarization-malus`）。偏差记录：玻尔取教材 −13.6 eV 与常量推导 −13.6057 eV 相对差 4.2e-4（非缺陷）；单缝宽度精确 2L·tanθ 与小角近似 2λL/a 差 5e-6。

## 6. 真实计算 / 近似 / 示意 / 装饰的区分（WP02 条款 5）

- **真实求解**：`kind=trajectory/event` 场景，标注「物理时间轴」；数值来自引擎。
- **解析近似**：模型 `meta` 声明 `analytical`，其假设见 `assumptions`（未新增文案）。
- **数值模拟**：Boris / 数值积分场景沿用现有 `warnings`（如 `em-combined` 分辨率检查）。
- **教学示意**：`kind=demo` 标注「教学演示时间 · 非物理时刻」；力合成的扫描轴参数描述改为「教学演示轴，非物理时间」。
- **装饰动画**：水波波前、扩散等纯示意层保留，但不再伪装成物理时间轴（由 demo 口径承接）。
- **非真实比例**：声波横轴显式标注「演示比例 1 m = 40 px」；其余示意比例标注待 WP04 全量梳理（PARTIAL）。

## 7. 回归测试

| 文件 | 用例 | 覆盖 |
| --- | --- | --- |
| `physics-core/tests/unit/force-composition.test.ts` | +5 | 首帧=θ₀、参数变化改变首帧、逐点余弦定理、折返闭合、F-θ 单调 |
| `physics-core/tests/unit/theory-domains.test.ts` | +18 | 8 领域独立理论预期 |
| `visualization/tests/rendering/mini-chart-log-axis.test.ts` | +6 | 对数域余量、负值退化、clampYZero、等十倍程等像素、刻度可读 |
| `visualization/tests/rendering/physics-data-truth.test.ts` | +7 | 声波振幅、横轴标注、灯泡占高与刻度、光控阈值对齐、热敏/光敏无负刻度 |
| `visualization/tests/unit/scene-parameter-contract.test.ts` | +3 | 123 场景参数契约、卡文迪什对数刻度、buildProblem 可产出 |
| `visualization/tests/unit/playback-plan.test.ts` | +4 | 物理轴/演示轴/静态轴口径与人读换算 |

未删除任何断言、未跳过测试、未下调阈值。既有 `parameter-ranges`（step 网格）与 `single-source-coverage`（迁移表 Δ 契约表）门禁保持原样并通过。

## 8. 前后截图

- 修复前：`.wp02-evidence/before/{force-composition-2d,thermistor-2d,photoresistor-2d,light-control-switch-2d,bulb-vi-2d,sound-waveform-2d,cavendish-panel}.png`
- 修复后：`.wp02-evidence/after/` 同名文件 + `force-composition-3d.png`、`force-composition-narrow.png`
- 探针原始数据：`before/report.json`、`after/report.json`、`after/extra.json`

## 9. 测试与性能结果

- `npm run test:core`：**131 文件 / 1294 用例 全绿**
- `npm run test:viz`：**126 文件 / 2266 用例 全绿**
- 合计 3560 用例（基座 3517 → +43）
- `npm run precheck`：**PASS**（tsc 类型检查 / eslint 0 error / prettier / count:check / build / 物理自检 11 层全 PASS）
- 性能：本阶段无性能相关改动，未取新基准（NOT_TESTED，属 WP08）

## 10. Commit / PR / CI / Pages

- 本地分支 `trae/agent-c80f161cb9839f7c`：`053a6a9` fix(physics) WP02 主提交、`05c0061` 证据与报告；未创建 PR（个人维护按约定直接提交）。
- 远端推送：**BLOCKED** —— 沙箱内 `git push` 无 https 凭证；因此 CI 未运行、Pages 未部署、正式站未复验。
- 补丁：`.wp02-evidence/wp02.patch`（`git format-patch 053a6a9` 产物，含源码/测试/文档，不含二进制截图），可在有凭证环境直接 `git am`。

## 11. 未解决项

1. **27 项 A 类「渲染层动态自算」**未全部迁移（水波波前、互感/自感波形、液晶、扩散等），需与 WP04 视觉重构一起做，避免同文件反复改。
2. **窄屏板书整体缩放**（WP01 系统性严重项）与 **3D 取景过小**仍在 WP04/WP05 范围。
3. **时长双口径**仅对 5 个具名场景给出人读文案，其余 demo 场景为通用文案（机制已统一，文案待补）。
4. **理论测试覆盖 15.9% 模型**，未覆盖清单见第 5 节。
5. 「前进一步」在无 `sampleTimes` 的场景仍可能原地不动（WP01 提示项），属播放交互，留给 WP05。
6. 未复验 3D 全量场景（WebGL 读数在纹理中，无法做 DOM 断言）；本轮只对力的合成做了 3D 前后截图对比。
