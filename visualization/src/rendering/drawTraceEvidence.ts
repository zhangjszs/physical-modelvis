import { strobeSamples, TRACE_LEGEND, trailAt, type TraceSegment } from '../scientific/traceEvidence';
import { COLORS } from '../utils/colorMap';
import { getThemeTokens } from '../utils/themeTokens';

export function drawTraceEvidence(
    ctx: CanvasRenderingContext2D,
    segments: readonly TraceSegment[],
    time: number,
    px: (x: number) => number,
    py: (y: number) => number,
    isDark: boolean
): void {
    if (segments.length === 0) return;
    ctx.save();
    const stroke = ({ from, to }: TraceSegment) => {
        ctx.moveTo(px(from.position.x), py(from.position.y));
        ctx.lineTo(px(to.position.x), py(to.position.y));
    };
    ctx.strokeStyle = getThemeTokens(isDark).text3;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    // Paint a connected run as one subpath so dense samples do not restart each dash.
    ctx.beginPath();
    let previous: TraceSegment['to'] | undefined;
    for (const segment of segments) {
        const { from, to } = segment;
        if (from !== previous) ctx.moveTo(px(from.position.x), py(from.position.y));
        ctx.lineTo(px(to.position.x), py(to.position.y));
        previous = to;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = COLORS.trajectory;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const { count, partial } = trailAt(segments, time);
    for (let i = 0; i < count; i++) stroke(segments[i]!);
    if (partial) stroke(partial);
    ctx.stroke();
    ctx.fillStyle = getThemeTokens(isDark).text1;
    ctx.beginPath();
    for (const s of strobeSamples(segments)) {
        if (s.t > time) break;
        const x = px(s.position.x);
        const y = py(s.position.y);
        ctx.moveTo(x + 2.6, y);
        ctx.arc(x, y, 2.6, 0, 2 * Math.PI);
    }
    ctx.fill();
    ctx.restore();
}

export function traceLegendRows(recorded: boolean) {
    return [
        { label: recorded ? TRACE_LEGEND.recording : TRACE_LEGEND.engine, value: '' },
        { label: TRACE_LEGEND.played, value: TRACE_LEGEND.strobe }
    ];
}
