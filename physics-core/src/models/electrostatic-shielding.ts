import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult, TrajectoryPoint, Keyframe, ChartSeries, ExplanationStep } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';
import { PhysicsModelBase } from './base.js';

/**
 * 静电屏蔽模型 — 必修三 第十二章
 *
 * 导体内电场强度处处为零 (静电平衡条件).
 *   封闭空腔在两种状态下都隔绝外场，腔内电荷仍可在腔内产生电场。
 *   本教学装置中，接地后验电器箔片闭合；未接地时用外场和腔内电荷示意张角变化。
 *
 * 扫描 externalField: 0 → E_max 得到 E-θ 曲线 (接地 vs 不接地对比)
 */
export class ElectrostaticShieldingModel extends PhysicsModelBase {
    readonly name = '静电屏蔽';
    readonly version = '1.0.0';
    readonly description = '导体内 E=0; 接地 vs 不接地的屏蔽效果对比';
    readonly modelType = 'electrostatic-shielding' as const;
    readonly assumptions = [
        '导体处于静电平衡状态',
        '导体内部电场严格为零',
        '接地时导体电势为零 (大地为电荷库)',
        '箔片张角与电场剖面使用教学近似；剖面只用于比较不同区域的相对场强'
    ];
    readonly applicableRange = 'externalField: 0 – 1000 V/m; cavityCharge: 0 – 10 μC';
    readonly errorSources = ['实际导体有电阻, 静电平衡需要时间', '边缘效应导致局部电场非零', '接地电阻不理想'];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'isGrounded', description: '是否接地 (0=不接地, 1=接地)', unit: '', required: true, min: 0, max: 1 },
        { name: 'externalField', description: '外部电场强度 (V/m)', unit: 'V/m', required: true, min: 0, max: 1000 },
        { name: 'cavityCharge', description: '空腔内部电荷 (μC)', unit: 'μC', required: false, min: 0, max: 10 }
    ];

    /**
     * 纯场 / 传感器 / 仪器建模: 本文件不读 `problem.bodies`, 结果只由 constraints 与参数决定,
     * 故取消基类「至少需要一个物理物体」这一项要求 (保留参数范围与 NaN/Inf 守卫)。
     * 若将来改成用 bodies 建模, 必须同时删掉本 override 让校验重新生效。
     */
    protected requiresBodies(): boolean {
        return false;
    }

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);

        const c = problem.constraints?.electrostaticShielding;
        if (!c) throw new Error('electrostatic-shielding 模型需要 electrostaticShielding 约束配置');

        const isGrounded: boolean = c.isGrounded;
        const E = c.externalField;
        const cavityChargeMuC = c.cavityCharge ?? 0;
        const sampleCount = problem.timeConfig.sampleCount ?? 50;

        // 导体外壳区间 [0, 5] cm：左金属壁 [0, 1] cm、空腔 (1, 4) cm（中心 2.5 cm）、右金属壁 [4, 5] cm
        const wallLeftOuter = 0;
        const wallLeftInner = 1;
        const wallRightInner = 4;
        const wallRightOuter = 5;
        const cavityCenter = 2.5;

        // 感应电荷（高斯定理）：空腔内电荷 q 在内壁感应 -q；未接地时外壁带 +q，接地时腔内电荷引起的外壁净电荷贡献为 0（不表示外场未引起表面电荷重分布）
        const qInnerMuC = cavityChargeMuC === 0 ? 0 : -cavityChargeMuC;
        const qOuterMuC = isGrounded ? 0 : cavityChargeMuC;

        // 未接地：外壳外表面既受外电场感应又受空腔电荷感应，连接在外壳上的验电器张角随 E 与 q_腔 增大
        // 接地：导体与大地等势 (φ = 0)，外壳验电器箔片张角 = 0
        const thetaUngrounded = Math.min(80, E * 0.08 + cavityChargeMuC * 6); // 80° 封顶
        const thetaGrounded = 0;
        const thetaEffective = isGrounded ? thetaGrounded : thetaUngrounded;

        // 扫描 E: 0 → E_max
        const E_max = E;
        const grounding_effect: ChartSeries = {
            xLabel: '外部电场 E (V/m)',
            yLabel: '箔片张角 θ (°)',
            xUnit: 'V/m',
            yUnit: '°',
            points: Array.from({ length: sampleCount + 1 }, (_, i) => {
                const Ei = (i / sampleCount) * E_max;
                return { x: Ei, y: isGrounded ? 0 : Math.min(80, Ei * 0.08 + cavityChargeMuC * 6) };
            })
        };

        // 沿 x 轴（-2 ~ 8 cm）的相对场强示意：各项按教学刻度混合，并非求解边界条件得到的 V/m。
        // 1) 金属壁 [0, 1] 与 [4, 5]：静电平衡，E 严格为 0
        // 2) 空腔 (1, 4)：外场被完全屏蔽；仅由空腔电荷产生非零软化库仑场
        // 3) 壳外 x < 0 或 x > 5：外电场始终存在（接地不消除外部电场）；
        //    未接地时外壁 +q_腔 产生附加外场，接地时内部电荷对外完全屏蔽
        const cavityFieldAt = (x: number): number => {
            if (cavityChargeMuC <= 0) return 0;
            const r = Math.abs(x - cavityCenter);
            return (cavityChargeMuC * 120) / (r * r + 0.25);
        };
        const outerFieldAt = (x: number): number => {
            const distToShell = x < wallLeftOuter ? wallLeftOuter - x : x - wallRightOuter;
            const eExtX = E * (1 + 0.3 * Math.exp(-distToShell));
            let eCavityOutX = 0;
            if (!isGrounded && cavityChargeMuC > 0) {
                const d = Math.abs(x - cavityCenter);
                const mag = (cavityChargeMuC * 250) / (d * d);
                eCavityOutX = x < cavityCenter ? -mag : mag;
            }
            return Math.abs(eExtX + eCavityOutX);
        };

        let cavityFieldPeak = 0;
        const field_section: ChartSeries = {
            xLabel: '位置 x (cm)',
            yLabel: '相对场强（示意）',
            xUnit: 'cm',
            yUnit: '相对单位',
            points: Array.from({ length: sampleCount + 1 }, (_, i) => {
                const x = (i / sampleCount) * 10 - 2; // -2 ~ 8 cm
                let E_eff: number;
                if ((x >= wallLeftOuter && x <= wallLeftInner) || (x >= wallRightInner && x <= wallRightOuter)) {
                    // 金属导体壁内部：严格 E = 0
                    E_eff = 0;
                } else if (x > wallLeftInner && x < wallRightInner) {
                    // 空腔内部：外场被屏蔽，仅保留空腔电荷产生的电场
                    E_eff = cavityFieldAt(x);
                    if (E_eff > cavityFieldPeak) cavityFieldPeak = E_eff;
                } else {
                    // 导体壳外部：外部电场在接地与未接地时均存在；未接地时叠加外壁 +q_腔 场
                    E_eff = outerFieldAt(x);
                }
                return { x, y: Math.max(0, E_eff) };
            })
        };
        const outerFieldLeft = outerFieldAt(-1);
        const outerFieldRight = outerFieldAt(6);

        // 静态轨迹 (单帧)
        const trajectory: TrajectoryPoint[] = [
            {
                t: 0,
                position: { x: 0, y: 0 },
                velocity: { x: 0, y: 0 },
                kineticEnergy: 0,
                potentialEnergy: 0
            }
        ];

        const keyframes: Keyframe[] = [
            {
                label: isGrounded ? '接地屏蔽 (金属壁 E=0)' : '未接地 (外表面感应)',
                t: 0,
                position: { x: 0, y: 0 },
                velocity: { x: 0, y: 0 },
                description: isGrounded
                    ? `导体接地, 金属壁 E=0, 腔内电荷=${cavityChargeMuC}μC 对外完全屏蔽, 箔片张角=0°`
                    : `导体未接地, 腔内电荷引起的外壁净电荷=${qOuterMuC.toFixed(1)}μC, 箔片张角=${thetaUngrounded.toFixed(1)}°`
            }
        ];

        const steps: ExplanationStep[] = [
            { order: 1, description: '静电平衡条件', formula: 'E_金属壁 = 0', result: '导体金属壁内部电场严格为零' },
            {
                order: 2,
                description: '接地屏蔽',
                formula: '接地 → φ=0, 外表面多余电荷入地',
                result: isGrounded
                    ? '已接地：内外双向屏蔽（外场仍存于壳外）'
                    : '未接地：仅屏蔽外场进入空腔，空腔电荷会影响壳外'
            },
            {
                order: 3,
                description: '箔片张角',
                formula: 'θ ∝ q_外表面',
                calculation: `θ_未接地=${thetaUngrounded.toFixed(1)}°, θ_接地=${thetaGrounded}°`
            },
            {
                order: 4,
                description: '空腔内部电荷影响',
                formula: 'q_内壁 = -q_腔, q_外壁（腔电荷贡献） = (接地 ? 0 : +q_腔)',
                result: `q_腔=${cavityChargeMuC} μC, q_内壁=${qInnerMuC} μC, q_外壁（腔电荷贡献）=${qOuterMuC} μC`
            }
        ];

        return {
            meta: this.makeMeta('analytical'),
            trajectories: [trajectory],
            keyframes,
            charts: { grounding_effect: grounding_effect, field_section: field_section },
            diagnostics: {
                conservedQuantities: [],
                maxValues: {
                    thetaUngrounded,
                    thetaGrounded,
                    thetaEffective,
                    E,
                    isGrounded: isGrounded ? 1 : 0,
                    cavityChargeMuC,
                    qInnerMuC,
                    qOuterMuC,
                    cavityFieldPeak,
                    outerFieldLeft,
                    outerFieldRight
                },
                rangeCheck: { withinRange: E <= 1000, warnings: E > 800 ? ['外部电场强度较大, 空气可能击穿'] : [] }
            },
            explanation: {
                summary: `静电屏蔽: E=${E}V/m, q_腔=${cavityChargeMuC}μC, ${isGrounded ? '已接地 (双向屏蔽)' : '未接地 (仅屏蔽外场入腔)'}, θ=${thetaEffective.toFixed(1)}°`,
                steps,
                formulas: [
                    { name: '静电平衡', formula: 'E_金属壁 = 0', variables: { E: { value: E, unit: 'V/m' } } },
                    { name: '接地屏蔽', formula: '接地 → φ=0, q_外壁（腔电荷贡献）=0', variables: {} }
                ]
            },
            errors: [],
            warnings: []
        };
    }
}
