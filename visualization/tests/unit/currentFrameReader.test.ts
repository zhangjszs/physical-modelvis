import { describe, expect, it, vi } from 'vitest';
import { createCurrentFrameReader } from '../../src/scientific/currentFrameReader';

type Result = { source: string };
type Payload = { x: number };
const result: Result = { source: 'model' };

describe('同帧读取契约', () => {
    it('同一时刻的多个消费者共享同一对象；跳转后重读且不累积旧帧', () => {
        const reader = createCurrentFrameReader<Result, Payload>();
        const sample = vi.fn((x: number) => ({ x }));
        reader.bind(1, result, sample);
        const first = reader.read(result, { runId: 1, timeS: 0 }, 0);
        expect(first).toEqual({ x: 0 });
        expect(reader.read(result, { runId: 1, timeS: 0 }, 0)).toBe(first);
        expect(sample).toHaveBeenCalledTimes(1);
        expect(reader.read(result, { runId: 1, timeS: 1 }, 1)).toEqual({ x: 1 });
        expect(reader.read(result, { runId: 1, timeS: 0 }, 0)).not.toBe(first);
        expect(sample).toHaveBeenCalledTimes(3);
    });

    it('拒绝不同结果、运行轮次和时刻；新一轮同时间不得命中旧帧', () => {
        const reader = createCurrentFrameReader<Result, Payload>();
        const sample = vi.fn((x: number) => ({ x }));
        reader.bind(1, result, sample);
        expect(reader.read({ ...result }, { runId: 1, timeS: 0 }, 0)).toBeNull();
        expect(reader.read(result, { runId: 1, timeS: 0 }, 1)).toBeNull();
        expect(reader.read(result, { runId: 2, timeS: 0 }, 0)).toBeNull();
        expect(reader.read(result, { runId: 1, timeS: Infinity }, Infinity)).toBeNull();
        expect(sample).not.toHaveBeenCalled();

        const before = reader.read(result, { runId: 1, timeS: 0 }, 0);
        const recorded = { source: 'recording' };
        reader.bind(2, recorded, sample);
        expect(reader.read(result, { runId: 1, timeS: 0 }, 0)).toBeNull();
        expect(reader.read(recorded, { runId: 2, timeS: 0 }, 0)).not.toBe(before);
        reader.clear();
        expect(reader.read(recorded, { runId: 2, timeS: 0 }, 0)).toBeNull();
        expect(sample).toHaveBeenCalledTimes(2);
    });

    it('空帧复用，不回退到上一位置也不重复采样', () => {
        const reader = createCurrentFrameReader<Result, Payload>();
        const sample = vi.fn((x: number) => (x === 0 ? { x: 0 } : null));
        reader.bind(1, result, sample);
        expect(reader.read(result, { runId: 1, timeS: 0 }, 0)).toEqual({ x: 0 });
        expect(reader.read(result, { runId: 1, timeS: 0.5 }, 0.5)).toBeNull();
        expect(reader.read(result, { runId: 1, timeS: 0.5 }, 0.5)).toBeNull();
        expect(sample).toHaveBeenCalledTimes(2);
    });
});
