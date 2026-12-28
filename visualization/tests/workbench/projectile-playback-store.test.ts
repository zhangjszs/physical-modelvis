import { afterEach, describe, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import { projectileBoardReadouts } from '../../src/rendering/chapter1Scenes';
import { ownsManagedPlayback, readProjectileFrame, useSimulationStore } from '../../src/store/simulationStore';

const state = useSimulationStore.getState;
const params = { v0: 10, angle: 0, h0: 5, g: 10, duration: 3 };

afterEach(() => {
    state().setScene('projectile');
    state().setAppMode('scenes');
    state().setPlaybackSpeed(1);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('抛体共用时间轴', () => {
    it('平抛独立数值基准、同帧读数与落地边界', () => {
        state().setScene('projectile');
        const result = solveProblem(projectileScene.buildProblem(params));
        state().setSimulationResult(result);
        expect(ownsManagedPlayback(result)).toBe(true);
        const t = 0.373;
        state().setCurrentTime(t);
        const frame = readProjectileFrame(result, t)!;
        expect(readProjectileFrame(result, t)).toBe(frame);
        expect(readProjectileFrame(result, 0)).toBeNull();
        const board = projectileBoardReadouts(params, result, t, frame.sample);
        expect(board.x).toBeCloseTo(10 * t, 8);
        expect(board.y).toBeCloseTo(5 - 5 * t * t, 3);
        expect(board.vx).toBeCloseTo(10, 8);
        expect(board.vy).toBeCloseTo(-10 * t, 8);
        state().setCurrentTime(5);
        expect(state().currentTime).toBeCloseTo(1, 10);
        const landing = readProjectileFrame(result, state().currentTime)!;
        expect(landing.sample.position.x).toBeCloseTo(10, 8);
        expect(landing.sample.position.y).toBeCloseTo(0, 8);
        state().stepBackward();
        expect(state().currentTime).toBeLessThan(1);
        state().stepForward();
        expect(state().currentTime).toBeCloseTo(1, 10);
    });

    it('播放只排一个 tick，并阻止调参前的旧回调写入新一轮', () => {
        let now = 0;
        let next = 0;
        const jobs = new Map<number, FrameRequestCallback>();
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            jobs.set(++next, callback);
            return next;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => jobs.delete(id));
        state().setScene('projectile');
        const original = solveProblem(projectileScene.buildProblem(params));
        state().setSimulationResult(original);
        state().play();
        state().play();
        expect(jobs.size).toBe(1);
        now = 250;
        const firstTick = [...jobs.values()][0]!;
        jobs.clear();
        firstTick(now);
        // 250 ms 的间隔被单帧上限 50 ms 截断（MAX_PLAYBACK_FRAME_STEP_MS）。
        expect(state().currentTime).toBeCloseTo(0.05, 10);
        const staleTick = [...jobs.values()][0]!;
        const oldFrame = readProjectileFrame(original, state().currentTime)!;
        const changed = solveProblem(projectileScene.buildProblem({ ...params, v0: 20 }));
        state().setSimulationResult(changed);
        expect(jobs.size).toBe(1);
        now = 350;
        staleTick(now);
        expect(state().currentTime).toBe(0);
        expect(readProjectileFrame(original, 0.05)).toBeNull();
        expect(readProjectileFrame(changed, 0)!.runId).toBeGreaterThan(oldFrame.runId);
        state().setAppMode('composition-lab');
        expect(jobs.size).toBe(0);
        expect(readProjectileFrame(changed, state().currentTime)).toBeNull();
    });
});
