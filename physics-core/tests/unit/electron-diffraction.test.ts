import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { ElectronDiffractionModel } from '../../src/models/electron-diffraction.js';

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

describe('G20: ElectronDiffraction', () => {
    const m = new ElectronDiffractionModel();
    it('meta', () => {
        expect(m.modelType).toBe('electron-diffraction');
    });
    it('chart', () => {
        const res = m.solve(
            makeProblem('electron-diffraction', {
                electronDiffraction: { accVoltage: 10000, crystalLattice: 0.213 }
            })
        );
        expect(res.charts.x_t).toBeDefined();
        const rings = res.charts.y_t?.points ?? [];
        expect(rings.length).toBeGreaterThanOrEqual(3);
        for (const p of rings) {
            expect(p.y).toBeGreaterThan(0);
        }
        expect(rings[1]!.y).toBeGreaterThan(rings[0]!.y);
    });
    it('#203 低加速电压 U=10V 时截断 2θ≥90° 背散射，绝不输出负半径', () => {
        const low = m.solve(
            makeProblem('electron-diffraction', {
                electronDiffraction: { accVoltage: 10, crystalLattice: 0.213 }
            })
        );
        const rings = low.charts.y_t?.points ?? [];
        expect(rings.every(p => p.y > 0 && Number.isFinite(p.y))).toBe(true);
        expect(low.keyframes[0]!.position.y).toBeGreaterThanOrEqual(0);
        for (const pt of low.trajectories[0] ?? []) {
            expect(pt.position.x).toBeGreaterThanOrEqual(0);
        }
        expect(low.warnings.length).toBeGreaterThan(0);

        // 提高电压 (500V → 20000V)：德布罗意波长变短，第一衍射环半径严格缩小且均为正
        const mid = m.solve(
            makeProblem('electron-diffraction', {
                electronDiffraction: { accVoltage: 500, crystalLattice: 0.213 }
            })
        );
        const high = m.solve(
            makeProblem('electron-diffraction', {
                electronDiffraction: { accVoltage: 20000, crystalLattice: 0.213 }
            })
        );
        const rMid = mid.charts.y_t!.points[0]!.y;
        const rHigh = high.charts.y_t!.points[0]!.y;
        expect(rMid).toBeGreaterThan(rHigh);
        expect(rHigh).toBeGreaterThan(0);
    });
});
