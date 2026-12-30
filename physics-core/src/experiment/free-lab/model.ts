import type { PhysicalModelDescriptor } from '../types.js';

/**
 * WP07 增量 2 — 自由实验台的**物理模型声明**（`ExperimentDefinition.model`）
 *
 * 这里只声明"自由实验台是什么系统"，不含任何求解或渲染代码。求解器读它拿不变量
 * 做诊断，参数面板读它拿范围与单位，报告读它拿方程 —— 三方共用一份声明，
 * 避免"面板说 0.1、模型算 10"这类漂移。
 *
 * 与既有 114 个模型的区别：本模型**不注册**进 `models/index.ts`，`ModelType` 里没有它。
 * 理由见 `types.ts` 顶部注释（旁挂新增，不推倒既有 123 个实验）。
 */

/** 自由实验台的物理模型标识（不是 `ModelType`） */
export const FREE_LAB_MODEL_ID = 'free-lab-mechanics';

/** 不变量声明：诊断层按此逐个求值并判定是否守恒 */
export const FREE_LAB_MODEL: PhysicalModelDescriptor = {
    modelId: FREE_LAB_MODEL_ID,
    version: '1.0.0',
    equation: 'mᵢ·aᵢ = mᵢ·g + Σ弹簧力 + (−c·vᵢ) + 地面法向/摩擦冲量 + 碰撞冲量',
    degreesOfFreedom: 2,
    stateVariables: [
        { name: '位置', symbol: 'r', unit: 'm', description: '质心位置（二维，y 轴向上为正）' },
        { name: '速度', symbol: 'v', unit: 'm/s', description: '质心速度' },
        { name: '质量', symbol: 'm', unit: 'kg', description: '物体质量（决定惯性、动量与能量）' },
        { name: '弹簧伸长', symbol: 'Δx', unit: 'm', description: '|r−锚点| − L₀，胡克定律的自变量' },
        { name: '摩擦因数', symbol: 'μ', unit: '—', description: '地面动摩擦因数，决定滑动减速度 μg' },
        { name: '恢复系数', symbol: 'e', unit: '—', description: '碰撞/触地后法向速度的保留比例' }
    ],
    parameters: [
        {
            path: 'bodies[0].mass',
            label: '物体质量',
            unit: 'kg',
            defaultValue: 1,
            min: 0,
            exclusiveMin: true,
            step: 0.1
        },
        { path: 'bodies[0].position.x', label: '初始水平位置', unit: 'm', defaultValue: 0, step: 0.1 },
        { path: 'bodies[0].position.y', label: '初始高度', unit: 'm', defaultValue: 1, step: 0.1 },
        { path: 'bodies[0].velocity.x', label: '初速度（水平）', unit: 'm/s', defaultValue: 0, step: 0.5 },
        { path: 'bodies[0].velocity.y', label: '初速度（竖直）', unit: 'm/s', defaultValue: 0, step: 0.5 },
        {
            path: 'environment.gravity.value',
            label: '重力加速度',
            unit: 'm/s²',
            defaultValue: 9.8,
            min: 0,
            step: 0.1
        },
        {
            path: 'environment.damping.coefficient',
            label: '线性阻尼系数',
            unit: 'kg/s',
            defaultValue: 0,
            min: 0,
            step: 0.05
        },
        {
            path: 'environment.ground.friction',
            label: '地面动摩擦因数',
            unit: '—',
            defaultValue: 0,
            min: 0,
            step: 0.05
        },
        {
            path: 'springs[0].stiffness',
            label: '弹簧劲度系数',
            unit: 'N/m',
            defaultValue: 0,
            min: 0,
            step: 1
        },
        {
            path: 'springs[0].naturalLength',
            label: '弹簧原长',
            unit: 'm',
            defaultValue: 0.5,
            min: 0,
            step: 0.05
        }
    ],
    invariants: [
        {
            name: '系统总机械能',
            unit: 'J',
            law: '机械能守恒定律（无摩擦、无阻尼、碰撞完全弹性时守恒）',
            kind: 'conditional',
            tolerance: 1e-9
        },
        {
            name: '总动量 x 分量',
            unit: 'kg·m/s',
            law: '动量守恒定律（水平方向无外力时守恒）',
            kind: 'conditional',
            tolerance: 1e-9
        },
        {
            name: '总动量 y 分量',
            unit: 'kg·m/s',
            law: '动量守恒定律（竖直方向无外力/无支撑冲量时守恒）',
            kind: 'conditional',
            tolerance: 1e-9
        }
    ],
    notes:
        '连续受力为常系数项（重力、线性弹簧、线性阻尼）；地面接触与物体碰撞按瞬时冲量处理，' +
        '故动量在无外力方向严格守恒、能量在耗散配置下单调下降。'
};
