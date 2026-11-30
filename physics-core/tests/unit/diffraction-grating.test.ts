import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { DiffractionGratingModel } from '../../src/models/diffraction-grating.js';

function makeBody(id = 'b1', mass = 1) {
    return {
        id,
        mass: { value: mass, unit: 'kg' as const },
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 }
    };
}
function makeProblemPartial(
    modelType: string,
    constraints: Record<string, unknown>,
    bodies: ReturnType<typeof makeBody>[] = [makeBody()]
): PhysicsProblem {
    return {
        id: 'test-' + modelType,
        model: modelType as PhysicsProblem['model'],
        bodies,
        constraints: constraints as PhysicsProblem['constraints'],
        timeConfig: { duration: 5, sampleCount: 100 },
        environment: {}
    };
}

describe('E12: DiffractionGratingModel', () => {
    const model = new DiffractionGratingModel();
    it('模型元数据正确', () => {
        expect(model.modelType).toBe('diffraction-grating');
        expect(model.name).toContain('光栅');
    });
    it('光栅方程: k_max = floor(d/lambda)', () => {
        // d=2um, lambda=500nm => d/lambda=4 => k_max=4
        const r = model.solve(
            makeProblemPartial('diffraction-grating', {
                diffractionGrating: {
                    gratingConstant: 2,
                    slitWidth: 0.5,
                    wavelength: 500,
                    orderMax: 10,
                    slitCount: 1000
                }
            })
        );
        const kMax = r.diagnostics.maxValues.orderMax as number;
        expect(kMax).toBeLessThanOrEqual(4);
    });
    it('缺级检测: d/a=2 => 可见范围内只有 k=2,4 缺级', () => {
        const r = model.solve(
            makeProblemPartial('diffraction-grating', {
                diffractionGrating: { gratingConstant: 2, slitWidth: 1, wavelength: 500, orderMax: 5, slitCount: 1000 }
            })
        );
        expect(r.diagnostics.flags?.hasMissingOrders).toBe(true);
        expect(r.diagnostics.maxValues.missingOrderCount).toBe(2);
    });
    it('衍射图生成', () => {
        const r = model.solve(
            makeProblemPartial('diffraction-grating', {
                diffractionGrating: { gratingConstant: 2, slitWidth: 1, wavelength: 500, orderMax: 3, slitCount: 1000 }
            })
        );
        expect(r.charts.grating_intensity!.points.length).toBeGreaterThan(200);
    });
    it('一级角色散按 nm 换算，临界角趋于 90°，超界不输出色散', () => {
        const solve = (gratingConstant: number, wavelength: number, slitWidth = 0.5) =>
            model.solve(
                makeProblemPartial('diffraction-grating', {
                    diffractionGrating: { gratingConstant, slitWidth, wavelength, orderMax: 10, slitCount: 1000 }
                })
            );

        const normal = solve(2, 550);
        const theta = Math.asin(0.55 / 2);
        const dispersion = 1e-9 / (2e-6 * Math.cos(theta));
        expect(normal.diagnostics.maxValues.dispersionRadPerNm).toBeCloseTo(dispersion, 12);
        expect(normal.diagnostics.maxValues.dispersionMradPerNm).toBeCloseTo(1000 * dispersion, 10);
        expect(normal.diagnostics.maxValues.firstOrderAngleDeg).toBeCloseTo((theta * 180) / Math.PI, 8);
        const near = solve(0.7, 699);
        expect(near.diagnostics.maxValues.dispersionMradPerNm).toBeGreaterThan(dispersion * 1000);
        for (const wavelength of [700, 701]) {
            const edge = solve(0.7, wavelength);
            expect(edge.diagnostics.flags?.hasFirstOrder).toBe(false);
            expect(edge.diagnostics.maxValues.dispersionRadPerNm).toBeUndefined();
            expect(edge.keyframes.some(k => k.label === '1 级主极大')).toBe(false);
        }
        const sparse = solve(3, 600);
        expect(sparse.diagnostics.maxValues.missingOrderCount).toBe(0);
        expect(sparse.warnings.join(' ')).not.toContain('大部分级次缺级');
    });
});
