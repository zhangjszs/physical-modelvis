import { afterEach, describe, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { collisionScene } from '../../src/scenes/scenes/mechanics/collision';
import { extractGraphSeries } from '../../src/adapters/simulationResultAdapter';
import { collisionReadouts } from '../../src/rendering/chapter1Scenes';
import { collisionEventTime, sampleCollisionTrack } from '../../src/utils/frameUtils';

const params = { duration: 3, m1: 1, m2: 1, e: 1, v1: 5, v2: -5 };
const solve = () => solveProblem(collisionScene.buildProblem(params));
afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
});

describe('碰撞离散采样与托管时钟', () => {
    it('以同刻前后侧表示跳变，位置连续，速度不平均', () => {
        const result = solve();
        const event = collisionEventTime(result)!;
        expect(event).toBeCloseTo(0.4, 12);
        const [first, second] = result.trajectories;
        const before = sampleCollisionTrack(first!, event, event, 'before')!;
        const after = sampleCollisionTrack(first!, event, event)!;
        expect([before.segment, after.segment]).toEqual([0, 1]);
        expect([before.sample.velocity.x, after.sample.velocity.x]).toEqual([5, -5]);
        expect(before.sample.position.x).toBeCloseTo(after.sample.position.x, 12);
        expect(sampleCollisionTrack(second!, event, event)!.sample.velocity.x).toBe(5);
        expect(sampleCollisionTrack(first!, event - 1e-6, event)!.sample.velocity.x).toBe(5);
        expect(sampleCollisionTrack(first!, event + 1e-6, event)!.sample.velocity.x).toBe(-5);
        expect(extractGraphSeries(result, 'vx_t')[0]!.data).toContainEqual({ t: event, value: -5 });
    });

    it('插入离网格事件，2D 板书与托管读取一致，回退一步到碰前', async () => {
        const { readCollisionFrame, ownsManagedPlayback, useSimulationStore } =
            await import('../../src/store/simulationStore');
        const state = useSimulationStore.getState;
        state().setScene('collision');
        const result = solve();
        state().setSimulationResult(result);
        expect(ownsManagedPlayback(result)).toBe(true);
        const t = collisionEventTime(result)!;
        state().setCurrentTime(t);
        const samples = readCollisionFrame(result, t)!;
        expect(collisionReadouts(params, result, t, samples)).toMatchObject({ v1Now: -5, v2Now: 5 });
        state().stepBackward();
        expect(state().currentTime).toBeLessThan(t);
        expect(readCollisionFrame(result, state().currentTime)?.map(p => p.velocity.x)).toEqual([5, -5]);
        state().stepForward();
        expect(state().currentTime).toBe(t);
        expect(readCollisionFrame(result, t)?.map(p => p.velocity.x)).toEqual([-5, 5]);
        state().setScene('projectile');
        expect(readCollisionFrame(result, t)).toBeNull();
    });

    it('回退开关让旧时钟接管，离散读数仍取真实引擎值', async () => {
        vi.stubEnv('VITE_COLLISION_TIMELINE', 'off');
        const { readCollisionFrame, ownsManagedPlayback, useSimulationStore } =
            await import('../../src/store/simulationStore');
        const state = useSimulationStore.getState;
        state().setScene('collision');
        const result = solve();
        state().setSimulationResult(result);
        const t = collisionEventTime(result)!;
        state().setCurrentTime(t);
        expect(ownsManagedPlayback(result)).toBe(false);
        expect(readCollisionFrame(result, t)).toBeNull();
        expect(collisionReadouts(params, result, t)).toMatchObject({ v1Now: -5, v2Now: 5 });
    });
});
