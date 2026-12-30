import type { ModelType } from '../types/problem.js';
import { MODELS } from '../models/index.js';
import { SolverUnavailableError } from '../errors/index.js';
import type { DiscretizationClass, SolverCapability, SolverKind } from '../types/solver.js';
import { SOLVER_KINDS } from '../types/solver.js';
import { hasGenericOde } from './ode-models.js';

/**
 * WP07 — 求解器能力表（模型 × 算法）单一真源。
 *
 * 三张表回答三个问题：
 *   1. **默认路径现在到底用什么算法**（`native`）—— 由源码审计得出，见
 *      `docs/wp07/SOLVER-MIGRATION-LIST.md` 的逐模型证据；
 *   2. **允许显式切换成什么**（`available`）—— 只有真正被实现、且与模型方程
 *      同源的组合才可切换；其余一律拒绝并给出理由（`disabled` / {@link disabledReason}）；
 *   3. **后续增量打算启用什么**（`planned`）—— 只作迁移路线记录，本增量不可选。
 *
 * 硬约束（`capabilities.test.ts` 会逐条枚举验证，不允许静默缺口）：
 *   - `ModelType` 的每一个取值都有且仅有一条能力记录；
 *   - `native` 非空，`available` 非空且 `available` 含 `native[0]`；
 *   - `available` / `planned` / `disabled` 的键都不重复，且 `disabled` 与 `available` 不相交；
 *   - 对 `SOLVER_KINDS` 中每个 kind：要么 ∈ `available`，要么 {@link disabledReason} 返回非空理由。
 */

/** 模型自述（单一真源：模型类的 `description`），用于生成迁移清单的"适配理由" */
const DESCRIPTIONS = new Map<ModelType, string>(MODELS.map(m => [m.modelType, m.description]));

const descOf = (model: ModelType): string => DESCRIPTIONS.get(model) ?? model;

// ─────────────────────────────────────────────────────────────────────────────
// 类别级禁用理由：没写逐条理由的 (模型, kind) 组合回退到这里。
// 文案必须说明"为什么这个算法在物理/数值上不能套"，而不是"没实现"。
// ─────────────────────────────────────────────────────────────────────────────
const CLASS_DISABLED: Record<DiscretizationClass, Partial<Record<SolverKind, string>>> = {
    'closed-form': {
        euler: '闭式解析解没有状态递推可推进：每个采样点由公式直接求值，套欧拉只会额外引入一阶截断误差',
        rk4: '闭式解析解没有 x″=a(t,x,v) 右端函数可积分，RK4 无处施加；强行套用等于把模型公式重写一遍，破坏单一真源',
        boris: '模型不读电磁场与电荷（无带电粒子状态），Boris 的半步 kick-rotate-kick 是空操作',
        adaptive: '闭式解本身没有离散误差，加密采样不会提高精度（自适应只对数值积分有意义）',
        symplectic: '结果已精确，无辛结构保护对象；套辛积分只会引入本不存在的误差',
        verlet: '无约束多体/近邻相互作用体系，Verlet 不适用',
        'discrete-event': '无随机增量或离散状态转移，事件推进没有事件可触发'
    },
    'static-scan': {
        euler: '该模型无时间演化（参数扫描 / 仪器读数 / 静态示意），没有可推进的状态',
        rk4: '该模型无时间演化，也不存在右端函数，RK4 不适用',
        boris: '无带电粒子在电磁场中的运动状态',
        adaptive: '无时间轴，自适应步长/自适应采样无意义',
        symplectic: '无动力学方程，辛结构无对象',
        verlet: '无约束体系，Verlet 不适用',
        'discrete-event': '读数由参数直接决定，不存在事件源'
    },
    'particle-em': {
        analytical:
            '速度选择器的直线分支是全模型唯一的解析段，按 problem 条件（v=E/B 且初速匹配）自选；显式强制 analytical 会让不满足条件的问题得到错误直线轨迹',
        euler: '电场+磁场耦合下显式欧拉不保证回旋半径与能量守恒，轨迹会随步数螺旋发散',
        rk4: '通用 RK4 不是保磁矩结构，长时回旋会累积相位/半径误差；带电粒子推进须用 Boris 的半步 kick-rotate-kick',
        adaptive: '子步长已由回旋角判据 |q|B·dt/2m ≤ π/4 在 Boris 内部自动加密，无独立自适应积分器',
        symplectic: 'Boris 的磁场旋转本身即精确辛映射，再叠一层辛积分是重复计数',
        verlet: '无约束几何体系，Verlet 不适用',
        'discrete-event': '轨迹是连续演化，无离散事件源'
    },
    'constrained-dynamics': {
        analytical: '约束/大角度动力学没有初等闭式解（小角度或圆轨道近似会伪造周期与轨道半径）',
        euler: '一阶欧拉在振动/轨道系统中能量单调漂移，会伪造"振幅衰减/轨道内落"的教学结论',
        boris: '模型不含电磁场耦合，Boris 的磁场旋转无对象',
        verlet: '现有实现已是 velocity-Verlet（半步速度更新），位置式 Verlet 是同一算法族的重复标签',
        'discrete-event': '演化是连续动力学，没有事件推进语义'
    },
    'stochastic-event': {
        analytical: '随机抽样结果没有闭式解，只有统计期望（单次样本不可用解析式复现）',
        euler: '该模型按随机抽样/事件推进，没有确定性时间步递推可套用欧拉',
        rk4: 'RK4 是确定性单步推进器，无法承载随机增量或随机抽样事件',
        boris: '无电磁场耦合的粒子状态',
        symplectic: '随机过程不保持确定性辛结构',
        verlet: '无约束体系，Verlet 不适用',
        adaptive: '随机过程的误差由样本数而非步长控制，自适应步长不降低统计误差'
    },
    'ode-explicit': {
        boris: '无电磁场耦合，Boris 无对象',
        adaptive: '当前右端函数光滑且步长固定，自适应步长尚未实现（后续增量）',
        symplectic: '该模型可被 RK4/欧拉对照求解；辛积分需专门实现，未纳入本增量最小集',
        verlet: '无约束/近邻体系，Verlet 不适用',
        'discrete-event': '连续演化，无事件源'
    },
    'field-trace': {
        euler: '场线追踪已内置（沿弧长 ds 的显式欧拉），不需要再叠一层时间域欧拉',
        rk4: '场线是空间参数积分而非时间演化，RK4 时间积分器不适用',
        boris: '场线追踪不含粒子运动方程',
        adaptive: '当前按固定弧长步长采样，自适应弧长未实现',
        symplectic: '空间场线无辛结构保护需求',
        verlet: '无约束体系，Verlet 不适用',
        'discrete-event': '无事件源'
    }
};

/** 90 个闭式解析模型（每个采样点由公式直接求值，无跨步递推） */
const CLOSED_FORM: readonly ModelType[] = [
    'ac-current',
    'adiabatic-compression',
    'ampere-force',
    'black-body',
    'bohr-model',
    'capacitor-charge',
    'capillary',
    'cavendish',
    'centrifugal',
    'circuit',
    'collision-elastic',
    'collision-inelastic',
    'cosmic-ray',
    'coulomb-force-explore',
    'current-balance',
    'curve-condition',
    'curve-velocity-direction',
    'diffraction-grating',
    'diffusion',
    'doppler',
    'double-pendulum',
    'eddy-current',
    'electron-diffraction',
    'electroscope',
    'electrostatic-induction',
    'em-damping',
    'em-induction',
    'em-spectrum',
    'em-wave-communication',
    'em-wave-hertz',
    'energy-transformation',
    'fission-chain',
    'force-composition',
    'galileo-incline',
    'gas-law',
    'hall-effect',
    'heat-direction',
    'hologram',
    'inclined-plane',
    'inertia',
    'interference',
    'joule-electrical',
    'joule-mechanical',
    'lc-oscillator',
    'light-control-switch',
    'liquid-crystal',
    'liquid-mixing',
    'load-voltage',
    'magnetic-force',
    'melting-curve',
    'micro-deformation',
    'molecular-force',
    'momentum',
    'moon-earth-test',
    'motion-composition',
    'mutual-inductance',
    'neutron-discovery',
    'newton-second-law',
    'newton-third-law',
    'newton-tube',
    'oil-film',
    'overweight',
    'parallel-plate-capacitor',
    'perpetuum-mobile',
    'photoelectric',
    'photoresistor',
    'polarization',
    'projectile-collision',
    'radiation-deflection',
    'radioactive-decay',
    'reaction-time',
    'reed-switch',
    'refraction',
    'resistance-law',
    'security-alarm',
    'self-inductance',
    'sliding-friction',
    'sound-interference',
    'sound-waveform',
    'strain-gauge',
    'surface-tension',
    'thermistor',
    'thin-film',
    'ticker-timer',
    'transmission-belt',
    'uniform-circular-motion',
    'uniform-electric-field',
    'uniform-magnetic-field',
    'water-diffraction',
    'wetting'
];

/** 8 个无时间演化的模型（仪器读数 / 参数扫描 / 静态示意） */
const STATIC_SCAN: readonly ModelType[] = [
    'center-of-gravity',
    'electrostatic-shielding',
    'faraday-cup',
    'single-slit',
    'resonance',
    'vernier-caliper',
    'micrometer',
    'multimeter'
];

/** 需要逐条声明（专属算法 / 可切换算法 / 子算法说明）的 16 个模型 */
const SPECIAL: readonly SolverCapability[] = [
    {
        model: 'em-combined-field',
        native: ['boris', 'analytical'],
        metaLabel: 'computed',
        available: ['boris'],
        planned: ['euler', 'rk4'],
        disabled: {
            analytical:
                '速度选择器直线分支由模型按 problem 条件自选，无法从外部强制；显式强制 analytical 会让不满足 v=E/B 的问题得到错误直线轨迹',
            adaptive: '子步长判据已在 Boris 内实现（回旋角 ≤ π/4 告警），无独立自适应积分器',
            symplectic: 'Boris 磁场旋转即精确辛映射，重复声明无收益',
            verlet: '无约束几何体系',
            'discrete-event': '轨迹连续演化，无离散事件'
        },
        discretization: 'particle-em',
        rationale:
            '二维匀强电磁复合场：B 为主时用 2D 特化 Boris（半步电场 kick → 精确磁场旋转），满足速度选择器条件时退化为解析直线解',
        notes: 'meta.solver 随 problem 变化：速度选择器且初速匹配 → analytical；否则 numerical(Boris)。3D/非匀强/组合场不在本模型，走 physics/boris3d.ts + composition.ts'
    },
    {
        model: 'vertical-circle',
        native: ['rk4'],
        metaLabel: 'analytical',
        available: ['rk4'],
        planned: ['symplectic', 'adaptive'],
        disabled: {
            analytical: '绳/杆/环约束的大角度圆周运动无初等闭式解（径向约束力分段），必须数值积分',
            euler: '一阶欧拉会让"绳松弛/脱轨"判据提前或滞后触发，改变教学结论',
            boris: '无电磁场耦合',
            verlet: '现有实现是细步 RK4，非 Verlet 族',
            'discrete-event': '脱轨/松绳是连续判据的穿越检测，不是离散事件推进'
        },
        discretization: 'constrained-dynamics',
        rationale: '竖直圆周（绳/杆/环）沿约束做细步 RK4 角变量积分，并在脱轨处切到抛体解析演化',
        notes: 'meta.solver 历史上标为 analytical（本次未改：123 场景与渲染层都读该标签）。实际算法是 RK4 —— 这正是本增量要显式化的口径差异'
    },
    {
        model: 'simple-pendulum',
        native: ['symplectic'],
        metaLabel: 'numerical',
        available: ['symplectic'],
        planned: ['rk4', 'adaptive'],
        disabled: {
            analytical:
                '大摆角下 θ″=−(g/L)sinθ 无初等解；小角度近似会伪造周期（既有模型已实测大摆角周期偏离 2π√(L/g)）',
            euler: '一阶欧拉能量单调漂移，长时会把等幅振动算成衰减',
            boris: '无电磁场耦合',
            verlet: '现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签',
            'discrete-event': '连续振动，无事件源'
        },
        discretization: 'constrained-dynamics',
        rationale: '单摆按 velocity-Verlet 推进角变量并按稳定性自动细分内部子步，长时机械能守恒'
    },
    {
        model: 'orbital',
        native: ['symplectic'],
        metaLabel: 'numerical',
        available: ['symplectic'],
        planned: ['rk4', 'adaptive'],
        disabled: {
            analytical: '开普勒轨道只在二体、无摄动、无碰撞时成立；本模型含中心天体半径与触地截断，需数值推进',
            euler: '一阶欧拉在引力中心场中轨道会虚假进动/内落',
            boris: '无电磁场耦合（引力场不是洛伦兹力）',
            verlet: '现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签',
            'discrete-event': '触地事件已由步内二分插值截断，不需要独立事件积分器'
        },
        discretization: 'constrained-dynamics',
        rationale: '中心引力场用 velocity-Verlet（辛）推进，触地用步内二分插值求事件时刻'
    },
    {
        model: 'forced-vibration',
        native: ['symplectic'],
        metaLabel: 'numerical',
        available: ['symplectic'],
        planned: ['rk4', 'adaptive'],
        disabled: {
            analytical: '受迫阻尼振动虽有稳态解析式，但瞬态+任意初始条件需数值推进；本模型同时产出瞬态轨迹与共振曲线',
            euler: '一阶欧拉在共振附近会放大振幅误差（相位滞后直接改变共振曲线读数）',
            boris: '无电磁场耦合',
            verlet: '现有实现就是 velocity-Verlet，位置式 Verlet 是同一族重复标签',
            'discrete-event': '连续受迫振动，无事件源'
        },
        discretization: 'constrained-dynamics',
        rationale: '受迫阻尼振动按 velocity-Verlet 细分步推进（驱动力随时间显式求值）'
    },
    {
        model: 'mechanical-wave',
        native: ['adaptive'],
        metaLabel: 'analytical',
        available: ['adaptive'],
        planned: [],
        disabled: {
            analytical:
                '时间维虽是闭式行波，但结果的空间采样始终按 λ/8 自适应；把整条结果标成 analytical 会掩盖"采样算法随波长变化"这一事实',
            rk4: '波形是闭式行波，无时间步递推；用 RK4 推进等于把解析波形改成数值解，破坏既有读数',
            euler: '同上：闭式波形无需步进，欧拉只会引入相位误差',
            boris: '无电磁场耦合',
            symplectic: '无动力学方程需要保结构积分',
            verlet: '介质质点位置由波形函数决定，不是约束动力学',
            'discrete-event': '无事件源'
        },
        discretization: 'closed-form',
        rationale: '机械波为闭式行波解，但介质采样点按 λ/8 自适应加密（间距随波长变化），故算法族记为 adaptive',
        notes: '时间维是闭式求值；"adaptive" 指空间采样自适应。固定等间距采样曾让波形退化为折线（#160）'
    },
    {
        model: 'electric-field-lines',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical'],
        planned: [],
        disabled: {
            rk4: '场线是空间弧长参数积分，不是时间演化；RK4 时间积分器不适用',
            boris: '场线追踪不含粒子运动方程',
            adaptive: '弧长步长固定（maxLength/steps），自适应未实现',
            symplectic: '空间场线无辛结构保护需求',
            verlet: '无约束体系',
            'discrete-event': '无事件源'
        },
        discretization: 'field-trace',
        rationale: '场内矢量由库仑叠加闭式求值；场线在 extra 通道由沿弧长 ds 的显式欧拉追踪',
        notes: '主结果（场矢量/读数）是解析的；extra.fieldLines 是欧拉追踪结果。SolverKind 判定以主结果为准'
    },
    {
        model: 'current-magnetic-field',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical'],
        planned: [],
        disabled: {
            rk4: '场线是空间弧长参数积分，不是时间演化',
            boris: '场线追踪不含粒子运动方程',
            adaptive: '弧长步长固定，自适应未实现',
            symplectic: '空间场线无辛结构保护需求',
            verlet: '无约束体系',
            'discrete-event': '无事件源'
        },
        discretization: 'field-trace',
        rationale: '直导线/圆线圈磁场由毕奥–萨伐尔闭式求值；磁感线在 extra 通道按弧长显式欧拉追踪',
        notes: '同 electric-field-lines：主结果解析，extra 中的场线为欧拉追踪'
    },
    {
        model: 'brownian-motion',
        native: ['euler'],
        metaLabel: 'numerical',
        available: ['euler'],
        planned: [],
        disabled: {
            rk4: 'RK4 是确定性推进器，无法承载布朗运动的高斯随机增量（SDE 需 Euler–Maruyama 或 Milstein）',
            boris: '无电磁场耦合',
            adaptive: '随机过程的误差由样本数/粒子数控制，缩小步长不降低统计误差',
            symplectic: '随机过程不保持确定性辛结构',
            verlet: '随机游走无约束体系',
            'discrete-event': '步长固定为 Δt，不是事件推进；粒子数抽样在模型内部完成'
        },
        discretization: 'stochastic-event',
        rationale: '布朗运动用 Euler–Maruyama 固定步推进（高斯增量 σ=√(2DΔt)），是随机微分方程的显式欧拉格式',
        notes: '随机源为确定性种子（可复现），故全场景 golden 对拍稳定'
    },
    {
        model: 'heat-transfer',
        native: ['euler'],
        metaLabel: 'numerical',
        available: ['euler'],
        planned: ['rk4', 'adaptive'],
        disabled: {
            analytical: '辐射散热遵循斯特藩–玻尔兹曼 T⁴ 律，无初等闭式解（导热/对流两支才是解析 exponential）',
            boris: '无电磁场耦合',
            symplectic: '热传导不是哈密顿系统，无辛结构',
            verlet: '无约束体系',
            'discrete-event': '连续温度演化，无事件源'
        },
        discretization: 'ode-explicit',
        rationale: '导热/对流用闭式指数解，辐射支路用 4 子步显式欧拉；整体标签为 numerical',
        notes: '混合算法模型：同一结果的 x_t 三条曲线来自两种算法。映射到 SolverKind 时以"含数值积分的支路"为准'
    },
    {
        model: 'alpha-scattering',
        native: ['discrete-event'],
        metaLabel: 'numerical',
        available: ['discrete-event'],
        planned: [],
        disabled: {
            euler: '运动是随机碰撞参数抽样驱动的离散事件序列，无逐个时间步的确定性递推',
            rk4: '无确定性右端函数可积分',
            boris: '卢瑟福散射用库仑力解析偏转，不用电磁场推进器',
            adaptive: '误差由抽样次数控制，不是步长',
            symplectic: '无哈密顿时间演化需要保结构',
            verlet: '无约束体系'
        },
        discretization: 'stochastic-event',
        rationale: 'α 粒子散射按随机碰撞参数抽样 + 解析偏转逐次推进，属事件驱动的蒙特卡洛',
        notes: '随机源已收敛为确定性伪随机（全仓曾唯一使用 Math.random 的模型，现已可复现）'
    },
    {
        model: 'decay-statistics',
        native: ['discrete-event'],
        metaLabel: 'numerical',
        available: ['discrete-event'],
        planned: [],
        disabled: {
            euler: '统计实验按指数抽样/计数事件推进，无时间步递推',
            rk4: '无右端函数',
            boris: '无电磁场耦合',
            adaptive: '误差由试验次数控制',
            symplectic: '无辛结构',
            verlet: '无约束体系'
        },
        discretization: 'stochastic-event',
        rationale: '衰变统计按随机抽样逐次计数（直方图统计），属离散事件蒙特卡洛'
    },
    {
        model: 'projectile',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical', 'euler', 'rk4'],
        planned: [],
        disabled: {
            boris: '无电磁场耦合（只有恒定重力），Boris 的磁场旋转无对象',
            adaptive: '恒定加速度下 RK4 已达机器精度，自适应步长无收益',
            symplectic: '恒定加速度的辛积分与 RK4 同为精确（y′′′=0），无额外收益',
            verlet: '无约束体系；且 Verlet 对非保守外力无优势',
            'discrete-event': '落地是单次穿越事件（已由 stop 判据处理），不需要事件积分器'
        },
        discretization: 'ode-explicit',
        rationale: '抛体落在通用 ODE 右端登记表内（a=(0,−g)），因此可显式切换 euler/rk4 与解析解对拍',
        notes: '落地截断语义不同：解析路径按 tLand 缩放采样点数，积分路径用 y<groundY 事件停止 —— 对拍时按时刻对齐而非按点序号'
    },
    {
        model: 'uniform-linear',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical', 'euler', 'rk4'],
        planned: [],
        disabled: {
            boris: '无电磁场耦合',
            adaptive: '零加速度下任何积分器都精确，自适应无收益',
            symplectic: '零加速度下无辛结构差异',
            verlet: '无约束体系',
            'discrete-event': '无事件源'
        },
        discretization: 'ode-explicit',
        rationale: '匀速直线 a≡0，用于验证"切换积分器后仍与解析解逐位一致"的基线',
        notes: '欧拉与 RK4 都应给出与解析解在浮点误差内一致的轨迹'
    },
    {
        model: 'spring-oscillator',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical', 'euler', 'rk4'],
        planned: [],
        disabled: {
            boris: '无电磁场耦合',
            adaptive: 'RK4 固定步已足够（简谐振动周期内 20+ 步即达 1e-9 相对误差），自适应步长未实现',
            symplectic: '解析解本身精确；辛积分只在需要长时数值积分时才有优势',
            verlet: '解析解已含阻尼与重力，Verlet 无增益',
            'discrete-event': '无事件源（平衡位置穿越是读数标记，不是事件推进）'
        },
        discretization: 'ode-explicit',
        rationale:
            '弹簧振子的 mẍ=−k(x−x_eq)−cẋ 沿轴可独立写出，故可切换 euler/rk4 与四支解析解（无阻尼/欠阻尼/临界/过阻尼）对拍',
        notes: '阻尼支路：解析解按 dampingType 选四支闭式解；通用积分器则直接对阻尼项做数值推进'
    },
    {
        model: 'uniform-accelerated',
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical'],
        planned: ['euler', 'rk4'],
        disabled: {
            boris: '无电磁场耦合',
            adaptive: '匀变速运动 RK4 已精确，自适应无收益',
            symplectic: '匀变速运动无辛结构差异',
            verlet: '无约束体系',
            'discrete-event': '无事件源'
        },
        discretization: 'closed-form',
        rationale: '匀变速直线/竖直运动为闭式解；待模型公开加速度访问器后即可解锁通用积分器对拍',
        notes: '迁移路线：加速度现在由模型私有 extractAcceleration（重力 / 斜面 / 摩擦三分支）组合，尚无公开右端函数；先抽 accelerationFor(problem) 再登记到 solver/ode-models.ts，否则同一 problem 会出现两套加速度真源'
    }
];

function closedFormCapability(model: ModelType): SolverCapability {
    return {
        model,
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical'],
        planned: [],
        disabled: {},
        discretization: 'closed-form',
        rationale: `闭式解析解（逐采样点公式求值，无跨步递推）：${descOf(model)}`
    };
}

function staticScanCapability(model: ModelType): SolverCapability {
    return {
        model,
        native: ['analytical'],
        metaLabel: 'analytical',
        available: ['analytical'],
        planned: [],
        disabled: {},
        discretization: 'static-scan',
        rationale: `无时间演化的读数/参数扫描/静态示意：${descOf(model)}`
    };
}

/** 全量能力表（114 个模型，顺序 = 闭式组 + 静态组 + 特例组） */
export const CAPABILITIES: readonly SolverCapability[] = [
    ...CLOSED_FORM.map(closedFormCapability),
    ...STATIC_SCAN.map(staticScanCapability),
    ...SPECIAL
];

const BY_MODEL = new Map<ModelType, SolverCapability>(CAPABILITIES.map(c => [c.model, c]));

/** 取模型能力声明 */
export function getCapability(model: ModelType): SolverCapability {
    const cap = BY_MODEL.get(model);
    if (!cap) throw new SolverUnavailableError(model, '*', `模型 ${model} 未在能力表登记，禁止求解`);
    return cap;
}

/**
 * 默认路径（`solveProblem(problem)`）命中的算法 —— 显式路由表的单一真源。
 * 对 `native` 有多个取值的模型（em-combined-field），取第一个作为路由标签。
 */
export function getSolverRoute(model: ModelType): SolverKind {
    return getCapability(model).native[0]!;
}

/** 模型 → 路由算法（供审计、测试与文档导出） */
export const MODEL_SOLVER_ROUTES: Readonly<Record<string, SolverKind>> = Object.freeze(
    Object.fromEntries(CAPABILITIES.map(c => [c.model, c.native[0]!]))
);

/** 该算法是否允许被 `solveProblem(problem, { solver })` 显式选择 */
export function isSolverSelectable(model: ModelType, kind: SolverKind): boolean {
    return getCapability(model).available.includes(kind);
}

/**
 * 禁用理由：先查逐条声明，再查"原理可行但本增量未实现"的 planned，
 * 最后回退到类别级模板。
 *
 * 返回 `undefined` 表示该 kind 未声明禁用（应当只发生在 available 里）。
 */
export function disabledReason(model: ModelType, kind: SolverKind): string | undefined {
    const cap = getCapability(model);
    const explicit = cap.disabled[kind];
    if (explicit) return explicit;
    if (cap.planned.includes(kind)) {
        return `该算法在本模型上原理可行，但本增量未实现/未验证（迁移路线记录在能力表 planned，见 WP07 报告第 4 节）`;
    }
    return CLASS_DISABLED[cap.discretization][kind];
}

/**
 * 校验"该模型可以用该算法显式求解"，不满足时抛出带理由的错误。
 *
 * 额外守卫：`euler` / `rk4` 只有在 `solver/ode-models.ts` 登记了右端函数的模型
 * 上才真正可实现 —— 能力表与登记表不一致时立刻报错，而不是静默降级。
 */
export function assertSolverSelectable(model: ModelType, kind: SolverKind): void {
    if (!SOLVER_KINDS.includes(kind)) {
        throw new SolverUnavailableError(model, String(kind), `未知算法 "${kind}"`);
    }
    const cap = getCapability(model);
    if (!cap.available.includes(kind)) {
        const reason = disabledReason(model, kind) ?? '该模型未开放算法切换';
        throw new SolverUnavailableError(model, kind, `模型 ${model} 禁用 ${kind}：${reason}`);
    }
    if ((kind === 'euler' || kind === 'rk4') && !cap.native.includes(kind) && !hasGenericOde(model)) {
        throw new SolverUnavailableError(
            model,
            kind,
            `模型 ${model} 声明了 ${kind} 但未在 solver/ode-models.ts 登记右端函数（能力表与实现不一致）`
        );
    }
}
