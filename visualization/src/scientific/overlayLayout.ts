export type OverlayPoint = { x: number; y: number };
export type OverlayRect = OverlayPoint & { width: number; height: number };
export type OverlayLabel = { id: string; point: OverlayPoint | null; width: number; height: number };
export type OverlayPlacement = { id: string; point: OverlayPoint; box: OverlayRect; leaderEnd: OverlayPoint };

/** 输入是投影矩阵后的 NDC；透视除法仍可能把相机后方的点投进视口。 */
export function projectOverlayPoint(
    ndc: { x: number; y: number; z: number },
    inFront: boolean,
    width: number,
    height: number
): OverlayPoint | null {
    if (
        !inFront ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0 ||
        ![ndc.x, ndc.y, ndc.z].every(value => Number.isFinite(value) && Math.abs(value) <= 1)
    )
        return null;
    return { x: ((ndc.x + 1) * width) / 2, y: ((1 - ndc.y) * height) / 2 };
}

const overlaps = (a: OverlayRect, b: OverlayRect): boolean =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

const contains = (box: OverlayRect, point: OverlayPoint): boolean =>
    point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

/** 引线同样不能压到控件；以线段与矩形两条轴向区间求交。 */
function lineIntersectsBox(from: OverlayPoint, to: OverlayPoint, box: OverlayRect): boolean {
    let lo = 0;
    let hi = 1;
    for (const [start, end, min, max] of [
        [from.x, to.x, box.x, box.x + box.width],
        [from.y, to.y, box.y, box.y + box.height]
    ] as const) {
        if (start === end) {
            if (start < min || start > max) return false;
        } else {
            const a = (min - start) / (end - start);
            const b = (max - start) / (end - start);
            lo = Math.max(lo, Math.min(a, b));
            hi = Math.min(hi, Math.max(a, b));
            if (lo > hi) return false;
        }
    }
    return true;
}

/** 输入顺序即优先级；只允许一主两辅。无合法位置宁可隐藏，不牺牲 HUD 的可读性。 */
export function layoutOverlay(
    safe: OverlayRect,
    labels: readonly OverlayLabel[],
    blockers: readonly OverlayRect[],
    previous: readonly OverlayPlacement[] = []
): OverlayPlacement[] {
    const placed: OverlayPlacement[] = [];
    for (const { id, point, width, height } of labels.slice(0, 3)) {
        if (!point || width <= 0 || height <= 0 || width > safe.width || height > safe.height || !contains(safe, point))
            continue;
        const occupied = [...blockers, ...placed.map(item => item.box)];
        const { x, y } = point;
        const gap = 11;
        const candidates: OverlayPoint[] = [
            { x: x + gap, y: y - height - gap },
            { x: x - width - gap, y: y - height - gap },
            { x: x + gap, y: y + gap },
            { x: x - width - gap, y: y + gap },
            { x: x - width / 2, y: y - height - gap },
            { x: x - width / 2, y: y + gap }
        ].map(c => ({
            x: clamp(c.x, safe.x, safe.x + safe.width - width),
            y: clamp(c.y, safe.y, safe.y + safe.height - height)
        }));
        const past = previous.find(item => item.id === id);
        // 比较上次实际标绘的位置，而非每帧输入，避免移动时永久黏住。
        if (
            past &&
            candidates.some(
                candidate => Math.abs(past.box.x - candidate.x) <= 2 && Math.abs(past.box.y - candidate.y) <= 2
            )
        ) {
            if (contains(safe, past.box) && contains(safe, { x: past.box.x + width, y: past.box.y + height })) {
                candidates.unshift(past.box);
            }
        }
        for (const candidate of candidates) {
            const box = { x: candidate.x, y: candidate.y, width, height };
            if (contains(box, point) || occupied.some(other => overlaps(box, other))) continue;
            const leaderEnd = { x: clamp(x, box.x, box.x + width), y: clamp(y, box.y, box.y + height) };
            if (occupied.some(other => lineIntersectsBox(point, leaderEnd, other))) continue;
            placed.push({ id, point, box, leaderEnd });
            break;
        }
    }
    return placed;
}
