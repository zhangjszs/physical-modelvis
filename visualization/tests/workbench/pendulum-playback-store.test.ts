import { afterEach, describe, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { ownsPendulumPlayback, useSimulationStore } from '../../src/store/simulationStore';

const state = useSimulationStore.getState;

afterEach(() => {
    state().setScene('projectile');
    state().setAppMode('scenes');
    state().setPlaybackSpeed(1);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('单摆工作台时间所有权', () => {
    it('真实单摆使用同一时钟；跳转、变速及快切清理不会落到新场景', () => {
        let now = 0;
        let next = 0;
        const jobs = new Map<number, FrameRequestCallback>();
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
            jobs.set(++next, f);
            return next;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => jobs.delete(id));
        state().setScene('simple-pendulum');
        const result = solveProblem(simple_pendulumScene.buildProblem({ duration: 3 }));
        state().setSimulationResult(result);
        expect(ownsPendulumPlayback(result)).toBe(true);
        state().play();
        expect(jobs.size).toBe(1);
        now = 1000;
        const queued = [...jobs.values()][0]!;
        jobs.clear();
        queued(now);
        expect(state().currentTime).toBeCloseTo(1, 10);
        expect(jobs.size).toBe(1);

        state().pause();
        state().setCurrentTime(1.23);
        expect(state().currentTime).toBeCloseTo(1.23, 10);
        state().setPlaybackSpeed(2);
        state().play();
        const oldTick = [...jobs.values()][0]!;
        state().setScene('projectile');
        now = 2100;
        oldTick(now);
        expect(state()).toMatchObject({ currentScene: 'projectile', currentTime: 0, isPlaying: false });
        expect(ownsPendulumPlayback(result)).toBe(false);
        expect(jobs.size).toBe(0);
    });

    it('没有可播放轨道时完整走旧控制路径', () => {
        state().setScene('simple-pendulum');
        const invalid = { ...solveProblem(simple_pendulumScene.buildProblem({ duration: 2 })), trajectories: [] };
        state().setSimulationResult(invalid);
        expect(ownsPendulumPlayback(invalid)).toBe(false);
        state().play();
        expect(state().isPlaying).toBe(true);
    });
});
