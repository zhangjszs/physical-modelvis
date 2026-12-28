import { describe, it, expect } from 'vitest';
import {
    findFrameIndex,
    interpolateFrame,
    getTotalDuration,
    getPlaybackDuration,
    getTimeStep,
    STATIC_SCENE_DEMO_DURATION_S
} from '../src/utils/frameUtils';
import type { TrajectoryPoint } from 'physics-core';
import { getFrame } from '../src/rendering/renderingUtils';
import { runSceneSimulation } from '../src/adapters/physicsCoreAdapter';
import { uniform_acceleratedScene } from '../src/scenes/scenes/mechanics/uniform-accelerated';
import { collisionScene } from '../src/scenes/scenes/mechanics/collision';

const makePoints = (count: number, dt = 0.01): TrajectoryPoint[] =>
    Array.from({ length: count }, (_, i) => ({
        t: i * dt,
        position: { x: i * dt, y: 0 },
        velocity: { x: 1, y: 0 },
        acceleration: { x: 0, y: -9.8 },
        kineticEnergy: 0.5,
        potentialEnergy: 0
    }));

describe('frameUtils', () => {
    it('findFrameIndex returns correct index', () => {
        const points = makePoints(100);
        const trajectories = [points];
        expect(findFrameIndex(trajectories, 0)).toBe(0);
        expect(findFrameIndex(trajectories, 0.5)).toBe(50);
        expect(findFrameIndex(trajectories, 0.99)).toBe(99);
    });

    it('findFrameIndex clamps to bounds', () => {
        const points = makePoints(10);
        const trajectories = [points];
        expect(findFrameIndex(trajectories, -1)).toBe(0);
        expect(findFrameIndex(trajectories, 100)).toBe(9);
    });

    it('interpolateFrame returns exact frame at boundary', () => {
        const points = makePoints(10);
        const result = interpolateFrame(points[3]!, points[4]!, 0.03);
        expect(result.t).toBe(0.03);
        expect(result.position.x).toBeCloseTo(0.03);
    });

    it('interpolateFrame interpolates linearly', () => {
        const p0: TrajectoryPoint = { t: 0, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
        const p1: TrajectoryPoint = { t: 1, position: { x: 10, y: 20 }, velocity: { x: 10, y: 20 } };
        const mid = interpolateFrame(p0, p1, 0.5);
        expect(mid.position.x).toBeCloseTo(5);
        expect(mid.position.y).toBeCloseTo(10);
    });

    it('getTotalDuration returns last time', () => {
        const points = makePoints(50, 0.02);
        expect(getTotalDuration([points])).toBeCloseTo(0.98);
    });

    it('getTotalDuration returns 0 for empty', () => {
        expect(getTotalDuration([[]])).toBe(0);
        expect(getTotalDuration([])).toBe(0);
    });

    it('getPlaybackDuration: 运动场景用引擎时长, 静态/近零时长回退演示时长', () => {
        const points = makePoints(50, 0.02);
        expect(getPlaybackDuration([points])).toBeCloseTo(0.98);
        const single: TrajectoryPoint = { t: 0, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
        expect(getPlaybackDuration([[single]])).toBe(STATIC_SCENE_DEMO_DURATION_S);
        expect(getPlaybackDuration([[]])).toBe(STATIC_SCENE_DEMO_DURATION_S);
        expect(getPlaybackDuration([])).toBe(STATIC_SCENE_DEMO_DURATION_S);
        // 真实短时仿真（0.01s）必须保留引擎时长，不能被演示时长覆盖
        const shortReal: TrajectoryPoint[] = [
            { t: 0, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
            { t: 0.01, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
        ];
        expect(getPlaybackDuration([shortReal])).toBeCloseTo(0.01);
        // 安培力/洛伦兹力等演示模型会输出 7e-11s 这类近零时长
        const nearZero: TrajectoryPoint[] = [
            { t: 0, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
            { t: 7.147e-11, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
        ];
        expect(getPlaybackDuration([nearZero])).toBe(STATIC_SCENE_DEMO_DURATION_S);
        for (const currentScene of [
            'water-diffraction',
            'hologram',
            'oil-film',
            'bohr-orbit',
            'electron-diffraction'
        ]) {
            const state = { currentScene, parameters: { duration: 2.5 } };
            expect(getPlaybackDuration([makePoints(101, 1)], state)).toBe(2.5);
            expect(getPlaybackDuration([[single]], state)).toBe(2.5);
        }
        expect(
            getPlaybackDuration([makePoints(6, 1)], { currentScene: 'alpha-scattering', parameters: { duration: 2 } })
        ).toBe(5);
    });

    it('getTimeStep returns dt', () => {
        const points = makePoints(100, 0.005);
        expect(getTimeStep([points])).toBeCloseTo(0.005);
    });
});

describe('#208 播放按各自轨迹的时间戳取帧', () => {
    const point = (t: number, x: number, vx = 0): TrajectoryPoint => ({
        t,
        position: { x, y: 0 },
        velocity: { x: vx, y: 0 }
    });

    it('夹取边界，分段插值并保留精确命中的样本', () => {
        const first = [point(0, 0), point(1, 1), point(2, 4)];
        const second = [point(0, 0), point(2, 8)];
        const irregular = [point(0, 0), point(0.25, 4), point(2, 11)];
        const { result } = runSceneSimulation(uniform_acceleratedScene, {});
        if (!result) throw new Error('无法构造仿真结果');
        const sample = { ...result, trajectories: [first, second, irregular] };
        expect(getFrame(sample, -0.25)).toBe(first[0]);
        expect(getFrame(sample, 0.5)?.position.x).toBe(0.5);
        expect(getFrame(sample, 1)).toBe(first[1]);
        expect(getFrame(sample, 1.5)?.position.x).toBe(2.5);
        expect(getFrame(sample, 2)).toBe(first[2]);
        expect(getFrame(sample, 3)).toBe(first[2]);
        expect(getFrame(sample, 1.5, 1)?.position.x).toBe(6);
        expect(getFrame(sample, 1.5, 2)?.position.x).toBeCloseTo(9);
        expect(findFrameIndex(sample.trajectories, 0.5)).toBe(1);
    });

    it('重复时刻精确命中第一帧，右侧从最后一个同时间样本出发', () => {
        const before = point(1, 2, 2);
        const after = point(1, 2, -2);
        const points = [point(0, 0, 2), before, after, point(2, 0, -2)];
        const { result } = runSceneSimulation(uniform_acceleratedScene, {});
        if (!result) throw new Error('无法构造仿真结果');
        const sample = { ...result, trajectories: [points, [before], []] };
        expect(getFrame(sample, 1)).toBe(before);
        expect(getFrame(sample, 1.5)?.velocity.x).toBe(-2);
        expect(getFrame(sample, 8, 1)).toBe(before);
        expect(getFrame(sample, 1, 2)).toBeNull();
        expect(getFrame(sample, 1, 3)).toBeNull();
        for (const invalid of [NaN, Infinity, -Infinity]) {
            expect(getFrame(sample, invalid)).toBeNull();
        }
    });

    it('碰撞两侧各自保持对应速度，接触点连续', () => {
        const { result } = runSceneSimulation(collisionScene, {});
        if (!result) throw new Error('无法构造仿真结果');
        const impact = result.diagnostics.maxValues['collisionTime']!;
        const before = getFrame(result, impact - 1e-6)!;
        const after = getFrame(result, impact + 1e-6)!;
        const contact = getFrame(result, impact)!;
        const points = result.trajectories[0]!;
        expect(before.velocity.x).toBe(points[0]!.velocity.x);
        expect(after.velocity.x).toBe(points.at(-1)!.velocity.x);
        expect(contact.velocity.x).toBe(after.velocity.x);
        expect(before.position.x).toBeCloseTo(after.position.x, 4);
    });
});
