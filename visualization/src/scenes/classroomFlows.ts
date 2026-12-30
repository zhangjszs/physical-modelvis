/**
 * 《高中核心》24 节精讲实验 · 12 段教学流程内容（WP06）
 *
 * 组织方式：每节只写**该实验独有**的差异字段（目的、原理、器材、步骤、观察、
 * 关键帧、记录字段、误差来源、拓展判定）；通用 12 段骨架与措辞由
 * `buildTeachingFlow` 统一装配，既保证结构一致，也避免复制粘贴产生的大段空话。
 *
 * 与 `classroomScripts.ts` 的关系：
 *   - 复用既有 5 段脚本的 `goal / demoParams / compareFocus / quizzes / conclusion`；
 *   - 本文件只补 12 段中缺失的差异内容，不另建第二套教学体系。
 */

import type { ClassroomScript } from './classroomScripts';
import type {
    TeachingCheck,
    TeachingFlow,
    TeachingKeyframe,
    TeachingRecordField,
    TeachingSection
} from './teachingFlow';

/** 单节差异字段 */
export interface TeachingSeed {
    purpose: string[];
    principle: string;
    principleItems: string[];
    apparatus: string[];
    procedure: string[];
    controlHint: string;
    observe: string[];
    /** [时刻 s, 名称, 应看到的现象]；静态图表场景统一 t=0 */
    keyframes: Array<[number, string, string]>;
    recordFields: TeachingRecordField[];
    errorSources: string[];
    extensionItems: string[];
    extensionCheck: TeachingCheck;
}

/** 记录字段简写：参数字段（自动填充） */
function paramField(key: string, label: string, unit: string): TeachingRecordField {
    return { key, label, unit, param: key, readonly: true };
}

/** 记录字段简写：学生测量字段 */
function measureField(key: string, label: string, unit: string): TeachingRecordField {
    return { key, label, unit };
}

const TIME_FIELD: TeachingRecordField = { key: 'time', label: '记录时刻', unit: 's', readonly: true };

export const TEACHING_SEEDS: Record<string, TeachingSeed> = {
    projectile: {
        purpose: ['会把平抛分解为水平匀速与竖直自由落体。', '能用等时性解释落地时间与质量无关。'],
        principle: '水平方向不受力做匀速直线运动，竖直方向只受重力做自由落体。',
        principleItems: ['水平：x = v₀t（匀速）', '竖直：y = ½gt²（匀加速）', '两方向独立、时间相同'],
        apparatus: ['斜槽与钢球（仿真抛体发射器）', '水平仪与刻度尺', '频闪照片或光电门', '坐标纸描轨迹'],
        procedure: [
            '用水平仪校准发射方向，记录抛出点高度 h₀。',
            '固定 v₀ 改变高度，测落地时间。',
            '固定高度改变 v₀，测水平射程。',
            '在坐标纸上描点并分解水平与竖直位移。'
        ],
        controlHint: '先固定 v₀ 只改 h₀，再固定 h₀ 只改 v₀，避免两个变量同时变化。',
        observe: ['轨迹为抛物线，水平位移均匀增加。', '竖直位移逐段增大，落地时间与 v₀ 无关。'],
        keyframes: [
            [0, '抛出瞬间', '水平速度最大、竖直速度为零，轨迹开始弯曲。'],
            [1, '飞行中段', '水平间距相等，竖直间距越来越大。'],
            [2, '落地', '竖直位移等于 h₀，水平位移即射程。']
        ],
        recordFields: [
            paramField('h0', '抛出高度', 'm'),
            paramField('v0', '初速度', 'm/s'),
            TIME_FIELD,
            measureField('range', '水平射程', 'm')
        ],
        errorSources: ['抛出点高度测量误差', '发射方向未严格水平', '空气阻力使射程略偏小', '取样时间间隔误差'],
        extensionItems: ['若在月球上（g≈1.6 m/s²）重复实验，射程如何变化？'],
        extensionCheck: {
            question: '同一高度、同一 v₀ 在月球上平抛，与地球相比：',
            options: ['落地时间更长、射程更大', '落地时间更短、射程更小', '落地时间不变'],
            answer: 0,
            explain: 't=√(2h/g) 随 g 减小而增大，射程 x=v₀t 随之增大。'
        }
    },

    'free-fall': {
        purpose: ['确认自由落体是初速为零的匀加速运动。', '会用 Δs = gT² 处理纸带数据。'],
        principle: '只受重力、初速度为零，加速度恒为 g。',
        principleItems: ['v = gt', 'h = ½gt²', '相邻等时位移差 Δs = gT²'],
        apparatus: ['真空管/牛顿管（排除空气阻力）', '重锤与纸带', '打点计时器（50 Hz）', '刻度尺'],
        procedure: [
            '固定打点计时器，竖直释放重锤。',
            '取点迹清晰的纸带，标出连续等时间间隔的点。',
            '量取相邻位移并计算 Δs。',
            '由 Δs = gT² 求 g，与当地值比较。'
        ],
        controlHint: '只改变下落高度验证 t ∝ √h；不要改变计时器频率。',
        observe: ['速度随时间均匀增大。', '位移随时间二次方增大，相邻位移差近似恒定。'],
        keyframes: [
            [0, '释放', '初速度为零，加速度立即为 g。'],
            [1.5, '下落中段', '速度约 14.7 m/s，位移约 11 m。'],
            [3, '下落末段', '速度最大，纸带点距最疏。']
        ],
        recordFields: [
            paramField('height', '下落高度', 'm'),
            TIME_FIELD,
            measureField('gMeasured', '测得重力加速度', 'm/s²')
        ],
        errorSources: ['空气阻力使加速度略小于 g', '打点计时器频率偏差', '纸带与限位孔摩擦', '点迹判读与测量误差'],
        extensionItems: ['若存在恒定空气阻力，v-t 图还是直线吗？'],
        extensionCheck: {
            question: '考虑空气阻力后，自由落体的 v-t 图像：',
            options: ['仍是过原点的直线', '斜率逐渐减小的曲线', '水平直线'],
            answer: 1,
            explain: '阻力随速度增大，合力减小，加速度减小，v-t 斜率逐渐变小并趋于收尾速度。'
        }
    },

    'uniform-accelerated': {
        purpose: ['区分释放高度 h₀、上升高度 Δh 与最高点高度 H。', '会用对称性处理竖直上抛。'],
        principle: '竖直方向加速度恒为 g 向下，上升与下落阶段满足匀变速规律。',
        principleItems: ['v = v₀ − gt', 'y = v₀t − ½gt²', '最高点 v=0、a=g 向下'],
        apparatus: ['竖直发射装置（弹簧枪/抛球机）', '高度标尺', '光电门或高速摄影', '接球缓冲垫'],
        procedure: [
            '设定初速度 v₀y 与释放高度 h₀。',
            '记录上升到最高点的时间与高度。',
            '记录回到释放高度的时间。',
            '改变 v₀y，验证 Δh ∝ v₀y²。'
        ],
        controlHint: '固定 h₀ 只改 v₀y；注意区分「相对上升高度」与「离地高度」。',
        observe: ['上升阶段速度均匀减小，最高点速度为零但加速度仍为 g。', '上升与回落经过同一高度时速率相等。'],
        keyframes: [
            [0, '抛出', '速度向上最大，加速度立即向下。'],
            [1, '最高点', '速度为零，加速度仍为 g。'],
            [2, '回落', '速度反向增大，经过释放高度时速率等于初速率。']
        ],
        recordFields: [
            paramField('v0y', '初速度', 'm/s'),
            paramField('height', '释放高度', 'm'),
            measureField('rise', '最大上升高度', 'm'),
            measureField('tUp', '上升时间', 's')
        ],
        errorSources: ['初速度标定误差', '空气阻力使上升高度偏小', '计时起止判读误差', '释放点高度测量误差'],
        extensionItems: ['若释放点在地面以上 h₀，落地速度由什么决定？'],
        extensionCheck: {
            question: '从高度 h₀ 以 v₀y 上抛，落地速度大小为：',
            options: ['v₀y', '√(v₀y²+2gh₀)', '√(2gh₀)'],
            answer: 1,
            explain: '由 v² = v₀y² + 2g h₀（总位移向下 h₀）得落地速率。'
        }
    },

    'inclined-plane': {
        purpose: ['掌握沿斜面与垂直斜面的正交分解。', '理解 μ=tanθ 的临界条件。'],
        principle: '重力沿斜面分力与摩擦力共同决定加速度。',
        principleItems: ['N = mg cosθ', 'f = μN', 'a = g(sinθ − μcosθ)'],
        apparatus: ['可调倾角斜面', '滑块与砝码', '打点计时器/光电门', '量角器'],
        procedure: [
            '固定倾角 θ，释放滑块，记录 v-t 数据。',
            '由 v-t 斜率求加速度 a。',
            '更换接触面改变 μ，重复测 a。',
            '作 a-(sinθ−μcosθ) 图，检验斜率是否为 g。'
        ],
        controlHint: '改变 μ 时保持 θ 与 m 不变；改变 m 验证 a 与质量无关。',
        observe: ['倾角越大，加速度越大。', 'μ 增大到 tanθ 时滑块匀速下滑。'],
        keyframes: [
            [0, '释放', '速度为零，加速度沿斜面向下。'],
            [1.5, '下滑中段', '速度均匀增大，v-t 为直线。'],
            [3, '到达底端', '速度达到最大后停止。']
        ],
        recordFields: [
            paramField('theta', '倾角', '°'),
            paramField('mu', '动摩擦因数', '—'),
            measureField('a', '实测加速度', 'm/s²')
        ],
        errorSources: ['倾角测量误差', '接触面 μ 不均匀', '滑块与导轨存在额外摩擦', '计时与测速误差'],
        extensionItems: ['若在滑块上再加砝码，a 会变吗？为什么？'],
        extensionCheck: {
            question: '增大滑块质量而保持 θ、μ 不变，下滑加速度：',
            options: ['变大', '不变', '变小'],
            answer: 1,
            explain: '重力分力与摩擦力同时正比于 m，约去后 a 与质量无关。'
        }
    },

    collision: {
        purpose: ['理解一维碰撞的动量守恒。', '区分弹性与非弹性碰撞的动能损失。'],
        principle: '系统合外力为零时总动量守恒；恢复系数 e 描述碰后分离速度。',
        principleItems: ['m₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′', 'e = (v₂′−v₁′)/(v₁−v₂)', 'e=1 动能守恒，e=0 完全非弹性'],
        apparatus: ['气垫导轨/光滑水平面', '两辆小车与挡光片', '光电门测速', '天平测质量'],
        procedure: [
            '测两车质量并安装挡光片。',
            '让车 1 以 v₁ 撞静止的车 2。',
            '用光电门测碰前碰后速度。',
            '改变 e（磁性/粘扣），比较动能损失。'
        ],
        controlHint: '改变 e 时保持质量与初速度不变；改变质量比观察速度交换条件。',
        observe: ['等质量弹性碰撞后两车交换速度。', '完全非弹性碰撞后两车同速，动能损失最大。'],
        keyframes: [
            [0, '碰前', '车 1 匀速接近，车 2 静止。'],
            [0.8, '碰撞瞬间', '动量守恒，速度发生跳变。'],
            [2, '碰后', '弹性碰撞两车分离；非弹性碰撞同速。']
        ],
        recordFields: [
            paramField('m1', '车 1 质量', 'kg'),
            paramField('v1', '碰前速度', 'm/s'),
            paramField('e', '恢复系数', '—'),
            measureField('keLoss', '动能损失', 'J')
        ],
        errorSources: ['导轨未完全水平引入外力', '光电门测的是挡光片平均速度', '碰撞非严格一维', '质量测量误差'],
        extensionItems: ['完全非弹性碰撞中，损失的动能去了哪里？'],
        extensionCheck: {
            question: '等质量完全非弹性碰撞，动能损失比例是：',
            options: ['25%', '50%', '100%'],
            answer: 1,
            explain: '碰后共同速度 v/2，总动能变为原来的 1/2，损失 50%。'
        }
    },

    spring: {
        purpose: ['认识简谐运动的回复力特征。', '验证周期与振幅无关。'],
        principle: '弹簧振子受 F=−kx，加速度与位移成正比且反向。',
        principleItems: ['F = −kx', 'a = −(k/m)x', 'T = 2π√(m/k)'],
        apparatus: ['弹簧（已知 k）', '振子与砝码', '位移传感器/刻度尺', '秒表或光电门'],
        procedure: [
            '测弹簧劲度系数 k。',
            '拉开振幅 A 后释放，记录 x-t。',
            '由 x-t 曲线测周期 T。',
            '改变 m 与 A，分别验证 T∝√m 与 T 与 A 无关。'
        ],
        controlHint: '改变 m 时保持 k、A 不变；改变 A 时保持 m、k 不变。',
        observe: ['位移最大处速度为零、加速度最大。', '平衡位置速度最大、加速度为零。'],
        keyframes: [
            [0, '最大位移', '速度为零，回复力最大。'],
            [1.25, '平衡位置', '速度最大，回复力为零。'],
            [2.5, '反向最大位移', '位移反向，加速度反向。']
        ],
        recordFields: [
            paramField('m', '振子质量', 'kg'),
            paramField('k', '劲度系数', 'N/m'),
            paramField('A', '振幅', 'm'),
            measureField('T', '实测周期', 's')
        ],
        errorSources: ['弹簧质量不可忽略', '存在阻尼使振幅衰减', '位移零点标定误差', '周期计数起止误差'],
        extensionItems: ['若把弹簧剪短一半，k 与 T 如何变化？'],
        extensionCheck: {
            question: '同一振子把弹簧剪短一半（k 变为 2k），周期：',
            options: ['变为原来的 √2/2', '变为原来的 √2 倍', '不变'],
            answer: 0,
            explain: 'T=2π√(m/k)，k 加倍则 T 变为 1/√2，即 √2/2 倍。'
        }
    },

    'electric-field': {
        purpose: ['把电场中的偏转分解为类平抛。', '理解侧移与 q/m 的关系。'],
        principle: '垂直电场方向匀速，平行电场方向匀加速。',
        principleItems: ['a = qE/m', 't = L/v₀', 'y = ½at² = qEL²/(2mv₀²)'],
        apparatus: ['平行板偏转电极', '带电粒子源', '荧光屏', '高压电源与电压表'],
        procedure: [
            '设定加速电压与偏转电压。',
            '记录粒子入射速度 v₀。',
            '测屏上侧移 y。',
            '改变 E 与 v₀，验证 y∝E、y∝1/v₀²。'
        ],
        controlHint: '改变 Ey 时保持 v₀ 与 q/m 不变；改变 v₀ 时保持 E 不变。',
        observe: ['轨迹向电场力方向弯曲，呈类平抛。', '场强越大，侧移越大。'],
        keyframes: [
            [0, '入射', '速度沿板长方向，电场力垂直。'],
            [0.75, '板间', '竖直速度增大，轨迹弯曲。'],
            [1.5, '出射', '侧移 y 由 qEL²/(2mv₀²) 决定。']
        ],
        recordFields: [
            paramField('Ey', '电场强度', 'N/C'),
            paramField('v0x', '入射速度', 'm/s'),
            paramField('charge', '电荷量', '×10⁻⁸ C'),
            measureField('y', '出射侧移', 'm')
        ],
        errorSources: ['边缘场使实际 E 不均匀', '初速度标定误差', '粒子重力未完全忽略', '屏上位置读数误差'],
        extensionItems: ['初动能相同的质子和 α 粒子，侧移之比是多少？'],
        extensionCheck: {
            question: '初动能相同、板长相同，质子与 α 粒子的侧移之比：',
            options: ['1:1', '1:2', '2:1'],
            answer: 1,
            explain: 'y=qEL²/(4Ek)，与 q 成正比；质子 q=e，α 粒子 q=2e，故 1:2。'
        }
    },

    'magnetic-field': {
        purpose: ['会用左手定则判断洛伦兹力方向。', '掌握回旋半径与周期公式。'],
        principle: '洛伦兹力垂直速度、不做功，提供向心力使粒子做匀速圆周运动。',
        principleItems: ['qvB = mv²/r', 'r = mv/(qB)', 'T = 2πm/(qB)'],
        apparatus: ['匀强磁场（亥姆霍兹线圈/永磁体）', '带电粒子源', '云室或荧光屏', '磁场测量仪'],
        procedure: [
            '用高斯计测磁感应强度 B。',
            '让粒子垂直磁场入射，记录圆轨迹。',
            '测轨迹半径 r。',
            '改变 v 与 B，验证 r∝v、r∝1/B。'
        ],
        controlHint: '改变 B 时保持 v 不变；注意周期与速度无关。',
        observe: ['轨迹为圆，速率不变。', 'B 越大，半径越小，周期越短。'],
        keyframes: [
            [0, '入射', '速度与 B 垂直，洛伦兹力指向圆心。'],
            [0.15, '半周', '速度方向反向，速率不变。'],
            [0.3, '整周', '回到入射点，完成一个回旋周期。']
        ],
        recordFields: [
            paramField('Bz', '磁感应强度', 'T'),
            paramField('v0x', '入射速度', 'm/s'),
            measureField('r', '回旋半径', 'm'),
            measureField('T', '回旋周期', 's')
        ],
        errorSources: ['磁场边缘不均匀', '入射方向不严格垂直 B', '轨迹半径读数误差', '粒子能量损失'],
        extensionItems: ['回旋加速器为什么能让粒子反复加速而周期不变？'],
        extensionCheck: {
            question: '粒子速率加倍而 B 不变，回旋周期：',
            options: ['加倍', '减半', '不变'],
            answer: 2,
            explain: 'T=2πm/(qB) 与速率无关；速率加倍时半径同倍增大。'
        }
    },

    'em-combined': {
        purpose: ['理解速度选择器的平衡条件。', '区分电场力与洛伦兹力的方向。'],
        principle: '正交复合场中，qE 与 qvB 平衡时粒子直线通过。',
        principleItems: ['qE = qvB', '选择速度 v = E/B', '反向射入时两力同向，无法直线通过'],
        apparatus: ['正交电场与磁场区域', '带电粒子源', '平行板与磁极', '荧光屏'],
        procedure: [
            '设定 E 与 B，计算 v=E/B。',
            '让粒子以不同 v₀ 入射。',
            '观察是否直线通过。',
            '记录偏离量与 v₀ 的关系。'
        ],
        controlHint: '只改变 v₀，保持 E、B 不变，找出直线通过的临界速度。',
        observe: ['v₀=E/B 时轨迹为直线。', 'v₀ 偏离时轨迹弯曲成摆线。'],
        keyframes: [
            [0, '入射', '电场力与洛伦兹力方向相反。'],
            [0.05, '中段', 'v₀≠E/B 时合力不为零，轨迹弯曲。'],
            [0.1, '出射', '偏离量随 |v₀−E/B| 增大。']
        ],
        recordFields: [
            paramField('Ey', '电场强度', 'N/C'),
            paramField('Bz', '磁感应强度', 'T'),
            paramField('v0x', '入射速度', 'm/s'),
            measureField('vSelect', '选择速度 E/B', 'm/s')
        ],
        errorSources: ['E、B 标定误差', '场区边缘效应', '入射方向偏差', '粒子重力影响'],
        extensionItems: ['速度选择器能选择粒子的电荷正负吗？'],
        extensionCheck: {
            question: '速度选择器能否区分正负电荷？',
            options: ['能，只让正电荷通过', '不能，只选择速度大小与方向', '能，只让负电荷通过'],
            answer: 1,
            explain: 'qE=qvB 中 q 约去，选择条件与电荷量、正负无关。'
        }
    },

    'simple-pendulum': {
        purpose: ['理解小角度简谐近似。', '会用 T²-L 图测重力加速度。'],
        principle: '小角度下回复力 F≈−(mg/L)x，周期 T=2π√(L/g)。',
        principleItems: ['sinθ≈θ=x/L', 'F = −(mg/L)x', 'T = 2π√(L/g)'],
        apparatus: ['细而无弹性的摆线', '金属摆球', '米尺与游标卡尺', '秒表/光电门'],
        procedure: [
            '测摆长 L（线长+球半径）。',
            '使摆角小于 5° 后释放。',
            '测 30~50 次全振动总时间求 T。',
            '改变 L，作 T²-L 图，由斜率求 g。'
        ],
        controlHint: '改变 L 时保持摆角小于 5°；周期与摆球质量无关。',
        observe: ['摆球在最低点速度最大。', 'L 越长周期越大。'],
        keyframes: [
            [0, '释放', '摆角最大、速度为零。'],
            [2.5, '最低点', '速度最大、回复力为零。'],
            [5, '另一侧最高点', '速度为零、加速度最大。']
        ],
        recordFields: [
            paramField('length', '摆长', 'm'),
            paramField('angle', '摆角', '°'),
            measureField('T', '实测周期', 's')
        ],
        errorSources: ['摆长未计摆球半径', '摆角过大偏离简谐近似', '计时起止判读误差', '摆线弹性与空气阻力'],
        extensionItems: ['把单摆搬到月球，周期如何变化？'],
        extensionCheck: {
            question: '同一单摆移到月球（g 变小），周期：',
            options: ['变长', '变短', '不变'],
            answer: 0,
            explain: 'T=2π√(L/g)，g 减小则 T 增大。'
        }
    },

    'mechanical-wave': {
        purpose: ['理解波传播的是振动形式与能量。', '掌握 v=λf。'],
        principle: '介质质点只在平衡位置附近振动，振动状态沿介质传播。',
        principleItems: ['v = λf = λ/T', '质点不随波迁移', '相邻质点存在相位差'],
        apparatus: ['绳波/水波槽', '振源与频率调节器', '刻度尺', '频闪观察装置'],
        procedure: [
            '设定频率 f 与振幅 A。',
            '测相邻同相点距离得波长 λ。',
            '由 v=λf 计算波速。',
            '改变 f，验证 v 不变时 λ 减小。'
        ],
        controlHint: '波速由介质决定；改变 f 只改变 λ。',
        observe: ['质点上下振动，不随波前进。', '波长随频率增大而减小。'],
        keyframes: [
            [0, '起振', '振源开始带动相邻质点。'],
            [1, '传播中', '波形向右平移，质点原地振动。'],
            [3, '稳定', '形成稳定波长 λ 与频率 f。']
        ],
        recordFields: [
            paramField('frequency', '频率', 'Hz'),
            paramField('wavelength', '波长', 'm'),
            paramField('amplitude', '振幅', 'm'),
            measureField('v', '波速', 'm/s')
        ],
        errorSources: ['波长读数误差', '振源频率漂移', '介质不均匀', '边界反射干扰'],
        extensionItems: ['波从绳传到水中，频率、波速、波长谁变？'],
        extensionCheck: {
            question: '波进入另一种介质，保持不变的量是：',
            options: ['波速', '频率', '波长'],
            answer: 1,
            explain: '频率由振源决定；波速由介质决定，波长随 v/f 改变。'
        }
    },

    'lc-oscillator': {
        purpose: ['理解电场能与磁场能的相互转化。', '掌握 T=2π√(LC)。'],
        principle: '电容电荷与电感电流周期性互换，总能量守恒。',
        principleItems: ['q = Q₀cos(ωt)', 'i = −Q₀ω sin(ωt)', 'T = 2π√(LC)'],
        apparatus: ['电容箱与电感线圈', '开关与直流电源', '示波器/电流传感器', '导线'],
        procedure: [
            '给电容充电到 Q₀ 后闭合回路。',
            '用示波器记录 q-t 与 i-t。',
            '由曲线测周期 T。',
            '改变 C 或 L，验证 T∝√(LC)。'
        ],
        controlHint: '改变 C 时保持 L 不变；周期与初始电荷量无关。',
        observe: ['q 最大时 i=0，电场能最大。', 'q=0 时 i 最大，磁场能最大。'],
        keyframes: [
            [0, '充电完成', 'q=Q₀，i=0，电场能最大。'],
            [0, '放电完毕', 'q=0，i 最大，磁场能最大。'],
            [0, '反向充电', 'q=−Q₀，电流反向为零。']
        ],
        recordFields: [
            paramField('C', '电容', 'pF'),
            paramField('Lind', '电感', 'μH'),
            paramField('Q0', '初始电荷量', 'μC'),
            measureField('T', '实测周期', 's')
        ],
        errorSources: ['线圈与导线电阻导致阻尼', '电容标称值误差', '示波器读数误差', '分布电容影响'],
        extensionItems: ['若回路有电阻，能量如何变化？'],
        extensionCheck: {
            question: 'LC 回路中电荷量最大时，电流与磁场能：',
            options: ['电流最大、磁场能最大', '电流为零、磁场能为零', '电流为零、磁场能最大'],
            answer: 1,
            explain: 'q 最大时电场能最大，磁场能为零，故 i=0。'
        }
    },

    'circular-motion': {
        purpose: ['掌握线速度、角速度与周期关系。', '理解向心力是效果力。'],
        principle: '向心力指向圆心，只改变速度方向。',
        principleItems: ['v = ωr', 'a = ω²r = v²/r', 'F = mω²r'],
        apparatus: ['向心力演示器', '小球与细绳', '力传感器', '秒表/光电门'],
        procedure: [
            '固定半径 r，改变 ω，测绳拉力 F。',
            '作 F-ω² 图，斜率应为 mr。',
            '固定 ω，改变 r，验证 F∝r。',
            '观察松手后小球沿切线飞出。'
        ],
        controlHint: '使用控制变量：先固定 r 改 ω，再固定 ω 改 r。',
        observe: ['向心力始终指向圆心，与速度垂直。', 'ω 增大，所需向心力按平方增大。'],
        keyframes: [
            [0, '起点', '速度沿切线，向心力指向圆心。'],
            [1.57, '四分之一周', '速度方向转过 90°，速率不变。'],
            [3.14, '半周', '速度反向，向心力仍指向圆心。']
        ],
        recordFields: [
            paramField('omega', '角速度', 'rad/s'),
            paramField('radius', '半径', 'm'),
            paramField('mass', '质量', 'kg'),
            measureField('F', '向心力', 'N')
        ],
        errorSources: ['绳长与半径测量误差', '转速不稳定', '力传感器零点漂移', '小球非质点'],
        extensionItems: ['细绳突然断开，小球将如何运动？'],
        extensionCheck: {
            question: '向心力突然消失，小球将：',
            options: ['沿切线做匀速直线运动', '沿半径向外飞出', '继续做圆周运动'],
            answer: 0,
            explain: '向心力只改变方向；消失后合力为零，小球沿此时速度方向匀速直线运动。'
        }
    },

    orbital: {
        purpose: ['掌握万有引力提供向心力。', '理解高轨低速大周期。'],
        principle: 'GMm/r² = mv²/r，轨道由速度决定。',
        principleItems: ['v = √(GM/r)', 'T = 2π√(r³/GM)', 'v₁ ≈ 7.9 km/s'],
        apparatus: ['地球-卫星仿真模型', '轨道半径标尺', '速度控制器', '数据记录表'],
        procedure: [
            '设定轨道高度 h，计算 r=R+h。',
            '以 v=√(GM/r) 入射，得到圆轨道。',
            '改变速度因子，观察椭圆轨道。',
            '记录 v 与 T，验证开普勒第三定律。'
        ],
        controlHint: '速度因子=1 为圆轨道；略大于 1 变椭圆远地点，略小于 1 变近地点。',
        observe: ['圆轨道速率恒定。', '高度越大，速率越小、周期越长。'],
        keyframes: [
            [0, '近地点', '速率最大，随后减速上升。'],
            [3600, '远地点', '速率最小，随后加速回落。'],
            [7200, '回归', '完成一圈，周期与 r³ 相关。']
        ],
        recordFields: [
            paramField('altitude', '轨道高度', 'km'),
            paramField('velocityFactor', '速度因子', '—'),
            measureField('v', '环绕速度', 'km/s'),
            measureField('T', '公转周期', 's')
        ],
        errorSources: ['高度与半径换算误差', '忽略地球自转与扁率', '摄动与其他天体影响', '初始速度方向偏差'],
        extensionItems: ['为什么第一宇宙速度既是最大环绕速度又是最小发射速度？'],
        extensionCheck: {
            question: '卫星从低轨变到高轨后：',
            options: ['速度增大、周期变长', '速度减小、周期变长', '速度减小、周期变短'],
            answer: 1,
            explain: 'v=√(GM/r) 随 r 增大而减小；T=2π√(r³/GM) 随 r 增大而增大。'
        }
    },

    photoelectric: {
        purpose: ['理解光电效应的瞬时性与极限频率。', '掌握爱因斯坦方程。'],
        principle: '单光子能量 hν，克服逸出功后成为光电子最大初动能。',
        principleItems: ['Ek = hν − W₀', 'ν₀ = W₀/h', 'eUc = Ek'],
        apparatus: ['光电管', '单色光源与滤光片', '可变电压源', '微电流计'],
        procedure: [
            '用不同频率单色光照射阴极。',
            '测遏止电压 Uc。',
            '作 Uc-ν 图，斜率应为 h/e。',
            '改变光强，观察饱和电流变化。'
        ],
        controlHint: '改变频率看 Uc，改变光强看饱和电流；两者不要混淆。',
        observe: ['Uc-ν 为直线，斜率与材料无关。', '光强增大只提高饱和电流。'],
        keyframes: [
            [0, '低于极限频率', '无论光强多大都无光电流。'],
            [0, '高于极限频率', '立即产生光电子，Uc 随 ν 线性增大。'],
            [0, 'Uc-ν 图', '斜率 h/e，横截距 ν₀。']
        ],
        recordFields: [
            paramField('W0', '逸出功', 'eV'),
            measureField('nu', '入射光频率', 'THz'),
            measureField('Uc', '遏止电压', 'V'),
            measureField('Ek', '最大初动能', 'eV')
        ],
        errorSources: ['滤光片带宽导致频率不纯', '暗电流与反向电流', '接触电势差', '电压读数误差'],
        extensionItems: ['为什么增大光强不能使遏止电压增大？'],
        extensionCheck: {
            question: '增大入射光强度，遏止电压：',
            options: ['增大', '不变', '减小'],
            answer: 1,
            explain: '光强只增加光子数，单光子能量 hν 不变，最大初动能与 Uc 不变。'
        }
    },

    'air-track': {
        purpose: ['理解用平均速度逼近瞬时速度。', '掌握光电门测速原理。'],
        principle: '挡光时间极短时，Δx/Δt 近似等于瞬时速度。',
        principleItems: ['v ≈ Δx/Δt', 'Δx 为挡光片宽度', 'Δt 由光电门记录'],
        apparatus: ['气垫导轨与气泵', '滑块与挡光片', '两个光电门', '数字毫秒计'],
        procedure: [
            '调平导轨，使滑块能静止。',
            '安装已知宽度 Δx 的挡光片。',
            '测滑块通过单个光电门的 Δt。',
            '改变挡光片宽度，比较测得速度。'
        ],
        controlHint: '挡光片越窄，平均速度越接近瞬时速度。',
        observe: ['挡光时间越短，测得速度越稳定。', '滑块近似匀速运动。'],
        keyframes: [
            [0, '释放', '滑块开始匀速运动。'],
            [1, '通过光电门 A', '记录挡光时间 Δt。'],
            [2, '通过光电门 B', '由两门速度差求加速度。']
        ],
        recordFields: [
            paramField('v0', '滑块速度', 'm/s'),
            paramField('flagWidth', '挡光片宽度', 'm'),
            measureField('dt', '挡光时间', 's'),
            measureField('vMeasured', '测得速度', 'm/s')
        ],
        errorSources: ['导轨未完全水平', '挡光片宽度带来的平均效应', '计时器分辨率限制', '气流扰动'],
        extensionItems: ['挡光片越窄越好吗？实际限制是什么？'],
        extensionCheck: {
            question: '挡光片过窄会带来什么问题？',
            options: ['平均速度误差增大', '挡光信号太弱、计时不稳', '滑块会加速'],
            answer: 1,
            explain: '过窄时信号弱、边缘判读与计时抖动增大，需在极限思想与信噪比间取平衡。'
        }
    },

    'hooke-law': {
        purpose: ['探究 F 与伸长量 x 的正比关系。', '会用 F-x 斜率求 k。'],
        principle: '弹性限度内 F=kx。',
        principleItems: ['F = kx', 'x = L − L₀', '斜率 k = ΔF/Δx'],
        apparatus: ['弹簧', '钩码组', '铁架台与刻度尺', '指针'],
        procedure: [
            '测弹簧原长 L₀。',
            '逐次挂 1、2、3、4 个钩码。',
            '记录总长 L 与弹力 F=mg。',
            '作 F-x 图，求斜率 k。'
        ],
        controlHint: '不要超过弹性限度；每次待静止后读数。',
        observe: ['F-x 为过原点直线。', 'k 越大，相同载荷伸长越小。'],
        keyframes: [
            [0, '原长', '未挂钩码，指针在 L₀。'],
            [2, '挂 2 个钩码', '伸长量加倍，弹力加倍。'],
            [4, '挂 4 个钩码', '仍在弹性限度内，F-x 保持线性。']
        ],
        recordFields: [
            paramField('k', '劲度系数', 'N/m'),
            paramField('weightCount', '钩码数', '个'),
            measureField('extension', '伸长量', 'm'),
            measureField('F', '弹力', 'N')
        ],
        errorSources: ['弹簧自身质量', '超过弹性限度后非线性', '刻度尺读数视差', '钩码质量标称误差'],
        extensionItems: ['若弹簧被拉过弹性限度，F-x 图会怎样？'],
        extensionCheck: {
            question: '超过弹性限度后继续拉伸，F-x 图像：',
            options: ['仍为直线', '斜率变大', '偏离直线、斜率减小'],
            answer: 2,
            explain: '塑性形变后同样的力产生更大伸长，曲线向下弯，斜率减小。'
        }
    },

    'newton-second-law': {
        purpose: ['用控制变量法验证 a=F/m。', '理解 a-F 图与 a-1/m 图。'],
        principle: '合外力一定时 a∝F；质量一定时 a∝1/m。',
        principleItems: ['F = ma', 'a = F/m', 'a-F 图为过原点直线'],
        apparatus: ['小车与轨道', '砝码与细绳（滑轮）', '打点计时器', '天平'],
        procedure: [
            '平衡摩擦力。',
            '固定 m，改变 F，测 a。',
            '作 a-F 图，检验斜率是否为 1/m。',
            '固定 F，改变 m，作 a-1/m 图。'
        ],
        controlHint: '必须先平衡摩擦力；砂桶质量远小于小车质量时 F≈mg。',
        observe: ['a-F 为过原点直线。', 'm 增大，a 减小。'],
        keyframes: [
            [0, '释放', '初速度为零，开始匀加速。'],
            [2.5, '中段', '速度线性增大，a 恒定。'],
            [5, '末段', '位移与 t² 成正比。']
        ],
        recordFields: [
            paramField('force', '合外力', 'N'),
            paramField('mass', '小车质量', 'kg'),
            measureField('a', '实测加速度', 'm/s²')
        ],
        errorSources: ['摩擦力未完全平衡', '砂桶质量不可忽略', '细绳与滑轮摩擦', '打点计时器阻力'],
        extensionItems: ['若未平衡摩擦力，a-F 图与横轴交点在哪？'],
        extensionCheck: {
            question: '未平衡摩擦力时，a-F 图像：',
            options: ['仍过原点', '在 F 轴有正截距', '在 a 轴有正截距'],
            answer: 1,
            explain: '需先克服摩擦力才有加速度，故 F 轴上有正截距。'
        }
    },

    'force-composition': {
        purpose: ['理解等效替代与平行四边形定则。', '掌握合力范围。'],
        principle: '两分力按平行四边形定则合成。',
        principleItems: ['F = √(F₁²+F₂²+2F₁F₂cosθ)', '|F₁−F₂| ≤ F ≤ F₁+F₂', 'θ=90° 时 F=√(F₁²+F₂²)'],
        apparatus: ['两个弹簧测力计', '橡皮条与细绳套', '图板与量角器', '刻度尺'],
        procedure: [
            '固定橡皮条一端，用两测力计成角度拉。',
            '记录两分力大小与夹角。',
            '改用一个测力计拉到同一位置。',
            '比较合力与分力的平行四边形关系。'
        ],
        controlHint: '改变夹角时保持两分力大小不变；注意合力范围。',
        observe: ['夹角增大，合力减小。', 'θ=90° 时构成直角三角形。'],
        keyframes: [
            [0, '分力共线', 'θ=0°，合力最大为 F₁+F₂。'],
            [0, '两力垂直', 'θ=90°，F=√(F₁²+F₂²)。'],
            [0, '两力反向', 'θ=180°，合力最小为 |F₁−F₂|。']
        ],
        recordFields: [
            paramField('f1', '分力 F₁', 'N'),
            paramField('f2', '分力 F₂', 'N'),
            paramField('angleDeg', '夹角', '°'),
            measureField('F', '合力', 'N')
        ],
        errorSources: ['测力计零点与校准误差', '夹角读数误差', '结点位置未对齐', '细绳与图板摩擦'],
        extensionItems: ['三个共点力平衡时，任意两力的合力与第三个力什么关系？'],
        extensionCheck: {
            question: '三力平衡时，任意两力的合力与第三力：',
            options: ['大小相等、方向相同', '大小相等、方向相反', '大小无关'],
            answer: 1,
            explain: '平衡条件要求合力为零，故两力合力与第三力等大反向。'
        }
    },

    'energy-conservation': {
        purpose: ['理解动能与势能的相互转化。', '掌握机械能守恒条件。'],
        principle: '只有重力做功时，动能与重力势能之和不变。',
        principleItems: ['Ek + Ep = const', 'mgh = ½mv²', 'ΔEk = −ΔEp'],
        apparatus: ['自由落体装置/摆', '光电门测速', '高度标尺', '天平'],
        procedure: ['测物体质量 m 与释放高度 h。', '测落地速度 v。', '比较 mgh 与 ½mv²。', '改变 h，验证 v=√(2gh)。'],
        controlHint: '确保只有重力做功；有摩擦时机械能不守恒。',
        observe: ['下落过程势能减小、动能增大。', '无摩擦时总机械能保持不变。'],
        keyframes: [
            [0, '释放', '动能为零，势能最大。'],
            [1, '下落中段', '势能减小量等于动能增加量。'],
            [2, '落地', '势能最小，动能最大。']
        ],
        recordFields: [
            paramField('h0', '释放高度', 'm'),
            paramField('mass', '质量', 'kg'),
            measureField('v', '落地速度', 'm/s'),
            measureField('E', '机械能', 'J')
        ],
        errorSources: ['空气阻力做负功', '高度与速度测量误差', '导轨/摆轴摩擦', '物体非质点'],
        extensionItems: ['有摩擦时，减少的机械能去了哪里？'],
        extensionCheck: {
            question: '存在摩擦时，机械能减少量等于：',
            options: ['摩擦力的大小', '克服摩擦力做的功（转化为内能）', '动能增加量'],
            answer: 1,
            explain: '摩擦生热等于克服摩擦力做功，机械能转化为内能。'
        }
    },

    'galileo-incline': {
        purpose: ['体会实验事实加逻辑外推的方法。', '理解力不是维持运动的原因。'],
        principle: '斜面倾角越小加速度越小；外推到水平面则匀速。',
        principleItems: ['a = g sinθ', 'θ→0 时 a→0', '无外力时速度保持不变'],
        apparatus: ['可调对接斜面', '小球', '刻度尺', '光滑轨道'],
        procedure: [
            '让小球从同一高度滚下。',
            '观察它滚上另一斜面的高度。',
            '减小右侧斜面倾角，重复。',
            '外推到倾角为零的情形。'
        ],
        controlHint: '保持释放高度相同；减小右侧倾角观察小球滚得更远。',
        observe: ['小球总能回到接近原高度。', '右侧倾角越小，小球滚得越远。'],
        keyframes: [
            [0, '释放', '小球从左侧斜面由静止滚下。'],
            [0.9, '谷底', '速度最大，随后滚上右侧斜面。'],
            [1.9, '接近原高', '忽略摩擦时几乎回到原高度。']
        ],
        recordFields: [
            paramField('angleDeg', '斜面倾角', '°'),
            paramField('inclineLength', '斜面长度', 'm'),
            measureField('h', '回升高度', 'm'),
            measureField('v', '谷底速度', 'm/s')
        ],
        errorSources: ['摩擦使回升高度偏低', '斜面接缝不平滑', '释放位置误差', '小球非质点'],
        extensionItems: ['如果水平面绝对光滑，小球会停下来吗？'],
        extensionCheck: {
            question: '绝对光滑水平面上，小球将：',
            options: ['慢慢停下', '保持匀速直线运动', '加速前进'],
            answer: 1,
            explain: '无外力时速度不变，这正是牛顿第一定律的惯性推理。'
        }
    },

    'resistance-law': {
        purpose: ['探究 R 与 L、S、材料的关系。', '掌握电阻率测量。'],
        principle: 'R = ρL/S，ρ 由材料与温度决定。',
        principleItems: ['R = ρL/S', 'S = πd²/4', 'R-L 图为过原点直线'],
        apparatus: ['待测导线（不同材料/长度）', '螺旋测微器测直径', '伏安法电路', '电源与电表'],
        procedure: [
            '用螺旋测微器测导线直径 d。',
            '用伏安法测不同长度导线的 R。',
            '作 R-L 图，斜率 k=ρ/S。',
            '更换材料，比较斜率。'
        ],
        controlHint: '测直径要在不同位置多次取平均；改变 L 时保持材料与 d 不变。',
        observe: ['R 与 L 成正比。', '镍铬合金电阻率最大。'],
        keyframes: [
            [0, '短导线', 'R 较小。'],
            [0, '长导线', 'R 随 L 线性增大。'],
            [0, '换材料', '同尺寸下镍铬合金 R 最大。']
        ],
        recordFields: [
            paramField('length', '导线长度', 'm'),
            paramField('diameter', '导线直径', 'mm'),
            measureField('R', '电阻', 'Ω'),
            measureField('rho', '电阻率', 'Ω·m')
        ],
        errorSources: ['直径测量误差被平方放大', '导线发热使 ρ 变化', '接触电阻', '电表内阻影响'],
        extensionItems: ['导线被均匀拉长为 2 倍，电阻变为几倍？'],
        extensionCheck: {
            question: '均匀拉长到 2 倍（体积不变），电阻变为：',
            options: ['2 倍', '4 倍', '1/2'],
            answer: 1,
            explain: 'L 加倍、S 减半，R=ρL/S 变为 4 倍。'
        }
    },

    refraction: {
        purpose: ['掌握斯涅尔定律。', '理解折射率与光速关系。'],
        principle: 'n₁sinθ₁ = n₂sinθ₂。',
        principleItems: ['sinθ₁/sinθ₂ = n₂/n₁', 'n = c/v', '全反射临界角 sinC = 1/n'],
        apparatus: ['半圆形玻璃砖', '激光笔', '量角器', '光屏'],
        procedure: [
            '让激光从空气射入玻璃砖。',
            '记录入射角与折射角。',
            '作 sinθ₁-sinθ₂ 图，斜率 n₂/n₁。',
            '从玻璃射向空气，找临界角。'
        ],
        controlHint: '改变入射角，保持界面与法线标定准确。',
        observe: ['光从空气入玻璃，折射角小于入射角。', '入射角增大，折射角增大。'],
        keyframes: [
            [0, '小角度入射', '折射角明显小于入射角。'],
            [0, '大角度入射', '折射角仍小于入射角。'],
            [0, '反向入射超临界角', '发生全反射。']
        ],
        recordFields: [
            paramField('n1', '入射介质折射率', '—'),
            paramField('n2', '出射介质折射率', '—'),
            paramField('angle', '入射角', '°'),
            measureField('theta2', '折射角', '°')
        ],
        errorSources: ['界面与法线标定误差', '玻璃砖非理想平行', '激光束宽度', '角度读数误差'],
        extensionItems: ['光从玻璃射入空气，入射角增大到多少会全反射？'],
        extensionCheck: {
            question: '光从玻璃(n=1.5)射向空气，临界角约为：',
            options: ['30°', '42°', '56°'],
            answer: 1,
            explain: 'sinC=1/1.5≈0.667，C≈41.8°。'
        }
    },

    'gas-law': {
        purpose: ['掌握玻意耳定律与状态方程。', '理解等温线。'],
        principle: '一定质量理想气体 pV/T = nR。',
        principleItems: ['pV = nRT', '等温 pV = const', 'p-V 图为双曲线'],
        apparatus: ['注射器与压强传感器', '温度计', '密封气体', '数据采集器'],
        procedure: [
            '保持温度不变，逐次压缩气体。',
            '记录 V 与 p。',
            '作 p-V 图与 p-1/V 图。',
            '检验 pV 是否近似恒定。'
        ],
        controlHint: '等温过程要缓慢进行并等待温度稳定。',
        observe: ['体积减小，压强增大。', 'p-1/V 为过原点直线。'],
        keyframes: [
            [0, '大体积', '压强较小。'],
            [0, '中等体积', 'pV 近似不变。'],
            [0, '小体积', '压强显著增大。']
        ],
        recordFields: [
            paramField('p0', '初始压强', 'kPa'),
            paramField('V0', '初始体积', 'L'),
            measureField('V', '当前体积', 'L'),
            measureField('p', '当前压强', 'kPa')
        ],
        errorSources: ['温度波动偏离等温', '密封漏气', '压强传感器零点漂移', '体积读数误差'],
        extensionItems: ['若压缩过快，p-V 图会偏离等温线吗？'],
        extensionCheck: {
            question: '快速压缩气体，p-V 图相对等温线：',
            options: ['重合', '偏上方（温度升高）', '偏下方'],
            answer: 1,
            explain: '压缩做功来不及放热，温度升高，同样体积下压强更大。'
        }
    }
};

/** 由 5 段脚本 + 本文件差异字段装配 12 段流程 */
export function buildTeachingFlow(script: ClassroomScript, seed: TeachingSeed): TeachingFlow {
    const keyframes: TeachingKeyframe[] = seed.keyframes.map(([t, label, expect]) => ({
        t,
        label,
        expect,
        sectionId: 'observe'
    }));
    const recordItems = seed.recordFields.slice(0, 4).map(field => `${field.label}（${field.unit}）`);
    const { paramName, range, count } = script.compareFocus;

    const sections: TeachingSection[] = [
        {
            id: 'purpose',
            title: '目的',
            summary: script.goal,
            items: seed.purpose
        },
        {
            id: 'principle',
            title: '原理',
            summary: seed.principle,
            items: seed.principleItems
        },
        {
            id: 'apparatus',
            title: '器材',
            summary: '器材与仿真场景一一对应，先认清每个部件的作用。',
            items: seed.apparatus
        },
        {
            id: 'procedure',
            title: '步骤',
            summary: '按顺序操作，每一步都能在仿真中复现。',
            items: seed.procedure,
            actions: [
                { kind: 'apply-demo', label: '载入黄金参数' },
                { kind: 'open-analysis', label: '打开分析工具' }
            ]
        },
        {
            id: 'predict',
            title: '预测问题',
            summary: '先写下预测，再载入黄金参数验证；答错会给出典型误区解析。',
            items: ['先独立判断，再动手验证。', '把预测与结果写进实验记录，课后复盘。']
        },
        {
            id: 'control',
            title: '参数控制',
            summary: seed.controlHint,
            items: [
                `对比参数 ${paramName}：${range[0]}~${range[1]}（${count} 组）`,
                '其余参数保持不变（控制变量法）。'
            ],
            actions: [{ kind: 'compare', label: '发起参数对比' }]
        },
        {
            id: 'observe',
            title: '观察现象',
            summary: '按关键帧定位，先描述现象再解释原因。',
            items: seed.observe,
            actions: seed.keyframes.map(([t, label]) => ({ kind: 'seek' as const, label: `帧：${label}`, t }))
        },
        {
            id: 'record',
            title: '数据记录',
            summary: '记录参数与测量值，导出 CSV 进入数据处理。',
            items: recordItems
        },
        {
            id: 'derivation',
            title: '理论推导',
            summary: '从定义式推出可直接检验的关系式。',
            items: script.conclusion.formulas.slice(0, 4)
        },
        {
            id: 'error',
            title: '误差分析',
            summary: '先列全误差来源，再判断哪一项是主因。',
            items: seed.errorSources.slice(0, 4)
        },
        {
            id: 'conclusion',
            title: '实验结论',
            summary: '把现象收敛成可迁移的结论。',
            items: script.conclusion.takeaways.slice(0, 4)
        },
        {
            id: 'extension',
            title: '思考与拓展',
            summary: '把结论迁移到新情境，写出判断依据。',
            items: seed.extensionItems,
            check: seed.extensionCheck
        }
    ];

    return {
        sceneId: script.sceneId,
        sections,
        keyframes,
        recordFields: seed.recordFields,
        errorSources: seed.errorSources
    };
}
