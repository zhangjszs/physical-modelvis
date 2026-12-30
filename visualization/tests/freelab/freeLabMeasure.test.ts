import { describe, expect, it } from 'vitest';
import { FREE_LAB_CONFIG_CODEC, runFreeLab } from 'physics-core';
import {
    FREE_LAB_TOOL_LIST,
    formatMeasurement,
    groupReadings,
    nearestFrameIndex,
    readAtNearestFrame
} from '../../src/components/free-lab/freeLabMeasure';
import { freeLabDefaultConfig } from '../../src/store/freeLabStore';

/**
 * "读数取最近帧"（WP07 增量 3）。
 *
 * 这条要求的可证伪形式：把回放时刻在同一个采样间隔内前后挪动，读数必须**完全不变**
 * （因为落在同一帧）；跨到相邻帧则必须变。如果实现偷偷用了连续插值，第一条就会红。
 */

const config = freeLabDefaultConfig();
const simulation = runFreeLab(config, { solver: 'analytical' });

describe('freeLabMeasure · 最近帧', () => {
    it('帧下标 = round(t/dt) 且夹在 [0, 末帧]', () => {
        const dt = simulation.meta.dt;
        const last = simulation.tracks[0]!.points.length - 1;
        expect(nearestFrameIndex(simulation, 0)).toBe(0);
        expect(nearestFrameIndex(simulation, dt * 3.2)).toBe(3);
        expect(nearestFrameIndex(simulation, dt * 3.6)).toBe(4);
        expect(nearestFrameIndex(simulation, -5)).toBe(0);
        expect(nearestFrameIndex(simulation, simulation.meta.duration * 10)).toBe(last);
        expect(nearestFrameIndex(simulation, Number.NaN)).toBe(0);
    });

    it('同一帧内挪动时刻读数不变，跨帧则变（证明没有用插值读数）', () => {
        const dt = simulation.meta.dt;
        const center = dt * 40;
        const sameFrameEarly = readAtNearestFrame(config, simulation, center - dt * 0.3);
        const sameFrameLate = readAtNearestFrame(config, simulation, center + dt * 0.3);
        expect(sameFrameLate.frameIndex).toBe(sameFrameEarly.frameIndex);
        expect(sameFrameLate.values).toEqual(sameFrameEarly.values);

        const nextFrame = readAtNearestFrame(config, simulation, center + dt);
        expect(nextFrame.frameIndex).toBe(sameFrameEarly.frameIndex + 1);
        expect(nextFrame.values).not.toEqual(sameFrameEarly.values);
    });

    it('读数与该帧轨迹点逐值一致（不重新积分）', () => {
        const frameIndex = 50;
        const time = frameIndex * simulation.meta.dt;
        const reading = readAtNearestFrame(config, simulation, time, ['speedometer']);
        const point = simulation.tracks[0]!.points[frameIndex]!;
        const speed = reading.values.find(value => value.quantity === 'speed')!;
        expect(speed.value).toBeCloseTo(Math.hypot(point.velocity.x, point.velocity.y), 10);
        expect(speed.time).toBeCloseTo(time, 12);
        expect(speed.unit).toBe('m/s');
    });

    it('8 件工具全部注册，单位与物理量绑定', () => {
        expect(FREE_LAB_TOOL_LIST).toHaveLength(8);
        expect(FREE_LAB_TOOL_LIST.map(tool => tool.unit)).toEqual(['m', 'm/s', 's', 'N', 'N', 'N', 'J', 'kg·m/s']);
        const all = readAtNearestFrame(config, simulation, 0.5);
        expect(new Set(all.values.map(value => value.quantity)).size).toBeGreaterThanOrEqual(8);
    });

    it('读数分组：带 bodyId 的贴物体，其余进系统 HUD', () => {
        const reading = readAtNearestFrame(config, simulation, 0.5);
        const grouped = groupReadings(reading.values);
        expect(grouped.perBody).toHaveLength(1);
        expect(grouped.perBody[0]!.bodyId).toBe('b1');
        expect(grouped.perBody[0]!.lines.every(line => line.includes('='))).toBe(true);
        expect(grouped.system.some(line => line.startsWith('t ='))).toBe(true);
        expect(grouped.system.some(line => line.startsWith('E ='))).toBe(true);
    });

    it('格式统一为「符号 = 数值 单位」，小量用科学计数法且不出现 −0.000', () => {
        expect(
            formatMeasurement({ quantity: 'speed', label: '速率', symbol: 'v', value: 1.2341, unit: 'm/s', time: 0 })
        ).toBe('v = 1.234 m/s');
        expect(
            formatMeasurement({ quantity: 'k', label: '动能', symbol: 'Ek', value: 1.2e-5, unit: 'J', time: 0 })
        ).toBe('Ek = 1.20e-5 J');
        expect(
            formatMeasurement({ quantity: 'f', label: '摩擦力', symbol: 'f', value: -0.0000001, unit: 'N', time: 0 })
        ).toBe('f = -1.00e-7 N');
    });

    it('配置指纹参与可复现性：同配置不同求解器下读数差异只来自轨迹', () => {
        const euler = runFreeLab(config, { solver: 'euler' });
        const analyticalSpeed = readAtNearestFrame(config, simulation, 1, ['speedometer']).values[0]!;
        const eulerSpeed = readAtNearestFrame(config, euler, 1, ['speedometer']).values[0]!;
        expect(eulerSpeed.value).not.toBe(analyticalSpeed.value);
        expect(FREE_LAB_CONFIG_CODEC.hash(config)).toBe(simulation.meta.configHash);
    });
});
