import { afterEach, describe, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { loadSyntheticPendulumDemo } from '../../src/scientific/fixtures/syntheticPendulum';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { ownsPendulumPlayback, readPendulumFrame, useSimulationStore } from '../../src/store/simulationStore';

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
        // 单帧推进上限 50 ms（MAX_PLAYBACK_FRAME_STEP_MS）: 1000 ms 的长间隔不再整段追补。
        expect(state().currentTime).toBeCloseTo(0.05, 10);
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

    it('页面隐藏时暂停托管播放，回到前台后不补算旧时钟', () => {
        let now = 0;
        let next = 0;
        let visibility: DocumentVisibilityState = 'visible';
        const jobs = new Map<number, FrameRequestCallback>();
        vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            jobs.set(++next, callback);
            return next;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => jobs.delete(id));
        const event = () => document.dispatchEvent(new Event('visibilitychange'));
        const tick = () => {
            const queued = [...jobs.values()];
            jobs.clear();
            queued.forEach(callback => callback(now));
        };

        state().setScene('simple-pendulum');
        const result = solveProblem(simple_pendulumScene.buildProblem({ duration: 3 }));
        state().setSimulationResult(result);
        expect(ownsPendulumPlayback(result)).toBe(true);
        state().play();
        now = 250;
        tick();
        // 250 ms 的 rAF 间隔被钳到 50 ms, 播放按时间膨胀推进。
        expect(state()).toMatchObject({ currentTime: 0.05, isPlaying: true });

        const staleTick = [...jobs.values()][0]!;
        now += 5000;
        visibility = 'hidden';
        event();
        expect(jobs.size).toBe(0);
        expect(state()).toMatchObject({ currentTime: 0.05, isPlaying: false });

        now += 5000;
        visibility = 'visible';
        event();
        staleTick(now);
        expect(jobs.size).toBe(0);
        expect(state()).toMatchObject({ currentTime: 0.05, isPlaying: false });

        state().play();
        now += 500;
        tick();
        // 恢复后单帧最多结算 100 ms（硬上限），隐藏期间 5 s 的间隔不补算：
        // 0.05 s (隐藏前) + 0.10 s (恢复后一帧) = 0.15 s，表现为明确慢放而不是跳进。
        expect(state().currentTime).toBeCloseTo(0.15, 10);
        expect(state().isPlaying).toBe(true);
    });

    it('共享物理读数拒绝旧时刻与旧求解结果，坐标采用支点为原点', () => {
        state().setScene('simple-pendulum');
        const solve = (angle: number) => solveProblem(simple_pendulumScene.buildProblem({ duration: 3, angle }));
        const first = solve(30);
        state().setSimulationResult(first);
        const initial = readPendulumFrame(first, 0)!;
        expect(initial.channels.position).toMatchObject({ kind: 'value', value: { x: expect.closeTo(0.5, 8) } });
        expect(initial.channels.position.kind === 'value' && initial.channels.position.value.y).toBeCloseTo(
            -Math.sqrt(3) / 2,
            8
        );
        expect(initial.channels.angle).toEqual({ kind: 'value', value: expect.closeTo(Math.PI / 6, 8) });
        expect(readPendulumFrame(first, 0)).toBe(initial);
        state().setCurrentTime(1.371);
        expect(readPendulumFrame(first, 0)).toBeNull();
        expect(readPendulumFrame(first, 1.371)).toMatchObject({ runId: initial.runId, timeS: 1.371 });
        const last = first.trajectories[0]!.at(-1)!.t;
        state().setCurrentTime(last);
        expect(readPendulumFrame(first, last)?.channels.angle.kind).toBe('value');

        const second = solve(-20);
        state().setSimulationResult(second);
        expect(readPendulumFrame(first, 0)).toBeNull();
        const replacement = readPendulumFrame(second, 0)!;
        expect(replacement.runId).toBeGreaterThan(initial.runId);
        expect(replacement.channels.angle).toEqual({ kind: 'value', value: expect.closeTo(-Math.PI / 9, 8) });
        state().setAppMode('composition-lab');
        expect(readPendulumFrame(second, 0)).toBeNull();
    });

    it('独立 CSV 复用 Provider；跨空段时丢弃旧位置，退出恢复原仿真', () => {
        state().setScene('simple-pendulum');
        state().setParameter('angle', 40);
        const real = solveProblem(simple_pendulumScene.buildProblem({ duration: 3, angle: 40 }));
        state().setSimulationResult(real);
        state().setCurrentTime(0.5);
        const oldFrame = readPendulumFrame(real, 0.5)!;
        const recording = loadSyntheticPendulumDemo();
        expect(state().enterRecordedPendulum(recording)).toBe(true);
        expect(state().simulationResult).toBe(recording.result);
        expect(state().currentTime).toBe(0);
        for (const [time, expected] of [
            [0.9, 'value'],
            [1.2, 'missing'],
            [1.5, 'value'],
            [0.9, 'value']
        ] as const) {
            state().setCurrentTime(time);
            expect(readPendulumFrame(recording.result, time)?.channels.position.kind).toBe(expected);
        }
        expect(readPendulumFrame(real, 0.9)).toBeNull();
        state().setSimulationResult(real);
        expect(state().simulationResult).toBe(recording.result);
        state().leaveRecordedPendulum();
        expect(state()).toMatchObject({
            recordedPendulum: null,
            simulationResult: real,
            parameters: { angle: 40 },
            currentTime: 0.5
        });
        expect(readPendulumFrame(real, 0.5)!.runId).toBeGreaterThan(oldFrame.runId);
        expect(state().enterRecordedPendulum(recording)).toBe(true);
        state().setScene('projectile');
        expect(state().recordedPendulum).toBeNull();
        expect(readPendulumFrame(recording.result, 0)).toBeNull();
    });

    it('没有可播放轨道时完整走旧控制路径', () => {
        state().setScene('simple-pendulum');
        const invalid = { ...solveProblem(simple_pendulumScene.buildProblem({ duration: 2 })), trajectories: [] };
        state().setSimulationResult(invalid);
        expect(ownsPendulumPlayback(invalid)).toBe(false);
        state().play();
        expect(state().isPlaying).toBe(true);
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        expect(state().isPlaying).toBe(true);
    });
});
