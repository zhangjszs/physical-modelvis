export interface SeriesSample {
    readonly timeS: number;
    readonly value: number | null;
}

/**
 * Pick source samples for a display series. Each contiguous finite part of an
 * index bucket keeps its min/max in input order; endpoints flank every gap.
 * One original null represents each contiguous gap (more gaps may exceed the
 * nominal bucket budget). No averaging, replacement values or source writes.
 */
export function downsampleSeries<T extends SeriesSample>(samples: readonly T[], buckets: number): T[] {
    if (!Number.isSafeInteger(buckets) || buckets < 1) throw new RangeError('Expected a positive bucket count.');
    if (samples.length <= 2 * buckets) return samples.slice();

    const width = Math.ceil(samples.length / buckets);
    const result: T[] = [];
    let last = -1;
    let min = -1;
    let max = -1;
    const add = (i: number) => {
        if (i <= last) return;
        result.push(samples[i]!);
        last = i;
    };
    const flush = () => {
        if (min < 0) return;
        add(Math.min(min, max));
        add(Math.max(min, max));
        min = max = -1;
    };

    for (let i = 0; i < samples.length; i++) {
        if (i % width === 0) flush();
        const sample = samples[i]!;
        const before = samples[i - 1];
        const next = samples[i + 1];
        if (sample.value === null) {
            if (i === 0 || before?.value !== null || i === samples.length - 1) add(i);
            continue;
        }
        if (i === 0 || before?.value === null) add(i);
        if (min < 0 || sample.value < samples[min]!.value!) min = i;
        if (max < 0 || sample.value > samples[max]!.value!) max = i;
        if (!next || next.value === null) {
            flush();
            add(i);
        }
    }

    return result;
}
