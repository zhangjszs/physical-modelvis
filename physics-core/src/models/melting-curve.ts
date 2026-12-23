import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult, TrajectoryPoint, Keyframe, ChartSeries, ExplanationStep } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';
import { PhysicsModelBase } from './base.js';

/**
 * 晶体熔化曲线约束 — 选必三 物质状态
 *
 * 晶体: 在 T_m 处温度不变, 平台
 * 非晶体: 温度连续上升, 无平台
 */
/**
 * 晶体熔化曲线模型 — 选必三 物质状态
 *
 * 物理原理：
 *   晶体: T < T_m 时升温; T = T_m 时不变 (平台); 全部熔化后继续升温
 *   非晶体: 温度连续升高, 无平台 (软化过渡)
 *   加热功率恒定, 平台期间热量用于相变 (Q = m·L)
 */
export class MeltingCurveModel extends PhysicsModelBase {
    readonly name = '晶体熔化曲线';
    readonly version = '1.0.0';
    readonly description = '晶体熔化平台 (T=T_m), 非晶体连续软化';
    readonly modelType = 'melting-curve' as const;
    readonly assumptions = ['加热功率恒定', '热容量在固/液相内恒定', '忽略热损失 (绝热系统)', '熔化潜热恒定'];
    readonly applicableRange = '常见晶体 (冰 0°C, 海波 48°C, 金属 >1000°C)';
    readonly errorSources = [
        '实际加热功率可能有波动',
        '热滞后 (过冷/过热现象)',
        '温度测量点不均匀',
        '样品纯度影响熔点'
    ];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'mode', description: '晶体(crystal)/非晶体(noncrystal)', unit: '', required: true },
        { name: 'meltingPoint', description: '熔点 T_m (°C)', unit: '°C', required: true, min: -50, max: 2000 },
        { name: 'heatingRate', description: '加热速率 (°C/min)', unit: '°C/min', required: true, min: 0.1, max: 50 }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);

        const mc = problem.constraints?.meltingCurve;
        if (!mc) throw new Error('melting-curve 模型需要 meltingCurve 约束配置');

        const mode = mc.mode;
        const Tm = mc.meltingPoint;
        const rate = mc.heatingRate;
        const sampleCount = mc.sampleCount ?? 200;
        const T0 = mc.initialTemp ?? 0;
        const durationMin = mc.durationMin ?? 20;
        const L = mc.latentHeat ?? 334; // J/g (冰)

        // 温度-时间曲线
        const tempCurve: ChartSeries = {
            xLabel: '时间 t (min)',
            yLabel: '温度 T (°C)',
            xUnit: 'min',
            yUnit: '°C',
            points: []
        };
        // 加热功率 (恒定)
        const powerCurve: ChartSeries = {
            xLabel: '时间 t (min)',
            yLabel: '加热功率 P (W)',
            xUnit: 'min',
            yUnit: 'W',
            points: []
        };
        // 相分数 (0=全固, 1=全液)
        const phaseCurve: ChartSeries = {
            xLabel: '时间 t (min)',
            yLabel: '液相分数',
            xUnit: 'min',
            yUnit: '',
            points: []
        };

        const P0 = (rate / 60) * 10; // 示例装置的等效热容量为 10 J/K，样品为 1 g
        const meltsDuringHeating = mode === 'crystal' && T0 <= Tm;
        const meltStartMin = meltsDuringHeating ? (Tm - T0) / rate : 0;
        const tMeltDuration = meltsDuringHeating ? L / P0 : 0;
        const meltEndMin = meltStartMin + tMeltDuration / 60;

        const sampleAt = (tMin: number) => {
            if (mode === 'noncrystal') {
                const temperature = T0 + rate * tMin + 0.01 * rate * tMin * tMin;
                return { temperature, phase: Math.min(1, Math.max(0, (temperature - Tm + 5) / 10)) };
            }
            if (!meltsDuringHeating) return { temperature: T0 + rate * tMin, phase: 1 };
            if (tMin < meltStartMin) return { temperature: T0 + rate * tMin, phase: 0 };
            if (tMin < meltEndMin) {
                return { temperature: Tm, phase: (tMin - meltStartMin) / (tMeltDuration / 60) };
            }
            return { temperature: Tm + rate * (tMin - meltEndMin), phase: 1 };
        };

        const times = new Set(Array.from({ length: sampleCount + 1 }, (_, i) => (durationMin * i) / sampleCount));
        const keyframes: Keyframe[] = [];
        const addEvent = (label: string, tMin: number, description: string) => {
            if (tMin < 0 || tMin > durationMin) return;
            times.add(tMin);
            keyframes.push({
                label,
                t: tMin * 60,
                position: { x: tMin, y: sampleAt(tMin).temperature },
                velocity: { x: 0, y: 0 },
                description
            });
        };

        addEvent('起始', 0, `T₀=${T0}°C, 加热速率 ${rate}°C/min`);
        if (meltsDuringHeating) {
            addEvent('开始熔化', meltStartMin, `T_m=${Tm}°C，开始吸收熔化潜热`);
            addEvent('完全熔化', meltEndMin, `T_m=${Tm}°C，液相分数达到 100%`);
        }
        addEvent('结束', durationMin, `T=${sampleAt(durationMin).temperature.toFixed(1)}°C`);

        // 样品固定在容器内，轨迹只承载工作台秒制播放时钟。
        const trajectory: TrajectoryPoint[] = [];
        for (const tMin of [...times].sort((a, b) => a - b)) {
            const { temperature, phase } = sampleAt(tMin);
            tempCurve.points.push({ x: tMin, y: temperature });
            powerCurve.points.push({ x: tMin, y: P0 });
            phaseCurve.points.push({ x: tMin, y: phase });
            trajectory.push({
                t: tMin * 60,
                position: { x: 0, y: 0 },
                velocity: { x: 0, y: 0 }
            });
        }

        const warnings: string[] = [];
        if (rate > 10) warnings.push('加热速率过快, 温度滞后效应显著');
        if (Tm < 0) warnings.push('熔点低于 0°C, 需低温加热');

        const steps: ExplanationStep[] = [
            {
                order: 1,
                description: mode === 'crystal' ? '晶体熔化特点' : '非晶体熔化特点',
                formula: mode === 'crystal' ? 'T = T_m (平台, 固液共存)' : 'T 连续升高 (无平台)',
                result: mode === 'crystal' ? `温度恒定在 ${Tm}°C, 吸热用于相变` : '温度连续升高, 逐渐软化'
            },
            {
                order: 2,
                description: '加热功率',
                formula: 'P = const',
                calculation: `P = ${P0.toFixed(2)} W, 熔化时间 ≈ ${tMeltDuration.toFixed(1)} s`
            },
            {
                order: 3,
                description: '相变潜热',
                formula: 'Q = m·L',
                calculation: `L = ${L} J/g (示例: 冰 334 J/g)`,
                result: '吸收热量用于破坏晶格, 温度不变'
            }
        ];

        return {
            meta: this.makeMeta('analytical'),
            trajectories: [trajectory],
            keyframes,
            charts: { x_t: tempCurve, y_t: powerCurve, v_t: phaseCurve },
            diagnostics: {
                conservedQuantities: [],
                maxValues: {
                    modeCode: mode === 'crystal' ? 1 : 0,
                    meltingPoint: Tm,
                    heatingRate: rate,
                    initialTemp: T0,
                    durationMin,
                    latentHeat: L,
                    heatingPower: P0,
                    tMeltDuration,
                    meltStartMin: meltsDuringHeating ? meltStartMin : -1,
                    meltEndMin: meltsDuringHeating ? meltEndMin : -1,
                    finalTemp: tempCurve.points[tempCurve.points.length - 1].y,
                    finalPhase: phaseCurve.points[phaseCurve.points.length - 1].y
                },
                rangeCheck: { withinRange: warnings.length === 0, warnings }
            },
            explanation: {
                summary: `熔化曲线: ${mode === 'crystal' ? '晶体' : '非晶体'}, T_m=${Tm}°C, 速率 ${rate}°C/min, 时长 ${durationMin}min`,
                steps,
                formulas: [
                    {
                        name: '加热公式',
                        formula: 'T = T₀ + r·t (T<T_m)',
                        variables: { T0: { value: T0, unit: '°C' }, r: { value: rate, unit: '°C/min' } }
                    },
                    { name: '相变潜热', formula: 'Q = m·L', variables: { L: { value: L, unit: 'J/g' } } }
                ]
            },
            errors: [],
            warnings
        };
    }
}
