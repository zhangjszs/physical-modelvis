import { describe, it, expect } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { RadiationDeflectionModel } from '../../src/models/radiation-deflection.js';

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

describe('G21: RadiationDeflection', () => {
    const m = new RadiationDeflectionModel();
    it('meta', () => {
        expect(m.modelType).toBe('radiation-deflection');
    });
    it('保持 +x 入射、带电粒子反向偏转及相对论速度和半径', () => {
        const c = 299792458;
        const e = 1.602176634e-19;
        const me = 9.1093837015e-31;
        for (const Bfield of [0.1, 0.5, 2]) {
            for (const particleEnergy of [0.1, 5, 20]) {
                const solve = (particleType: 'alpha' | 'beta' | 'gamma') =>
                    m.solve(
                        makeProblem('radiation-deflection', {
                            radiationDeflection: { Bfield, particleType, particleEnergy }
                        })
                    );
                const beta = solve('beta');
                const alpha = solve('alpha');
                const gamma = solve('gamma');
                const K = particleEnergy * 1e6 * e;
                const expectedRadius = Math.sqrt(K * (K + 2 * me * c ** 2)) / (c * e * Bfield);
                expect(beta.diagnostics.maxValues.r).toBeCloseTo(expectedRadius, 11);
                expect(beta.diagnostics.maxValues.v).toBeLessThan(c);
                expect(alpha.diagnostics.maxValues.r).toBeGreaterThan(expectedRadius);
                expect(gamma.diagnostics.maxValues.v).toBe(c);
                for (const [result, sign] of [
                    [alpha, 1],
                    [beta, -1],
                    [gamma, 0]
                ] as const) {
                    const track = result.trajectories[0];
                    expect(
                        track.every(
                            ({ position, velocity }) =>
                                [position.x, position.y, velocity.x, velocity.y].every(Number.isFinite) &&
                                position.x >= 0
                        )
                    ).toBe(true);
                    expect(track[0].velocity.x).toBeGreaterThan(0);
                    expect(Math.sign(track.at(-1)!.position.y)).toBe(sign);
                    expect(result.charts.x_t?.points).toHaveLength(track.length);
                }
            }
        }
    });
});
