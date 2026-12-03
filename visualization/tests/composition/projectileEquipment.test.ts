import { describe, expect, it } from 'vitest';
import { solveProblem } from 'physics-core';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import {
    horizontalPreset,
    runProjectilePreset,
    sandboxFrame
} from '../../src/components/composition/projectile/equipment';

describe('editable horizontal launch', () => {
    it('reuses the fixed-scene trajectory and its 1 s, 10 m benchmark', () => {
        const run = runProjectilePreset(horizontalPreset());
        if (run.kind !== 'solved') throw new Error(run.message);
        const fixed = solveProblem(projectileScene.buildProblem({ h0: 5, v0: 10, angle: 0, g: 10 }));
        expect(run.result.trajectories).toEqual(fixed.trajectories);
        const end = run.result.trajectories[0]?.at(-1);
        expect(end?.t).toBeCloseTo(1, 8);
        expect(end?.position.x).toBeCloseTo(10, 8);
    });

    it('ruler is read-only; ground elevation changes physical contact and resets independently', () => {
        const state = horizontalPreset();
        const reference = runProjectilePreset(state);
        if (reference.kind !== 'solved') throw new Error(reference.message);
        const withoutRuler = runProjectilePreset({
            ...state,
            equipment: state.equipment.filter(p => p.kind !== 'ruler')
        });
        if (withoutRuler.kind !== 'solved') throw new Error(withoutRuler.message);
        expect(withoutRuler.result.trajectories).toEqual(reference.result.trajectories);

        const raisedGround = runProjectilePreset({
            ...state,
            equipment: state.equipment.map(p => (p.kind === 'ground' ? { ...p, properties: { yM: 1 } } : p))
        });
        if (raisedGround.kind !== 'solved') throw new Error(raisedGround.message);
        expect(sandboxFrame(raisedGround, 0)?.position.y).toBeCloseTo(5);
        const t = raisedGround.result.trajectories[0]?.at(-1)?.t ?? NaN;
        expect(t).toBeCloseTo(Math.sqrt(0.8));
        expect(sandboxFrame(raisedGround, t)?.position.y).toBeCloseTo(1);
        expect(horizontalPreset().equipment.map(p => p.id)).toEqual(state.equipment.map(p => p.id));
    });

    it('does not silently use defaults when a required component is missing', () => {
        const state = horizontalPreset();
        const run = runProjectilePreset({ ...state, equipment: state.equipment.filter(p => p.kind !== 'ground') });
        expect(run.kind).toBe('invalid');
        const atHeight = (yM: number) =>
            runProjectilePreset({
                ...state,
                equipment: state.equipment.map(p =>
                    p.kind === 'ground'
                        ? { ...p, properties: { yM: 5 } }
                        : p.kind === 'launcher'
                          ? { ...p, properties: { ...p.properties, yM } }
                          : p
                )
            });
        expect(atHeight(5.01).kind).toBe('solved');
        expect(atHeight(5.009).kind).toBe('invalid');
    });
});
