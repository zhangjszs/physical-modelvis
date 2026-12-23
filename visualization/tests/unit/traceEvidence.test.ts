import { expect, it } from 'vitest';
import { strobeSamples, traceSegments, trailAt } from '../../src/scientific/traceEvidence';

const p = (t: number, x = t) => ({ t, position: { x, y: 0 } });

it('Trail 到非采样时刻精确截断，回拖后不会残留未来轨迹', () => {
    const segments = traceSegments([p(0), p(0.2), p(1)]);
    expect(trailAt(segments, 0.373)).toEqual({ count: 1, partial: { from: p(0.2), to: p(0.373) } });
    expect(trailAt(segments, 0)).toEqual({ count: 0, partial: null });
    expect(trailAt(segments, 1)).toEqual({ count: 2, partial: null });
});

it('Strobe 从时间轴等距取样，不跟随不规则的引擎采样间隔', () => {
    const timestamps = strobeSamples(traceSegments([p(0), p(0.07), p(0.26), p(0.72), p(1)])).map(s => s.t);
    expect(timestamps).toEqual([0, 0.25, 0.5, 0.75, 1]);
});

it('CSV 的 Path、Trail 与 Strobe 都不越过缺测区间', () => {
    const segments = traceSegments([p(0), p(0.25), p(0.75), p(1)], true);
    expect(segments).toHaveLength(2);
    expect(trailAt(segments, 0.5)).toEqual({ count: 1, partial: null });
    expect(strobeSamples(segments).map(s => s.t)).toEqual([0, 0.25, 0.75, 1]);
});
