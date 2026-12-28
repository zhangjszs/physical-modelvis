/**
 * 小灯泡工作点的独立物理验证 (第一阶段复查必修 1)。
 *
 * 期望值来自解析式, 不用被测求解器的输出当预期:
 *   灯泡特性  I_bulb(U) = U / (R₀·(1 + α·U))     (R₀ 冷态电阻, α 温度系数)
 *   负载线    I_load(U) = (E − U) / r             (电源内阻 r)
 *   工作点    解 I_bulb(U) = I_load(U)
 *
 * 默认 E=12 V, r=1 Ω, R₀=10 Ω, α=0.01 → U ≈ 11.0085 V, I ≈ 0.9915 A。
 * 旧实现把 r 也写进灯泡特性分母, 渲染层再做曲线∩负载线, 内阻被计入两次,
 * 工作点偏到 (11.08 V, 0.915 A)。
 */
import { describe, expect, it } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { CircuitModel } from '../../src/models/circuit.js';

const model = new CircuitModel();

function solve(emf = 12, internalResistance = 1, resistance = 10) {
    const problem: PhysicsProblem = {
        id: 'bulb-test',
        model: 'circuit' as PhysicsProblem['model'],
        bodies: [{ id: 'wire', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: {
            circuit: { emf, internalResistance, resistors: [{ resistance, connection: 'series' }] }
        } as PhysicsProblem['constraints'],
        timeConfig: { duration: 1, sampleCount: 10 },
        environment: {}
    };
    return model.solve(problem);
}

/** 测试内独立二分: 只用解析式, 不读引擎曲线。 */
function analyticWorkingPoint(E: number, r: number, R0: number, alpha = 0.01): { u: number; i: number } {
    const bulb = (u: number) => u / (R0 * (1 + alpha * u));
    let lo = 0;
    let hi = E;
    for (let k = 0; k < 200; k++) {
        const mid = (lo + hi) / 2;
        if (bulb(mid) - (E - mid) / r < 0) lo = mid;
        else hi = mid;
    }
    const u = (lo + hi) / 2;
    return { u, i: bulb(u) };
}

describe('小灯泡工作点: 内阻只计一次', () => {
    it('默认参数下工作点 ≈ (11.01 V, 0.992 A)', () => {
        const expected = analyticWorkingPoint(12, 1, 10);
        expect(expected.u).toBeCloseTo(11.0085, 3);
        expect(expected.i).toBeCloseTo(0.9915, 3);

        const result = solve();
        const u = result.diagnostics!.maxValues['bulbWorkingU']!;
        const i = result.diagnostics!.maxValues['bulbWorkingI']!;
        expect(Math.abs(u - expected.u)).toBeLessThan(0.005);
        expect(Math.abs(i - expected.i)).toBeLessThan(0.005);
    });

    it('灯泡特性曲线不含内阻: I(E) = E/(R₀(1+αE))', () => {
        const result = solve(12, 1, 10);
        const curve = result.charts!.vx_t!.points;
        const atEmf = curve.reduce((a, b) => (b.x > a.x ? b : a));
        expect(atEmf.x).toBeCloseTo(12, 2);
        expect(atEmf.y).toBeCloseTo(12 / (10 * 1.12), 3);
        // 旧实现 12/(11.2+1)=0.9836, 与正确值 1.0714 相差 8% 量级
        expect(Math.abs(atEmf.y - 0.9836)).toBeGreaterThan(0.05);
    });

    it('工作点落在灯泡特性曲线上 (不是另外造一个点)', () => {
        const result = solve();
        const u = result.diagnostics!.maxValues['bulbWorkingU']!;
        const i = result.diagnostics!.maxValues['bulbWorkingI']!;
        const onCurve = u / (10 * (1 + 0.01 * u));
        expect(Math.abs(onCurve - i)).toBeLessThan(0.002);
        // 且满足负载线
        expect(Math.abs((12 - u) / 1 - i)).toBeLessThan(0.005);
    });

    it('内阻为 0 时退化为 U=E, I=E/R_hot(E)', () => {
        const result = solve(12, 0, 10);
        const u = result.diagnostics!.maxValues['bulbWorkingU']!;
        const i = result.diagnostics!.maxValues['bulbWorkingI']!;
        expect(u).toBeCloseTo(12, 6);
        expect(i).toBeCloseTo(12 / 11.2, 3);
    });
});
