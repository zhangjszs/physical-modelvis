import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { DecayStatisticsModel } from '../../src/models/decay-statistics.js';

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

describe('G22: DecayStatistics', () => {
    const m = new DecayStatisticsModel();
    it('meta', () => {
        expect(m.modelType).toBe('decay-statistics');
    });
    it('chart', () => {
        expect(
            m.solve(makeProblem('decay-statistics', { decayStatistics: { meanCount: 100, nTrials: 500 } })).charts.x_t
        ).toBeDefined();
    });
    it('按试验次数累计确定性泊松样本，在大 λ 下保持理论均值与方差', () => {
        for (const meanCount of [1, 50, 200, 800, 1000]) {
            let previous: number[] = [];
            for (const nTrials of [100, 1000, 5000]) {
                const result = m.solve(
                    makeProblem('decay-statistics', {
                        decayStatistics: { meanCount, nTrials, sampleCount: 2 }
                    })
                );
                const points = result.charts.x_t?.points ?? [];
                const histogram = points.map(({ y }) => y);
                expect(histogram.reduce((count, frequency) => count + frequency, 0)).toBe(nTrials);
                expect(previous.every((count, bin) => (histogram[bin] ?? 0) >= count)).toBe(true);
                previous = histogram;
                const peak = result.charts.y_t?.points[Math.round(meanCount)]?.y ?? 0;
                expect(peak).toBeCloseTo(nTrials / Math.sqrt(2 * Math.PI * meanCount), 4);
                if (nTrials === 5000) {
                    const mean = points.reduce((sum, { x, y }) => sum + x * y, 0) / nTrials;
                    const variance = points.reduce((sum, { x, y }) => sum + (x - mean) ** 2 * y, 0) / nTrials;
                    expect(Math.abs(mean - meanCount)).toBeLessThan(0.07 * Math.sqrt(meanCount));
                    expect(Math.abs(variance - meanCount)).toBeLessThan(0.1 * meanCount);
                    expect(result.diagnostics.maxValues.sampleMean).toBeCloseTo(mean, 8);
                    expect(result.diagnostics.maxValues.sampleStd).toBeCloseTo(Math.sqrt(variance), 8);
                }
            }
        }
    });
});
