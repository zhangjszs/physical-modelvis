type Position = { x: number; y: number };
export type TraceSample = { t: number; position: Position };
export type TraceSegment = { from: TraceSample; to: TraceSample };

export const STROBE_STEP_S = 0.25;
export const TRACE_LEGEND = {
    engine: 'Path 引擎全段（预测虚线）',
    recording: 'Path 合成 CSV（全段虚线，缺测断开）',
    played: 'Trail 已走实线',
    strobe: 'Strobe 0.25 s 等时点'
} as const;

const continuousCache = new WeakMap<readonly TraceSample[], TraceSegment[]>();
const pairCache = new WeakMap<readonly TraceSample[], TraceSegment[]>();

/** CSV 只消费源提供的合法成对段，永不通过相邻数组项擅自跨缺测。 */
export function traceSegments(samples: readonly TraceSample[], independentPairs = false): readonly TraceSegment[] {
    const cache = independentPairs ? pairCache : continuousCache;
    const existing = cache.get(samples);
    if (existing) return existing;
    const segments: TraceSegment[] = [];
    for (let i = 1; i < samples.length; i += independentPairs ? 2 : 1) {
        const from = samples[i - 1]!;
        const to = samples[i]!;
        if (
            to.t > from.t &&
            [from.t, to.t, from.position.x, from.position.y, to.position.x, to.position.y].every(Number.isFinite)
        ) {
            segments.push({ from, to });
        }
    }
    cache.set(samples, segments);
    return segments;
}

export function traceCountAt<T>(items: readonly T[], time: number, timeOf: (item: T) => number): number {
    if (!Number.isFinite(time)) return 0;
    let lo = 0;
    let hi = items.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (timeOf(items[mid]!) <= time) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

function interpolate(segment: TraceSegment, t: number): TraceSample {
    const { from, to } = segment;
    const k = (t - from.t) / (to.t - from.t);
    return {
        t,
        position: {
            x: from.position.x + (to.position.x - from.position.x) * k,
            y: from.position.y + (to.position.y - from.position.y) * k
        }
    };
}

const endTime = (segment: TraceSegment) => segment.to.t;
/** seek 可任意回绕；完成段 + 最多一段插值，缺测时没有插值端点。 */
export function trailAt(segments: readonly TraceSegment[], t: number) {
    const count = traceCountAt(segments, t, endTime);
    const next = segments[count];
    return {
        count,
        partial: next && t > next.from.t && t < next.to.t ? { from: next.from, to: interpolate(next, t) } : null
    };
}

const strobeCache = new WeakMap<readonly TraceSegment[], TraceSample[]>();
/** 时间格而非数组抽样。跳过缺测的格子，保留原始时钟相位。 */
export function strobeSamples(segments: readonly TraceSegment[]): readonly TraceSample[] {
    const cached = strobeCache.get(segments);
    if (cached) return cached;
    const result: TraceSample[] = [];
    const origin = segments[0]?.from.t;
    const end = segments.at(-1)?.to.t;
    if (origin === undefined || end === undefined) return result;
    let cursor = 0;
    for (let i = 0; i < 2048; i++) {
        const t = origin + i * STROBE_STEP_S;
        if (t > end) break;
        while (segments[cursor] && segments[cursor]!.to.t < t) cursor += 1;
        const segment = segments[cursor];
        if (segment && t >= segment.from.t) result.push(interpolate(segment, t));
    }
    strobeCache.set(segments, result);
    return result;
}
