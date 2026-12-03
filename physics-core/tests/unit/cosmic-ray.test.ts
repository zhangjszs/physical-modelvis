import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { CosmicRayModel } from '../../src/models/cosmic-ray.js';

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

describe('G23: CosmicRay', () => {
    const m = new CosmicRayModel();
    it('meta', () => {
        expect(m.modelType).toBe('cosmic-ray');
    });
    it('chart', () => {
        expect(
            m.solve(makeProblem('cosmic-ray', { cosmicRay: { altitude: 1000, shieldingMode: 'air' } })).charts.x_t
        ).toBeDefined();
    });

    const solve = (altitude: number, shieldingMode: 'lead' | 'water' | 'air' = 'air', shieldThickness = 50) =>
        m.solve(makeProblem('cosmic-ray', { cosmicRay: { altitude, shieldingMode, shieldThickness } }));

    it('海平面归一，在 1500 m 连续，平流层的通量保持有限量级', () => {
        const flux = (altitude: number) => solve(altitude).diagnostics.maxValues.rateAtAlt;
        expect(flux(0)).toBe(1);
        expect(flux(1501) - flux(1499)).toBeLessThan(0.002);
        expect(flux(1499)).toBeLessThan(flux(1500));
        expect(flux(15000)).toBeGreaterThan(7);
        expect(flux(15000)).toBeLessThan(9);
        // CAPRICE98 积分图 4.14(b) 的高空锚点约为 25.6 km / 5.8、35.4 km / 4.8。
        // 30 km 位于其间，不能突然出现图中没有的跌落。
        expect(flux(30000)).toBeGreaterThan(5);
        expect(flux(30000)).toBeLessThan(5.8);
        expect(flux(30000)).toBeLessThan(flux(15000));
        const chart = solve(15000).charts.x_t!;
        expect(chart.yUnit).toBe('cm⁻²·min⁻¹');
        expect(chart.points.at(-1)).toEqual({ x: 30000, y: flux(30000) });
    });

    it.each([
        ['air', 0.005],
        ['water', 0.01],
        ['lead', 0.12]
    ] as const)('%s 使用一致的厚度单位、透射率与屏蔽后通量', (shielding, mu) => {
        const result = solve(15000, shielding);
        const values = result.diagnostics.maxValues;
        expect(values.rateShielded).toBeCloseTo(values.rateAtAlt * Math.exp(-mu * 50));
        expect(result.charts.y_t!.points.find(p => p.x === 50)?.y).toBeCloseTo(values.transmission, 4);
        expect(solve(15000, shielding, 0).diagnostics.maxValues.transmission).toBe(1);
    });
});
