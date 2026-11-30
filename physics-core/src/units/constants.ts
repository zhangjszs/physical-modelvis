import type { Quantity } from '../types/common.js';

function q<U extends string>(value: number, unit: U, symbol: string): Quantity<U> {
    return { value, unit, symbol };
}

/** 常用物理常数 (SI 单位) */
export const PHYSICS_CONSTANTS = {
    /** 重力加速度 (标准值) */
    g: q(9.8, 'm/s²', 'g'),

    /** 重力加速度 (精确值, 用于高精度计算) */
    g_precise: q(9.80665, 'm/s²', 'g'),

    /** 基本电荷 */
    e: q(1.602176634e-19, 'C', 'e'),

    /** 库仑常数 k = 1/(4πε₀) */
    k: q(8.9875517923e9, 'N·m²/C²', 'k'),

    /** 真空介电常数 */
    epsilon0: q(8.8541878128e-12, 'F/m', 'ε₀'),

    /** 真空磁导率 */
    mu0: q(4 * Math.PI * 1e-7, 'T·m/A', 'μ₀'),

    /** 光速 */
    c: q(299792458, 'm/s', 'c'),

    /** 电子质量 */
    electronMass: q(9.1093837015e-31, 'kg', 'mₑ'),

    /** 统一原子质量单位（CODATA 2022） */
    atomicMassUnit: q(1.66053906892e-27, 'kg', 'u'),

    /** 质子质量 */
    protonMass: q(1.67262192369e-27, 'kg', 'mₚ'),

    /** 万有引力常量 G */
    G: q(6.6743e-11, 'N·m²/kg²', 'G'),

    /** 地球质量 */
    earthMass: q(5.9722e24, 'kg', 'Mₑ'),

    /** 地球半径 */
    earthRadius: q(6.371e6, 'm', 'Rₑ'),

    /** 近地轨道高度 (ISS ≈ 400 km) */
    leoAltitude: q(400e3, 'm', 'h_LEO'),

    /** 普朗克常数 h (光电效应/玻尔模型) */
    h: q(6.62607015e-34, 'J·s', 'h'),

    /** 玻尔兹曼常数 k_B (热学/统计力学) */
    kB: q(1.380649e-23, 'J/K', 'k_B'),

    /** 斯特藩-玻尔兹曼常数 σ (黑体辐射) */
    sigmaSB: q(5.670374419e-8, 'W/(m²·K⁴)', 'σ'),

    /** 阿伏伽德罗常数 N_A */
    Na: q(6.02214076e23, 'mol⁻¹', 'N_A'),

    /** 中子质量 (中子发现实验) */
    neutronMass: q(1.67492749804e-27, 'kg', 'n'),

    /**
     * 摩尔气体常量 R (J/(mol·K))
     *
     * CODATA 2018 推荐值。此前 gas-law / adiabatic-compression 各自内联 8.314,
     * 属双源; 统一到此处。理论值 8.314462618…, 教材取 8.314。
     */
    R: q(8.314, 'J/(mol·K)', 'R'),

    /**
     * 水在 20℃ 的表面张力系数 σ_水 (N/m) — IAPWS R1-95
     *
     * #58: 此前引擎 surface-tension/capillary 内联 0.072, 渲染层 constants.ts 取 0.0728,
     * 属跨包双源且取值分歧。统一到此处 (IAPWS 0.0728), 引擎与渲染均引用本条目。
     */
    sigmaWater20C: q(0.0728, 'N/m', 'σ_水'),

    /**
     * 水银在 20℃ 的表面张力系数 σ_水银 (N/m)
     *
     * #58 一并收录, 供引擎 surface-tension/capillary 与渲染层引用 (消除内联 0.487 双源)。
     */
    sigmaMercury20C: q(0.487, 'N/m', 'σ_水银'),

    /**
     * 维恩位移常数 b (m·K) — 维恩位移定律 λ_max·T = b
     *
     * 教材口径 2.898×10⁻³ m·K (CODATA 为 2.897771955×10⁻³)。
     * 与引擎 black-body 及 3D blackBodyRig 现有取值一致 (零数值漂移, #109)。
     */
    bWien: q(2.898e-3, 'm·K', 'b')
} as const;
