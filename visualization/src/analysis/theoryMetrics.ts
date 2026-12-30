/**
 * 理论值 / 实验值对照预设（仅覆盖《高中核心》24 节中能明确取到实验量的场景）。
 *
 * 分工：
 *   - `theoretical` 只用**场景参数**按教材公式独立计算，不读引擎诊断值；
 *   - `measured` 只从 **引擎输出序列/轨迹**取读数，用与分析面板同一套采样函数。
 * 两条路径互不共享中间量，因此「相对误差」是真正的两次独立计算之比。
 *
 * 未登记的场景不臆造公式：分析面板回退为「手动输入理论值」，由学生自己填。
 */

import type { SimulationResult } from 'physics-core';
import { estimatePeriod, linearFit, sampleAt, circumradius, type AnalysisSeries } from './chartAnalysis';

export interface MeasureContext {
    result: SimulationResult;
    series: AnalysisSeries[];
    params: Record<string, number>;
}

export interface TheoryMetricPreset {
    id: string;
    label: string;
    unit: string;
    /** 教材公式（纯文本，供面板展示） */
    formula: string;
    /** 理论值：仅由场景参数计算 */
    theoretical: (params: Record<string, number>) => number | null;
    /** 实验值：仅由引擎输出序列/轨迹取数 */
    measured: (ctx: MeasureContext) => number | null;
    /** 相对误差容差，默认 5% */
    tolerance?: number;
}

const G_EARTH = 9.8;
const GM_EARTH = 3.986004418e14;
const R_EARTH_M = 6.371e6;
const PLANCK = 6.62607015e-34;
const ELEMENTARY_CHARGE = 1.602176634e-19;
const GAS_CONSTANT = 8.314;

function findSeries(ctx: MeasureContext, key: string): AnalysisSeries | undefined {
    return ctx.series.find(s => s.key === key);
}

function lastY(series: AnalysisSeries | undefined): number | null {
    return series?.points.at(-1)?.y ?? null;
}

function maxY(series: AnalysisSeries | undefined): number | null {
    if (!series?.points.length) return null;
    let max = -Infinity;
    for (const p of series.points) if (p.y > max) max = p.y;
    return Number.isFinite(max) ? max : null;
}

/** 在 y 轴上取目标值对应的横坐标（线性插值）；用于「下落 h 需要多久」这类测量 */
function xAtY(series: AnalysisSeries | undefined, target: number): number | null {
    if (!series?.points.length) return null;
    const points = series.points;
    let min = Infinity;
    let max = -Infinity;
    for (const point of points) {
        if (point.y < min) min = point.y;
        if (point.y > max) max = point.y;
    }
    // 仿真端点常带 1e-15 量级浮点余量，用 1e-6 相对容差判定「到达目标值」
    const tolerance = Math.max(1e-9, (max - min) * 1e-6);
    for (let i = 0; i < points.length; i++) {
        const point = points[i]!;
        if (Math.abs(point.y - target) <= tolerance) return point.x;
        if (i === 0) continue;
        const prev = points[i - 1]!;
        const a = prev.y - target;
        const b = point.y - target;
        if (a * b < 0) {
            return prev.x + ((target - prev.y) / (point.y - prev.y)) * (point.x - prev.x);
        }
    }
    return null;
}

/** 从轨迹取第 index 个物体的末速度分量 */
function trajectoryVelocity(result: SimulationResult, index: number, axis: 'x' | 'y'): number | null {
    const track = result.trajectories[index];
    const last = track?.at(-1);
    return last ? last.velocity[axis] : null;
}

/** 从轨迹上等距三点估外接圆半径（回旋半径测量） */
function trajectoryCurvatureRadius(result: SimulationResult, index = 0): number | null {
    const track = result.trajectories[index];
    if (!track || track.length < 5) return null;
    const pick = (fraction: number) => {
        const i = Math.min(track.length - 1, Math.max(1, Math.round((track.length - 1) * fraction)));
        return { x: track[i]!.position.x, y: track[i]!.position.y };
    };
    return circumradius(pick(0.25), pick(0.5), pick(0.75));
}

/** 时间轴单位换算：μs → s（仅这类非 SI 横轴需要显式声明） */
function periodInSeconds(series: AnalysisSeries | undefined): number | null {
    if (!series) return null;
    const estimate = estimatePeriod(series);
    if (!estimate) return null;
    if (series.xUnit === 'μs') return estimate.period * 1e-6;
    return estimate.period;
}

const sinDeg = (deg: number) => Math.sin((deg * Math.PI) / 180);
const cosDeg = (deg: number) => Math.cos((deg * Math.PI) / 180);

export const THEORY_METRICS: Record<string, TheoryMetricPreset[]> = {
    projectile: [
        {
            id: 'flight-time',
            label: '飞行时间',
            unit: 's',
            formula: 't = [v₀sinθ + √((v₀sinθ)²+2gh₀)] / g',
            theoretical: p => {
                const v0 = p['v0'];
                const h0 = p['h0'];
                const angle = p['angle'] ?? 0;
                const g = p['g'] ?? G_EARTH;
                if (v0 === undefined || h0 === undefined || g <= 0) return null;
                const v0y = v0 * sinDeg(angle);
                return (v0y + Math.sqrt(v0y * v0y + 2 * g * h0)) / g;
            },
            // 竖直位移 y_t 从 h0 降到 0 的时刻即落地；再在该时刻取水平位移
            measured: ctx => xAtY(findSeries(ctx, 'y_t'), 0)
        },
        {
            id: 'range',
            label: '水平射程',
            unit: 'm',
            formula: 'x = v₀cosθ·t',
            theoretical: p => {
                const v0 = p['v0'];
                const angle = p['angle'] ?? 0;
                const h0 = p['h0'];
                const g = p['g'] ?? G_EARTH;
                if (v0 === undefined || h0 === undefined || g <= 0) return null;
                const v0y = v0 * sinDeg(angle);
                const flight = (v0y + Math.sqrt(v0y * v0y + 2 * g * h0)) / g;
                return v0 * cosDeg(angle) * flight;
            },
            measured: ctx => {
                const landing = xAtY(findSeries(ctx, 'y_t'), 0);
                const x = findSeries(ctx, 'x_t');
                return landing !== null && x ? sampleAt(x, landing) : null;
            }
        }
    ],
    'free-fall': [
        {
            id: 'fall-time',
            label: '下落高度 h 所用时间',
            unit: 's',
            formula: 't = √(2h/g)',
            theoretical: p => {
                const h = p['height'];
                const g = p['g'] ?? G_EARTH;
                return h !== undefined && g > 0 ? Math.sqrt((2 * h) / g) : null;
            },
            measured: ctx => {
                const height = ctx.params['height'];
                if (height === undefined) return null;
                // x_t 的纵轴是竖直位移（向下为负）
                return xAtY(findSeries(ctx, 'x_t'), -height);
            }
        }
    ],
    'uniform-accelerated': [
        {
            id: 'rise-height',
            label: '相对释放点的最大上升高度',
            unit: 'm',
            formula: 'Δh = v₀y²/(2g)',
            theoretical: p => {
                const v0y = p['v0y'];
                const g = p['g'] ?? G_EARTH;
                return v0y !== undefined && g > 0 ? (v0y * v0y) / (2 * g) : null;
            },
            measured: ctx => maxY(findSeries(ctx, 'x_t'))
        }
    ],
    'inclined-plane': [
        {
            id: 'acceleration',
            label: '下滑加速度',
            unit: 'm/s²',
            formula: 'a = g(sinθ − μcosθ)',
            theoretical: p => {
                const theta = p['theta'];
                const mu = p['mu'] ?? 0;
                const g = p['g'] ?? G_EARTH;
                return theta !== undefined ? g * (sinDeg(theta) - mu * cosDeg(theta)) : null;
            },
            measured: ctx => {
                const v = findSeries(ctx, 'v_t');
                return v ? (linearFit(v, 0, 1)?.slope ?? null) : null;
            }
        }
    ],
    collision: [
        {
            id: 'v2-after',
            label: '碰后第二球速度',
            unit: 'm/s',
            formula: "v₂' = 2m₁v₁/(m₁+m₂)（v₂=0）",
            theoretical: p => {
                const m1 = p['m1'];
                const m2 = p['m2'];
                const v1 = p['v1'];
                return m1 !== undefined && m2 !== undefined && v1 !== undefined && m1 + m2 !== 0
                    ? (2 * m1 * v1) / (m1 + m2)
                    : null;
            },
            measured: ctx => trajectoryVelocity(ctx.result, 1, 'x')
        }
    ],
    spring: [
        {
            id: 'period',
            label: '振动周期',
            unit: 's',
            formula: 'T = 2π√(m/k)',
            theoretical: p => {
                const m = p['m'];
                const k = p['k'];
                return m !== undefined && k !== undefined && k > 0 ? 2 * Math.PI * Math.sqrt(m / k) : null;
            },
            measured: ctx => periodInSeconds(findSeries(ctx, 'x_t'))
        }
    ],
    'electric-field': [
        {
            id: 'acceleration',
            label: '电场方向加速度',
            unit: 'm/s²',
            formula: 'a = qE/m',
            theoretical: p => {
                const q = p['charge'];
                const m = p['mass'];
                const ey = p['Ey'];
                if (q === undefined || m === undefined || ey === undefined || m === 0) return null;
                // 场景参数以 ×10⁻⁸ C / ×10⁻⁷ kg 录入
                return (q * 1e-8 * ey) / (m * 1e-7);
            },
            measured: ctx => {
                const track = ctx.result.trajectories[0];
                const last = track?.at(-1);
                return last && last.t > 0 ? last.velocity.y / last.t : null;
            }
        }
    ],
    'magnetic-field': [
        {
            id: 'radius',
            label: '回旋半径',
            unit: 'm',
            formula: 'r = mv/(qB)',
            theoretical: p => {
                const m = p['mass'];
                const q = p['charge'];
                const v0 = p['v0x'];
                const b = p['Bz'];
                if (m === undefined || q === undefined || v0 === undefined || b === undefined) return null;
                const qb = q * 1e-6 * b;
                return qb !== 0 ? (m * 1e-8 * v0) / qb : null;
            },
            measured: ctx => trajectoryCurvatureRadius(ctx.result)
        }
    ],
    'simple-pendulum': [
        {
            id: 'period',
            label: '摆动周期',
            unit: 's',
            formula: 'T = 2π√(L/g)',
            theoretical: p => {
                const l = p['length'];
                const g = p['g'] ?? G_EARTH;
                return l !== undefined && g > 0 ? 2 * Math.PI * Math.sqrt(l / g) : null;
            },
            measured: ctx => periodInSeconds(findSeries(ctx, 'theta_t'))
        }
    ],
    'mechanical-wave': [
        {
            id: 'wave-speed',
            label: '波速',
            unit: 'm/s',
            formula: 'v = λf',
            theoretical: p => {
                const wavelength = p['wavelength'];
                const frequency = p['frequency'];
                return wavelength !== undefined && frequency !== undefined ? wavelength * frequency : null;
            },
            measured: ctx => lastY(findSeries(ctx, 'v_t'))
        }
    ],
    'lc-oscillator': [
        {
            id: 'period',
            label: '振荡周期',
            unit: 's',
            formula: 'T = 2π√(LC)',
            theoretical: p => {
                const c = p['C'];
                const l = p['Lind'];
                return c !== undefined && l !== undefined && c > 0 && l > 0
                    ? 2 * Math.PI * Math.sqrt(l * 1e-6 * c * 1e-12)
                    : null;
            },
            measured: ctx => periodInSeconds(findSeries(ctx, 'x_t'))
        }
    ],
    'circular-motion': [
        {
            id: 'centripetal',
            label: '向心力',
            unit: 'N',
            formula: 'F = mω²r',
            theoretical: p => {
                const m = p['mass'];
                const omega = p['omega'];
                const r = p['radius'];
                return m !== undefined && omega !== undefined && r !== undefined ? m * omega * omega * r : null;
            },
            measured: ctx => lastY(findSeries(ctx, 'F_t'))
        }
    ],
    orbital: [
        {
            id: 'orbit-speed',
            label: '环绕速度',
            unit: 'km/s',
            formula: 'v = √(GM/r)',
            theoretical: p => {
                const altitude = p['altitude'];
                if (altitude === undefined) return null;
                const r = R_EARTH_M + altitude * 1000;
                return Math.sqrt(GM_EARTH / r) / 1000;
            },
            measured: ctx => lastY(findSeries(ctx, 'v_t'))
        }
    ],
    photoelectric: [
        {
            id: 'planck',
            label: '普朗克常量（由 U_c–ν 斜率测得）',
            unit: 'J·s',
            formula: 'h = e·(ΔU_c/Δν)',
            theoretical: () => PLANCK,
            measured: ctx => {
                const uc = findSeries(ctx, 'x_t');
                const fit = uc ? linearFit(uc) : null;
                // 斜率单位 V/THz；1 THz = 1e12 Hz，故 h = e·(dU/dν)/1e12
                return fit ? (fit.slope / 1e12) * ELEMENTARY_CHARGE : null;
            },
            tolerance: 0.02
        }
    ],
    'air-track': [
        {
            id: 'speed',
            label: '滑块速度',
            unit: 'm/s',
            formula: 'v = Δx/Δt',
            theoretical: p => p['v0'] ?? null,
            measured: ctx => lastY(findSeries(ctx, 'v_t'))
        }
    ],
    'newton-second-law': [
        {
            id: 'acceleration',
            label: '小车加速度',
            unit: 'm/s²',
            formula: 'a = F/m',
            theoretical: p => {
                const f = p['force'];
                const m = p['mass'];
                return f !== undefined && m !== undefined && m !== 0 ? f / m : null;
            },
            measured: ctx => {
                const v = findSeries(ctx, 'v_t');
                return v ? (linearFit(v)?.slope ?? null) : null;
            }
        }
    ],
    'force-composition': [
        {
            id: 'resultant',
            label: '合力大小',
            unit: 'N',
            formula: 'F = √(F₁²+F₂²+2F₁F₂cosθ)',
            theoretical: p => {
                const f1 = p['f1'];
                const f2 = p['f2'];
                const angle = p['angleDeg'];
                if (f1 === undefined || f2 === undefined || angle === undefined) return null;
                return Math.sqrt(f1 * f1 + f2 * f2 + 2 * f1 * f2 * cosDeg(angle));
            },
            measured: ctx => {
                const angle = ctx.params['angleDeg'];
                const curve = findSeries(ctx, 'F_theta');
                return angle !== undefined && curve ? sampleAt(curve, angle) : null;
            }
        }
    ],
    'energy-conservation': [
        {
            id: 'mechanical-energy',
            label: '机械能',
            unit: 'J',
            formula: 'E = mgh₀',
            theoretical: p => {
                const m = p['mass'];
                const g = p['g'] ?? G_EARTH;
                const h0 = p['h0'];
                return m !== undefined && h0 !== undefined ? m * g * h0 : null;
            },
            measured: ctx => lastY(findSeries(ctx, 'energy_t'))
        }
    ],
    'galileo-incline': [
        {
            id: 'acceleration',
            label: '沿斜面加速度',
            unit: 'm/s²',
            formula: 'a = g·sinθ',
            theoretical: p => {
                const theta = p['angleDeg'];
                const g = p['gravity'] ?? G_EARTH;
                return theta !== undefined ? g * sinDeg(theta) : null;
            },
            measured: ctx => {
                const angle = ctx.params['angleDeg'];
                const curve = findSeries(ctx, 'theta_a');
                return angle !== undefined && curve ? sampleAt(curve, angle) : null;
            }
        }
    ],
    'resistance-law': [
        {
            id: 'resistance',
            label: '导体电阻',
            unit: 'Ω',
            formula: 'R = ρL/S，S = πd²/4',
            theoretical: p => {
                const l = p['length'];
                const dMm = p['diameter'];
                const material = p['material'] ?? 0;
                const rho = material === 1 ? 1.0e-7 : material === 2 ? 1.1e-6 : 1.68e-8;
                if (l === undefined || dMm === undefined) return null;
                const d = dMm / 1000;
                const s = Math.PI * (d / 2) ** 2;
                return s > 0 ? (rho * l) / s : null;
            },
            measured: ctx => {
                const l = ctx.params['length'];
                const curve = findSeries(ctx, 'x_t');
                return l !== undefined && curve ? sampleAt(curve, l) : null;
            }
        }
    ],
    refraction: [
        {
            id: 'sin-theta2',
            label: '折射角正弦 sinθ₂',
            unit: '',
            formula: 'sinθ₂ = (n₁/n₂)·sinθ₁',
            theoretical: p => {
                const n1 = p['n1'] ?? 1;
                const n2 = p['n2'];
                const angle = p['angle'];
                if (n2 === undefined || n2 === 0 || angle === undefined) return null;
                return (n1 / n2) * sinDeg(angle);
            },
            measured: ctx => {
                const angle = ctx.params['angle'];
                const curve = findSeries(ctx, 'x_t');
                return angle !== undefined && curve ? sampleAt(curve, sinDeg(angle)) : null;
            }
        }
    ],
    'gas-law': [
        {
            id: 'pressure',
            label: '指定体积下的压强',
            unit: 'kPa',
            formula: 'p = nRT/V（等温）',
            theoretical: p => {
                const n = p['n'] ?? 1;
                const t = p['T0'] ?? 273.15;
                const volumeL = 10;
                return (n * GAS_CONSTANT * t) / (volumeL * 1e-3) / 1000;
            },
            measured: ctx => {
                const curve = findSeries(ctx, 'x_t');
                return curve ? sampleAt(curve, 10) : null;
            }
        }
    ]
};

/** 查询某场景登记的理论对照预设（无登记返回空数组） */
export function theoryMetricsOf(sceneId: string): TheoryMetricPreset[] {
    return THEORY_METRICS[sceneId] ?? [];
}
