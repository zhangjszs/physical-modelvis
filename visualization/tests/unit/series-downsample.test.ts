import { describe, expect, it } from 'vitest';
import { downsampleSeries } from '../../src/scientific/seriesDownsample';

const series = (values: readonly (number | null)[]) => values.map((value, timeS) => Object.freeze({ value, timeS }));

describe('display-only series downsampling', () => {
    it('reduces 100,000 samples without changing endpoints, order or source data', () => {
        const data = Object.freeze(series(Array.from({ length: 100_000 }, (_, i) => i)));
        const output = downsampleSeries(data, 50);
        expect(output).toHaveLength(100);
        expect(output[0]).toBe(data[0]);
        expect(output.at(-1)).toBe(data.at(-1));
        expect(data).toHaveLength(100_000);
        expect(output.every((point, i) => i === 0 || point.timeS > output[i - 1]!.timeS)).toBe(true);
    });

    it('preserves a spike and trough from the same bucket in source order', () => {
        const data = series([0, 8, -5, 0, 0, 1, 0, 0]);
        expect(downsampleSeries(data, 2).slice(0, 3)).toEqual([data[0], data[1], data[2]]);
        expect(downsampleSeries(data, 1).map(p => p.value)).toEqual([0, 8, -5, 0]);
    });

    it('never joins across missing ranges, even when breaks exceed the bucket count', () => {
        const data = series([null, 0, 9, 3, null, null, 4, -2, null, 0, 5, null, null]);
        expect(downsampleSeries(data, 1).map(s => s.timeS)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12]);
        expect(downsampleSeries(series([null, null, null, null]), 1).map(s => s.timeS)).toEqual([0, 3]);
    });

    it('returns a separate display array for short data, and rejects invalid bucket counts', () => {
        const data = series([0, null, -4]);
        const output = downsampleSeries(data, 2);
        expect(output).toEqual(data);
        expect(output).not.toBe(data);
        expect(downsampleSeries([], 1)).toEqual([]);
        expect(() => downsampleSeries(data, 0)).toThrow(RangeError);
    });
});
