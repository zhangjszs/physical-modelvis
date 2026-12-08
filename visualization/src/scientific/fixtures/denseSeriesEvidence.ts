import { downsampleSeries } from '../seriesDownsample';

export const DENSE_SAMPLE_COUNT = 12_000;
export const DENSE_BUCKETS = 96;
const peaks = new Map([
    [1111, 250.125],
    [2899, -190.375],
    [5509, 140.03125],
    [9011, -128.0625]
]);

/** Deterministic synthetic amplitude (arbitrary units), not a measurement or a solver result. */
export function createDenseSeriesEvidence() {
    const raw = Array.from({ length: DENSE_SAMPLE_COUNT }, (_, index) => ({
        index,
        timeS: index / 1000,
        value:
            (index >= 4000 && index < 4320) || (index >= 8240 && index < 8560)
                ? null
                : (peaks.get(index) ?? index / 997 + 0.123456789)
    }));
    const display = downsampleSeries(raw, DENSE_BUCKETS);
    const values = display.flatMap(({ value }) => (value === null ? [] : [value]));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const cursorFraction = (timeS: number) => timeS / raw[raw.length - 1]!.timeS;
    const x = (timeS: number) => 6 + 588 * cursorFraction(timeS);
    let gap = true;
    let path = '';
    for (const { timeS, value } of display) {
        if (value === null) {
            gap = true;
        } else {
            path += `${gap ? 'M' : 'L'}${x(timeS).toFixed(3)} ${(6 + (148 * (max - value)) / (max - min)).toFixed(3)}`;
            gap = false;
        }
    }
    return { raw, display, path, min, max, x };
}
