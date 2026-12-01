import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { MeltingCurveModel } from '../../src/models/melting-curve.js';

function makeBody(id = 'b1', mass = 1) {
    return { id, mass: { value: mass, unit: 'kg' as const }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
}
function makeProblem(
    modelType: string,
    constraints: Record<string, unknown>,
    bodies: ReturnType<typeof makeBody>[] = [makeBody()]
): PhysicsProblem {
    return {
        id: 'test-' + modelType,
        model: modelType as PhysicsProblem['model'],
        bodies,
        constraints: constraints as unknown as PhysicsProblem['constraints'],
        timeConfig: { duration: 5, sampleCount: 100 },
        environment: {}
    };
}

describe('G6: MeltingCurve', () => {
    const m = new MeltingCurveModel();
    it('meta', () => {
        expect(m.modelType).toBe('melting-curve');
    });
    it('chart', () => {
        expect(
            m.solve(
                makeProblem('melting-curve', { meltingCurve: { mode: 'crystal', meltingPoint: 373, heatingRate: 1 } })
            ).charts.x_t
        ).toBeDefined();
    });

    function heat(initialTemp: number, durationMin: number, mode: 'crystal' | 'noncrystal' = 'crystal') {
        return m.solve(
            makeProblem('melting-curve', {
                meltingCurve: { mode, meltingPoint: 0, heatingRate: 5, durationMin, initialTemp, latentHeat: 334 }
            })
        );
    }

    it('先升温，再在熔点融化，最后继续升温；关键帧与曲线达到同一相变边界', () => {
        const result = heat(-10, 20);
        const points = result.charts.x_t!.points;
        const fractions = result.charts.v_t!.points;
        expect(points[0]).toEqual({ x: 0, y: -10 });
        expect(points.find(p => p.x === 5)?.y).toBe(0);
        expect(fractions.find(p => p.x === 5)?.y).toBeCloseTo(150 / 334, 8);
        const start = result.keyframes.find(k => k.label === '开始熔化')!;
        const end = result.keyframes.find(k => k.label === '完全熔化')!;
        expect(start.t).toBe(120);
        expect(end.t).toBeCloseTo(120 + 334 / (5 / 6));
        expect(fractions.find(p => p.x === 2)?.y).toBe(0);
        expect(fractions.find(p => p.x === end.position.x)?.y).toBe(1);
        expect(points.at(-1)?.y).toBeCloseTo(56.6);
        expect(result.trajectories[0]?.at(-1)?.t).toBe(1200);
    });

    it('初温正好等于熔点、全程落在平台时，液相由零逐渐增加', () => {
        const result = heat(0, 1);
        expect(result.charts.x_t!.points.every(p => p.y === 0)).toBe(true);
        expect(result.charts.v_t!.points[0]?.y).toBe(0);
        expect(result.charts.v_t!.points.at(-1)?.y).toBeCloseTo(50 / 334);
        expect(result.keyframes.map(k => k.label)).toEqual(['起始', '开始熔化', '结束']);
        expect(result.keyframes.map(k => k.t)).toEqual([0, 0, 60]);
    });

    it('未加热到熔点、样品已液化和非晶连续升温均省略晶体相变事件', () => {
        const cold = heat(-10, 1);
        const liquid = heat(1, 1);
        const noncrystal = heat(-10, 20, 'noncrystal');
        for (const result of [cold, liquid, noncrystal]) {
            expect(result.keyframes.map(k => k.label)).toEqual(['起始', '结束']);
        }
        expect(cold.charts.v_t!.points.at(-1)?.y).toBe(0);
        expect(liquid.charts.v_t!.points.at(-1)?.y).toBe(1);
        expect(noncrystal.charts.x_t!.points[100]?.y).toBe(45);
    });
});
