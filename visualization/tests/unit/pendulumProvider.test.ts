import { describe, expect, it } from 'vitest';
import type { PhysicsProblem, SimulationResult } from 'physics-core';
import { solveProblem } from 'physics-core';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { createPhysicsPendulumSource } from '../../src/scientific/physicsPendulumSource';
import { createPendulumSession, PENDULUM_BOB } from '../../src/scientific/pendulumProvider';
import type { PendulumSource } from '../../src/scientific/pendulumProvider';

const problem = (): PhysicsProblem =>
    simple_pendulumScene.buildProblem({ length: 1, g: 9.8, angle: 15, damping: 0, duration: 2 });

function publish(source: PendulumSource) {
    const session = createPendulumSession();
    const id = session.beginRun();
    expect(session.publish(id, source)).toBe(true);
    return { ...session, id };
}

function channels(source: PendulumSource, timeS: number) {
    const { provider, id } = publish(source);
    const read = provider.read(id, PENDULUM_BOB, timeS);
    if (read.kind !== 'frame') throw new Error(read.kind);
    return read.channels;
}

describe('Scientific Graphics 单摆只读 Provider', () => {
    it('用真实模型核对 RFC 起点、非采样时刻和终点（每分量误差小于 1e-6）', () => {
        const source = createPhysicsPendulumSource(solveProblem(problem()))!;
        const { provider, id } = publish(source);
        expect(provider.descriptor).toEqual({
            version: 1,
            runId: id,
            entityId: PENDULUM_BOB,
            windowS: [0, 2],
            units: { position: 'm', velocity: 'm/s', angle: 'rad' }
        });
        for (const [timeS, x, y, vx, vy, angle] of [
            [0, 0.25881905, -0.96592583, 0, 0, 0.26179939],
            [1.001, -0.25876019, -0.96594159, -0.01680383, 0.00450143, -0.26173845],
            [2, 0.25851644, -0.96600686, 0.03849795, 0.01030257, 0.26148612]
        ] as const) {
            const read = provider.read(id, PENDULUM_BOB, timeS);
            expect(read.kind).toBe('frame');
            if (read.kind !== 'frame') throw new Error(read.kind);
            expect(Math.abs(read.timeS - timeS)).toBeLessThan(1e-9);
            const { position, velocity, angle: theta } = read.channels;
            if (position.kind !== 'value' || velocity.kind !== 'value' || theta.kind !== 'value') {
                throw new Error('真实求解应有完整单摆通道');
            }
            for (const [actual, expected] of [
                [position.value.x, x],
                [position.value.y, y],
                [velocity.value.x, vx],
                [velocity.value.y, vy],
                [theta.value, angle]
            ] as const) {
                expect(Math.abs(actual - expected)).toBeLessThan(1e-6);
            }
        }
    });

    it('将非原点悬点转换为规范坐标，且读取不与原生结果共用可变样本', () => {
        const p = problem();
        const pivot = { x: 4, y: 5 };
        const native: SimulationResult = solveProblem({
            ...p,
            constraints: { simplePendulum: { ...p.constraints!.simplePendulum!, pivot } }
        });
        const source = createPhysicsPendulumSource(native, pivot)!;
        native.trajectories[0]!.splice(0);
        expect(channels(source, 0).position).toEqual({
            kind: 'value',
            value: { x: expect.closeTo(Math.sin(Math.PI / 12), 9), y: expect.closeTo(-Math.cos(Math.PI / 12), 9) }
        });
        expect(channels(source, 0).velocity).toEqual({ kind: 'value', value: { x: 0, y: 0 } });
    });

    it('分开处理未知单位、缺角通道、轨道内的漏样与真实零值', () => {
        const result = solveProblem(problem());
        const chart = result.charts.theta_t!;
        const sourceWith = (theta_t: typeof chart | undefined) =>
            createPhysicsPendulumSource({ ...result, charts: { ...result.charts, theta_t } })!;
        expect(channels(sourceWith(undefined), 0).angle).toEqual({ kind: 'missing' });
        expect(channels(sourceWith({ ...chart, yUnit: '未声明' }), 0).angle).toEqual({ kind: 'unknown-unit' });
        expect(channels(sourceWith({ ...chart, xUnit: 'ms' }), 0).angle).toEqual({ kind: 'unknown-unit' });
        const gap = sourceWith({ ...chart, points: chart.points.filter((_, i) => i !== 1) });
        expect(channels(gap, 0.002).angle).toEqual({ kind: 'missing' });
        expect(channels(gap, 0.004).angle.kind).toBe('value');
        const zero = sourceWith({ ...chart, points: [{ x: 0, y: 0 }] });
        expect(channels(zero, 0).angle).toEqual({ kind: 'value', value: 0 });
        expect(channels(zero, 0.1).angle).toEqual({ kind: 'missing' });
        const cut = sourceWith({
            ...chart,
            points: [
                { x: 0, y: 179 },
                { x: 0.002, y: -179 }
            ]
        });
        expect(channels(cut, 0.001).angle).toEqual({ kind: 'missing' });
    });

    it('只发布最新计算，替换来源后旧版本失效，不把时间钳到窗口', () => {
        const a = createPhysicsPendulumSource(solveProblem(problem()))!;
        const b: PendulumSource = {
            windowS: [0, 4],
            readChannels: () => ({
                position: { kind: 'value', value: { x: 0, y: -1 } },
                velocity: { kind: 'value', value: { x: 0, y: 0 } },
                angle: { kind: 'value', value: 0 }
            })
        };
        const { provider, id, beginRun, publish: put } = publish(a);
        const delayed = beginRun();
        const latest = beginRun();
        expect(put(delayed, b)).toBe(false);
        expect(provider.descriptor?.runId).toBe(id);
        expect(put(latest, { ...b, windowS: [4, 0] })).toBe(false);
        expect(put(latest, b)).toBe(true);
        expect(put(latest, a)).toBe(false);
        expect(provider.read(id, PENDULUM_BOB, 0)).toEqual({ kind: 'stale-run' });
        expect(provider.read(latest, 'wrong:bob', 0)).toEqual({ kind: 'unknown-entity' });
        expect(provider.read(latest, PENDULUM_BOB, NaN)).toEqual({ kind: 'invalid-time' });
        expect(provider.read(latest, PENDULUM_BOB, -0.001)).toEqual({ kind: 'out-of-range' });
        expect(provider.read(latest, PENDULUM_BOB, 4.001)).toEqual({ kind: 'out-of-range' });
        expect(provider.read(latest, PENDULUM_BOB, 4)).toEqual({
            kind: 'frame',
            runId: latest,
            timeS: 4,
            channels: b.readChannels(4)
        });
    });
});
