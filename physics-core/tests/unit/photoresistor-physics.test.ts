/**
 * 光敏电阻时间轴与阻值模型的独立验证 (WP02–WP03 第二增量 D/E)。
 *
 * 事故: 工作点轨迹把照度 E (90..110 lx) 直接写进 TrajectoryPoint.t, 通用播放层
 * 于是把照度当秒, 播放条显示「物理时间轴 110 s」而场景参数写 5 s。
 * 这里锁: t 是时间 (0..duration)、E 在 position.x、R 符合 R_dark·exp(-kE)。
 */
import { describe, expect, it } from 'vitest';
import type { PhysicsProblem } from '../../src/types/problem.js';
import { PhotoresistorModel } from '../../src/models/photoresistor.js';

const model = new PhotoresistorModel();

function solve(duration = 5, E0 = 100, k = 0.002) {
    const problem: PhysicsProblem = {
        id: 'photo-test',
        model: 'photoresistor' as PhysicsProblem['model'],
        bodies: [{ id: 'ldr', mass: { value: 0.01, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: {
            photoresistor: {
                darkResistance: 1e6,
                sensitivity: k,
                lightIntensity: E0,
                temperatureCelsius: 25,
                testVoltage: 5
            }
        } as PhysicsProblem['constraints'],
        timeConfig: { duration, sampleCount: 50 },
        environment: {}
    };
    return model.solve(problem);
}

describe('光敏电阻: 时间轴单位与阻值解析式', () => {
    it('轨迹 t 是 0..duration 的秒, 不是照度', () => {
        const result = solve(5);
        const ts = result.trajectories[0]!.map(p => p.t);
        expect(ts[0]).toBeCloseTo(0, 9);
        expect(ts[ts.length - 1]!).toBeCloseTo(5, 9);
        for (let i = 1; i < ts.length; i++) expect(ts[i]!).toBeGreaterThan(ts[i - 1]!);
        // t 的最大值远小于照度量级 (90..110), 不会再把 lx 当秒
        expect(Math.max(...ts)).toBeLessThan(10);
    });

    it('position.x 扫过 0.9E0..1.1E0, R = R_dark·exp(−kE)', () => {
        const result = solve(5, 100, 0.002);
        const track = result.trajectories[0]!;
        expect(track[0]!.position.x).toBeCloseTo(90, 6);
        expect(track[track.length - 1]!.position.x).toBeCloseTo(110, 6);
        for (const p of track) {
            const expected = 1e6 * Math.exp(-0.002 * p.position.x);
            expect(p.position.y / expected).toBeCloseTo(1, 6);
        }
    });

    it('duration 改变只改时间轴, 不改阻值-照度关系', () => {
        const a = solve(1);
        const b = solve(8);
        expect(a.trajectories[0]!.at(-1)!.t).toBeCloseTo(1, 9);
        expect(b.trajectories[0]!.at(-1)!.t).toBeCloseTo(8, 9);
        expect(a.trajectories[0]![10]!.position.y).toBeCloseTo(b.trajectories[0]![10]!.position.y, 9);
    });
});
