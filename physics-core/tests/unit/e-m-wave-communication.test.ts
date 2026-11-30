import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { EMWaveCommunicationModel } from '../../src/models/em-wave-communication.js';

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

describe('F6: EMWaveCommunicationModel', () => {
    const model = new EMWaveCommunicationModel();
    it('metadata ok', () => {
        expect(model.modelType).toBe('em-wave-communication');
    });
    it('保留四个短窗周期，长窗根据采样预算切换且标出过调幅', () => {
        const solve = (ratio: number, modulationIndex: number, modulationType: 'AM' | 'FM' = 'AM') =>
            model.solve(
                makeProblem('em-wave-communication', {
                    emWaveComm: { carrierFreq: ratio * 1000, audioFreq: 1000, modulationType, modulationIndex }
                })
            );
        const fastCarrier = model.solve(
            makeProblem('em-wave-communication', {
                emWaveComm: { carrierFreq: 1e8, audioFreq: 1000, modulationType: 'AM' }
            })
        );
        const short = fastCarrier.charts.wave_t!.points;
        expect(short).toHaveLength(801);
        expect(new Set(short.map(({ x }) => x)).size).toBe(801);
        expect(short.at(-1)!.x).toBeCloseTo((4 / 1e8) * 1e6, 12);
        short.forEach((point, i) => expect(point.y).toBeCloseTo(Math.sin((8 * Math.PI * i) / 800), 10));
        for (const ratio of [10, 60, 100, 1000, 10000]) {
            for (const depth of [0.01, 0.8, 1, 2]) {
                const result = solve(ratio, depth);
                const { flags, maxValues } = result.diagnostics;
                const long = result.charts.envelope_t!;
                expect(maxValues.carrierToAudioRatio).toBe(ratio);
                expect(flags?.usedPeakEnvelope).toBe(ratio >= 100);
                expect(flags?.nyquistSatisfied).toBe(ratio < 100);
                expect(result.warnings.some(warning => warning.includes('过调幅'))).toBe(depth > 1);
                expect(long.points.at(-1)!.x).toBeCloseTo(3, 10);
                if (ratio < 100) {
                    expect(long.points.length).toBeLessThanOrEqual(2000);
                    expect((long.points.length - 1) / 0.003).toBeGreaterThanOrEqual(ratio * 10000);
                    const { x, y } = long.points[17]!;
                    expect(y).toBeCloseTo(
                        (1 + depth * Math.sin(2 * Math.PI * x)) * Math.sin(2 * Math.PI * ratio * x),
                        8
                    );
                } else {
                    expect(long.points.length).toBeLessThanOrEqual(1600);
                    expect(long.yLabel).toContain('抗混叠峰谷包络');
                    for (let i = 0; i < long.points.length; i += 2) {
                        const peak = long.points[i]!;
                        const valley = long.points[i + 1]!;
                        expect(valley.x).toBe(peak.x);
                        expect(peak.y).toBeCloseTo(Math.abs(1 + depth * Math.sin(2 * Math.PI * peak.x)), 10);
                        expect(valley.y).toBe(-peak.y);
                    }
                }
            }
        }
        expect(solve(1000, 2, 'FM').charts.envelope_t!.points.every(({ y }) => Math.abs(y) === 1)).toBe(true);
        expect(() => solve(10, 0)).toThrow();
    });
});
