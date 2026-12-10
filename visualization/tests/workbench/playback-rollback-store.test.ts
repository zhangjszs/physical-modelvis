// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { collisionScene } from '../../src/scenes/scenes/mechanics/collision';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';

const cases = [
    {
        flag: 'VITE_PENDULUM_TIMELINE',
        scene: 'simple-pendulum',
        problem: simple_pendulumScene.buildProblem({ duration: 3 })
    },
    {
        flag: 'VITE_PROJECTILE_TIMELINE',
        scene: 'projectile',
        problem: projectileScene.buildProblem({ v0: 10, angle: 0, h0: 5, g: 10, duration: 3 })
    },
    {
        flag: 'VITE_COLLISION_TIMELINE',
        scene: 'collision',
        problem: collisionScene.buildProblem({ duration: 3, m1: 1, m2: 1, e: 1, v1: 5, v2: -5 })
    }
] as const;

afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
});

it.each(cases)('$flag=off 只把 $scene 交还旧播放路径', async ({ flag }) => {
    for (const item of cases) vi.stubEnv(item.flag, item.flag === flag ? 'off' : undefined);
    const { ownsManagedPlayback, useSimulationStore } = await import('../../src/store/simulationStore');
    const state = useSimulationStore.getState;

    for (const item of cases) {
        state().setScene(item.scene);
        const result = solveProblem(item.problem);
        state().setSimulationResult(result);
        expect(ownsManagedPlayback(result), item.scene).toBe(item.flag !== flag);

        if (item.flag === flag) {
            const firstStep = result.trajectories[0]![1]!.t;
            expect(firstStep).toBeGreaterThan(0);
            state().stepForward();
            expect(state()).toMatchObject({ currentTime: firstStep, currentFrameIndex: 1 });
            state().stepBackward();
            expect(state()).toMatchObject({ currentTime: 0, currentFrameIndex: 0 });
        }
    }
});
