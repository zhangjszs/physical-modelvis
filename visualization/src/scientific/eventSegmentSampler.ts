// A discontinuity partitions a sorted trajectory at its first post-event sample.
export type EventSide = 'before' | 'after';

export function firstAtOrAfter<T extends { readonly t: number }>(points: readonly T[], timeS: number): number {
    let lo = 0;
    let hi = points.length;
    while (lo < hi) {
        const mid = lo + Math.floor((hi - lo) / 2);
        if (points[mid]!.t < timeS) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

export function sampleEventSegment<T extends { readonly t: number }>(
    points: readonly T[],
    timeS: number,
    eventS: number,
    side: EventSide,
    interpolate: (a: T, b: T, timeS: number) => T,
    extendBoundary: (from: T, timeS: number) => T
): { segment: 0 | 1; sample: T } | null {
    if (!points.length || !Number.isFinite(timeS) || !Number.isFinite(eventS)) return null;
    const split = firstAtOrAfter(points, eventS);
    const before = timeS < eventS || (timeS === eventS && side === 'before');
    const lo = before ? 0 : split;
    const hi = before ? split : points.length;
    if (lo === hi) return null; // No observation of that side; do not borrow the other side.

    const at = firstAtOrAfter(points, timeS);
    const first = points[lo]!;
    const last = points[hi - 1]!;
    let sample: T;
    if (at <= lo) sample = !before && timeS < first.t ? extendBoundary(first, timeS) : first;
    else if (at >= hi) sample = before && timeS > last.t ? extendBoundary(last, timeS) : last;
    else {
        const right = points[at]!;
        sample = right.t === timeS ? right : interpolate(points[at - 1]!, right, timeS);
    }
    return { segment: before ? 0 : 1, sample };
}
