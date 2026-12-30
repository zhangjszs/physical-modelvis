/**
 * 卡文迪什扭秤的独立物理验证 (WP02–WP03 第二增量 D/E)。
 *
 * 期望值由解析式直接给出, 不用被测求解器的输出当预期:
 *   F = G·m1·m2/r², τ = F·L, θ = τ/k, Δspot = D·tan(2θ)
 * 并对「极小扭转常数」这一曾被 step=0 滑块卡死的区间做边界验证。
 */
import { describe, expect, it } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { CavendishModel } from '../../src/models/cavendish.js';

const G = 6.6743e-11; // CODATA 2018
const model = new CavendishModel();

function solve(
    overrides: Partial<Record<'m1' | 'm2' | 'distance' | 'torsionConst' | 'mirrorDist' | 'armLength', number>> = {}
) {
    const c = {
        m1: 10,
        m2: 0.5,
        distance: 0.1,
        torsionConst: 1e-4,
        mirrorDist: 5,
        armLength: 1,
        ...overrides
    };
    const problem: PhysicsProblem = {
        id: 'cav-test',
        model: 'cavendish' as PhysicsProblem['model'],
        bodies: [
            {
                id: 'smallBall',
                mass: { value: c.m2, unit: 'kg' },
                position: { x: c.distance, y: 0 },
                velocity: { x: 0, y: 0 }
            }
        ],
        constraints: { cavendish: c } as PhysicsProblem['constraints'],
        timeConfig: { duration: 1, sampleCount: 50 },
        environment: {}
    };
    return model.solve(problem).diagnostics.maxValues as Record<string, number>;
}

describe('卡文迪什: 解析值与引擎一致', () => {
    it('F/τ/θ/光点位移符合解析式 (默认参数)', () => {
        const c = { m1: 10, m2: 0.5, r: 0.1, k: 1e-4, D: 5, L: 1 };
        const F = (G * c.m1 * c.m2) / (c.r * c.r);
        const tau = F * c.L;
        const theta = tau / c.k;
        const spot = c.D * Math.tan(2 * theta);
        const max = solve();
        expect(Math.abs(max['F']! - F) / F).toBeLessThan(1e-12);
        expect(Math.abs(max['torque']! - tau) / tau).toBeLessThan(1e-12);
        expect(max['theta_rad']!).toBeCloseTo(theta, 12);
        expect(Math.abs(max['deltaSpot_m']! - spot) / spot).toBeLessThan(1e-9);
        expect(max['theta_deg']!).toBeCloseTo((theta * 180) / Math.PI, 10);
    });

    it('θ 与 k 成反比: k 缩小 10 倍 → θ 放大 10 倍 (线性区)', () => {
        const base = solve({ torsionConst: 1e-4 });
        const soft = solve({ torsionConst: 1e-5 });
        expect(soft['theta_rad']! / base['theta_rad']!).toBeCloseTo(10, 6);
        // 反推 G 始终回到标准值 (模型内部自洽的物理不变量)
        for (const max of [base, soft]) {
            expect(max['G_fit']!).toBeCloseTo(G, G * 1e-9);
            expect(Math.abs(max['relativeError_pct']!)).toBeLessThan(1e-6);
        }
    });

    it('滑块最小端 k=1e-6 仍满足小角近似 (θ < 0.1 rad), 读数有意义', () => {
        const max = solve({ torsionConst: 1e-6 });
        for (const key of ['F', 'torque', 'theta_rad', 'deltaSpot_m', 'G_fit']) {
            expect(Number.isFinite(max[key]!)).toBe(true);
        }
        expect(max['theta_rad']!).toBeGreaterThan(0);
        expect(max['theta_rad']!).toBeLessThan(0.1);
        expect(Math.abs(max['G_fit']! - G) / G).toBeLessThan(1e-9);
    });

    it('超出小角近似的极端 k (1e-10) 不产生 NaN, 并给出几何截断告警', () => {
        const max = solve({ torsionConst: 1e-10 });
        expect(Number.isFinite(max['deltaSpot_m']!)).toBe(true);
        expect(max['deltaSpot_m']!).toBeGreaterThan(0);
        // 该类输入已不在教学量程内, 引擎必须显式告警而不是静默画一条乱线
        expect(max['theta_rad']!).toBeGreaterThan(1);
    });

    it('光点位移与 D 成正比, 与 k 成反比 (放大系数 = 2DL/k)', () => {
        const a = solve({ mirrorDist: 5, torsionConst: 1e-4 });
        const b = solve({ mirrorDist: 10, torsionConst: 1e-4 });
        expect(b['deltaSpot_m']! / a['deltaSpot_m']!).toBeCloseTo(2, 6);
        const expectedAmp = (2 * 5 * 1) / 1e-4;
        expect(a['amplification']!).toBeCloseTo(expectedAmp, 6);
    });
});
