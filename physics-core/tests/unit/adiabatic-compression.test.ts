import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { AdiabaticCompressionModel } from '../../src/models/adiabatic-compression.js';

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

describe('G13: Adiabatic', () => {
    const m = new AdiabaticCompressionModel();
    it('meta', () => {
        expect(m.modelType).toBe('adiabatic-compression');
    });
    it('chart', () => {
        expect(
            m.solve(
                makeProblem('adiabatic-compression', {
                    adiabaticCompression: { initialTemp: 300, compressionRatio: 18 }
                })
            ).charts.x_t
        ).toBeDefined();
    });

    it.each([1, 3, 9, 20, 30])('压缩比 %i 的 p–V、温度和关键帧同一终点，校验单位一致', compressionRatio => {
        const result = m.solve(
            makeProblem('adiabatic-compression', {
                adiabaticCompression: { initialTemp: 300, compressionRatio }
            })
        );
        const initialVolumeL = (8.314 * 300) / 101.3;
        const pressure = 101.3 * compressionRatio ** 1.4;
        const temperature = 300 * compressionRatio ** 0.4;
        const end = result.charts.y_t!.points.at(-1)!;
        expect(end.x).toBeCloseTo(initialVolumeL / compressionRatio, 6);
        expect(end.y).toBeCloseTo(pressure, 9);
        expect(result.keyframes.at(-1)?.position).toEqual(end);
        expect(result.charts.x_t!.points.at(-1)!.x).toBe(compressionRatio);
        expect(result.charts.x_t!.points.at(-1)!.y).toBeCloseTo(temperature, 9);
        expect(result.charts.v_t!.yUnit).toBe('kPa·L^γ');
        const volumeInvariant = 101.3 * initialVolumeL ** 1.4;
        result.charts.y_t!.points.forEach((point, i) => {
            const invariant = result.charts.v_t!.points[i];
            expect(invariant.x).toBe(point.x);
            expect(invariant.y).toBeCloseTo(point.y * point.x ** 1.4, 8);
            expect(invariant.y).toBeCloseTo(volumeInvariant, 5);
        });
        if (compressionRatio === 1) expect(result.charts.y_t!.points).toHaveLength(1);
    });
});
