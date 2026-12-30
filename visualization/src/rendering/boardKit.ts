/**
 * 2D 板书统一视觉语言组件。
 *
 * 所有场景共用同一套矢量箭头、受力/速度分量、虚实轨迹、等时点、参考线、
 * 坐标刻度、关键时刻标记与标签避让，避免每个文件各画一套箭头和标签。
 *
 * 约束：
 *  - 只接收屏幕坐标与已换算好的数值，不读取也不推导物理量；
 *  - 颜色语义沿用 scientific/quantitySemantics（速度实线 / 加速度虚线 / 力点划线）；
 *  - 标签通过 LabelPlacer 统一登记包围盒，避免互相压字和越界。
 */

import { QUANTITY_SEMANTICS, quantityColor, type ScientificQuantity } from '../scientific/quantitySemantics';
import { getThemeTokens } from '../utils/themeTokens';

export interface Point {
    x: number;
    y: number;
}

export interface Bounds {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface LabelOptions {
    /** 相对锚点的首选方位；自动避让失败时依次回退 */
    side?: 'right' | 'left' | 'above' | 'below';
    color?: string;
    font?: string;
    /** 标签与锚点距离 */
    gap?: number;
    /** 是否绘制与锚点的引线 */
    leader?: boolean;
    /** 背景描边（默认用画布底色） */
    halo?: string;
    align?: 'left' | 'center' | 'right';
}

interface PlacedLabel {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface LabelPlacer {
    /** 登记标签并返回绘制左上角（已避让） */
    place(text: string, anchor: Point, opts?: LabelOptions): PlacedLabel;
    /** 绘制（含避让与描边） */
    draw(text: string, anchor: Point, opts?: LabelOptions): PlacedLabel;
    /** 只登记，不绘制（给外部自行绘制用） */
    reserve(box: PlacedLabel): void;
    readonly boxes: readonly PlacedLabel[];
}

function overlaps(a: PlacedLabel, b: PlacedLabel): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

const SIDE_CANDIDATES: Record<NonNullable<LabelOptions['side']>, Array<[number, number]>> = {
    right: [
        [1, -0.5],
        [1, 0.4],
        [-1, -0.5],
        [0, -1],
        [0, 1]
    ],
    left: [
        [-1, -0.5],
        [-1, 0.4],
        [1, -0.5],
        [0, -1],
        [0, 1]
    ],
    above: [
        [0.5, -1],
        [-0.2, -1],
        [1, -0.2],
        [-1, -0.2],
        [0, 1]
    ],
    below: [
        [0.5, 1],
        [-0.2, 1],
        [1, 0.2],
        [-1, 0.2],
        [0, -1]
    ]
};

/**
 * 标签避让器：所有板书标签先登记、后绘制。
 * 与锚点相对方位优先，碰撞时按候选方位回退，最后仍碰撞则沿 y 微移。
 */
export function createLabelPlacer(
    ctx: CanvasRenderingContext2D,
    bounds: Bounds,
    isDark: boolean,
    defaultFont = 'bold 11px sans-serif'
): LabelPlacer {
    const boxes: PlacedLabel[] = [];
    const halo = isDark ? '#0f172a' : '#f8fafc';
    const fallback = (anchor: Point, opts: LabelOptions | undefined, w: number, h: number): PlacedLabel => {
        const gap = opts?.gap ?? 8;
        const candidates = SIDE_CANDIDATES[opts?.side ?? 'right'];
        let best: PlacedLabel | null = null;
        let bestOverlap = Number.POSITIVE_INFINITY;
        for (const [dx, dy] of candidates) {
            let x: number;
            if (dx > 0) x = anchor.x + gap;
            else if (dx < 0) x = anchor.x - gap - w;
            else x = anchor.x - w / 2;
            let y: number;
            if (dy > 0) y = anchor.y + gap;
            else if (dy < 0) y = anchor.y - gap - h;
            else y = anchor.y - h / 2;
            x = Math.max(bounds.x, Math.min(bounds.x + bounds.w - w, x));
            y = Math.max(bounds.y, Math.min(bounds.y + bounds.h - h, y));
            const box = { x, y, w, h };
            const overlap = boxes.reduce((sum, other) => sum + (overlaps(box, other) ? 1 : 0), 0);
            if (overlap < bestOverlap) {
                best = box;
                bestOverlap = overlap;
            }
            if (overlap === 0) {
                best = box;
                break;
            }
        }
        return best ?? { x: anchor.x, y: anchor.y, w, h };
    };

    const measure = (text: string, opts?: LabelOptions) => {
        ctx.save();
        ctx.font = opts?.font ?? defaultFont;
        const w = ctx.measureText(text).width + 4;
        const h = parseInt((opts?.font ?? defaultFont).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '11', 10) + 4;
        ctx.restore();
        return { w, h };
    };

    return {
        boxes,
        reserve: box => boxes.push(box),
        place(text, anchor, opts) {
            const { w, h } = measure(text, opts);
            const box = fallback(anchor, opts, w, h);
            boxes.push(box);
            return box;
        },
        draw(text, anchor, opts) {
            const box = this.place(text, anchor, opts);
            ctx.save();
            ctx.font = opts?.font ?? defaultFont;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = opts?.halo ?? halo;
            ctx.lineWidth = 4;
            ctx.strokeText(text, box.x + 2, box.y + 2);
            ctx.fillStyle = opts?.color ?? (isDark ? '#e2e8f0' : '#1e293b');
            ctx.fillText(text, box.x + 2, box.y + 2);
            if (opts?.leader) {
                ctx.strokeStyle = opts.color ?? (isDark ? '#94a3b8' : '#475569');
                ctx.globalAlpha = 0.6;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(anchor.x, anchor.y);
                ctx.lineTo(box.x + box.w / 2, box.y + box.h / 2);
                ctx.stroke();
                ctx.globalAlpha = 1;
            }
            ctx.restore();
            return box;
        }
    };
}

export interface VectorOptions {
    from: Point;
    to: Point;
    color: string;
    label?: string;
    labelSide?: LabelOptions['side'];
    labelFont?: string;
    dash?: readonly number[];
    width?: number;
    /** 箭头头部长度上限 */
    head?: number;
    placer?: LabelPlacer;
    /** 是否把标签画在箭头末端（默认是） */
    labelAtEnd?: boolean;
}

/**
 * 高质量矢量箭头：圆头线杆 + 实心箭头，可选虚线、标签避让。
 * 与旧 drawArrow 的差异：箭头头部按长度自适应且带主题描边，短矢量不畸形。
 */
export function drawVector(ctx: CanvasRenderingContext2D, opts: VectorOptions): void {
    const { from, to, color } = opts;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const angle = Math.atan2(dy, dx);
    const head = Math.min(opts.head ?? 11, Math.max(6, len * 0.32));
    const shaftEnd = { x: to.x - Math.cos(angle) * head * 0.85, y: to.y - Math.sin(angle) * head * 0.85 };
    ctx.save();
    if (opts.dash) ctx.setLineDash([...opts.dash]);
    ctx.strokeStyle = color;
    ctx.lineWidth = opts.width ?? (len > 70 ? 2.6 : 2.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(shaftEnd.x, shaftEnd.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const half = head * 0.42;
    const nx = Math.cos(angle + Math.PI / 2);
    const ny = Math.sin(angle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - Math.cos(angle) * head + nx * half, to.y - Math.sin(angle) * head + ny * half);
    ctx.lineTo(to.x - Math.cos(angle) * head - nx * half, to.y - Math.sin(angle) * head - ny * half);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
    if (opts.label) {
        const anchor = opts.labelAtEnd === false ? from : to;
        const optsLabel: LabelOptions = {
            side: opts.labelSide ?? (Math.abs(dx) > Math.abs(dy) ? 'right' : 'above'),
            color,
            font: opts.labelFont ?? 'bold 11px sans-serif',
            gap: 7
        };
        if (opts.placer) opts.placer.draw(opts.label, anchor, optsLabel);
        else {
            ctx.save();
            ctx.font = optsLabel.font!;
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(opts.label, anchor.x + 6, anchor.y - 8);
            ctx.restore();
        }
    }
}

/** 速度 / 加速度 / 力 的语义箭头：颜色与线型取自 quantitySemantics。 */
export function drawQuantityVector(
    ctx: CanvasRenderingContext2D,
    quantity: ScientificQuantity,
    opts: Omit<VectorOptions, 'color' | 'dash'> & { isDark: boolean }
): void {
    const style = QUANTITY_SEMANTICS[quantity];
    drawVector(ctx, {
        ...opts,
        color: quantityColor(quantity, opts.isDark),
        dash: style.dash.length ? style.dash : undefined
    });
}

/**
 * 速度分解：合速度实线，水平/竖直分量虚线，并画直角标记。
 * @param vx,vy 已换算为屏幕像素的分量（y 向下为正）
 */
export function drawVectorComponents(
    ctx: CanvasRenderingContext2D,
    origin: Point,
    vx: number,
    vy: number,
    color: string,
    opts?: { labels?: [string, string, string]; placer?: LabelPlacer; isDark?: boolean }
): void {
    const labels = opts?.labels ?? ['vₓ', 'vᵧ', 'v'];
    const placer = opts?.placer;
    const isDark = opts?.isDark ?? true;
    const corner = { x: origin.x + vx, y: origin.y + vy };
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.4;
    if (Math.abs(vx) > 1) {
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(corner.x, origin.y);
        ctx.stroke();
    }
    if (Math.abs(vy) > 1) {
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(origin.x, corner.y);
        ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // 直角标记
    const sx = Math.sign(vx) || 1;
    const sy = Math.sign(vy) || 1;
    if (Math.abs(vx) > 12 && Math.abs(vy) > 12) {
        const s = Math.min(8, Math.abs(vx) / 2, Math.abs(vy) / 2);
        ctx.beginPath();
        ctx.moveTo(origin.x + sx * s, origin.y);
        ctx.lineTo(origin.x + sx * s, origin.y + sy * s);
        ctx.lineTo(origin.x, origin.y + sy * s);
        ctx.stroke();
    }
    ctx.restore();
    if (Math.abs(vx) > 6) {
        const anchor = { x: corner.x, y: origin.y };
        if (placer) placer.draw(labels[0], anchor, { side: 'right', color, font: 'bold 10px sans-serif' });
        else drawPlainLabel(ctx, labels[0], anchor, color, isDark);
    }
    if (Math.abs(vy) > 6) {
        const anchor = { x: origin.x, y: corner.y };
        if (placer) placer.draw(labels[1], anchor, { side: 'left', color, font: 'bold 10px sans-serif' });
        else drawPlainLabel(ctx, labels[1], anchor, color, isDark);
    }
    drawVector(ctx, { from: origin, to: corner, color, label: labels[2], placer });
}

function drawPlainLabel(
    ctx: CanvasRenderingContext2D,
    text: string,
    anchor: Point,
    color: string,
    isDark: boolean
): void {
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.lineWidth = 3;
    ctx.strokeText(text, anchor.x + 5, anchor.y - 6);
    ctx.fillStyle = color;
    ctx.fillText(text, anchor.x + 5, anchor.y - 6);
    ctx.restore();
}

export type TraceStyle = 'solid' | 'dashed' | 'ghost';

/** 轨迹线：已走实线 / 未走虚线 / 参考虚线（低透明度）。 */
export function drawTracePath(
    ctx: CanvasRenderingContext2D,
    points: readonly Point[],
    style: TraceStyle,
    color: string,
    opts?: { width?: number; from?: number; to?: number }
): void {
    if (points.length < 2) return;
    const from = Math.max(0, opts?.from ?? 0);
    const to = Math.min(points.length - 1, opts?.to ?? points.length - 1);
    if (to <= from) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = opts?.width ?? (style === 'ghost' ? 1.4 : 2.4);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (style === 'dashed') ctx.setLineDash([6, 5]);
    else if (style === 'ghost') {
        ctx.setLineDash([4, 6]);
        ctx.globalAlpha = 0.55;
    }
    ctx.beginPath();
    ctx.moveTo(points[from]!.x, points[from]!.y);
    for (let i = from + 1; i <= to; i += 1) ctx.lineTo(points[i]!.x, points[i]!.y);
    ctx.stroke();
    ctx.restore();
}

/** 等时点：小空心圆 + 中心点；颜色取轨迹色。 */
export function drawEqualTimeDots(
    ctx: CanvasRenderingContext2D,
    points: readonly Point[],
    color: string,
    opts?: { step?: number; upTo?: number; radius?: number }
): void {
    const step = Math.max(1, opts?.step ?? 4);
    const upTo = Math.min(points.length - 1, opts?.upTo ?? points.length - 1);
    const radius = opts?.radius ?? 2.4;
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    for (let i = 0; i <= upTo; i += step) {
        const p = points[i]!;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

export interface ReferenceLineOptions {
    from: Point;
    to: Point;
    label?: string;
    color: string;
    dash?: readonly number[];
    placer?: LabelPlacer;
    labelSide?: LabelOptions['side'];
    labelFont?: string;
}

/** 参考线（水平/竖直/任意）：虚线 + 端点标签。 */
export function drawReferenceLine(ctx: CanvasRenderingContext2D, opts: ReferenceLineOptions): void {
    const { from, to, color } = opts;
    if (Math.hypot(to.x - from.x, to.y - from.y) < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([...(opts.dash ?? [5, 5])]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
    if (opts.label) {
        const anchor = to;
        if (opts.placer) {
            opts.placer.draw(opts.label, anchor, {
                side: opts.labelSide ?? 'above',
                color,
                font: opts.labelFont ?? 'bold 10px sans-serif'
            });
        } else {
            drawPlainLabel(ctx, opts.label, anchor, color, true);
        }
    }
}

export interface KeyMomentOptions {
    at: Point;
    label: string;
    color: string;
    placer?: LabelPlacer;
    side?: LabelOptions['side'];
    radius?: number;
    /** 空心 / 实心 */
    hollow?: boolean;
    pulse?: number;
}

/** 关键时刻标记：圆点 + 光环 + 避让标签。 */
export function drawKeyMoment(ctx: CanvasRenderingContext2D, opts: KeyMomentOptions): void {
    const { at, color } = opts;
    const radius = opts.radius ?? 4.5;
    ctx.save();
    if (opts.pulse !== undefined) {
        ctx.globalAlpha = 0.22 * (0.6 + 0.4 * Math.sin(opts.pulse));
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(at.x, at.y, radius * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (opts.hollow) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(at.x, at.y, radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
    if (opts.label) {
        if (opts.placer) {
            opts.placer.draw(opts.label, at, {
                side: opts.side ?? 'above',
                color,
                font: 'bold 11px sans-serif',
                gap: 9,
                leader: true
            });
        } else {
            drawPlainLabel(ctx, opts.label, at, color, true);
        }
    }
}

/** "漂亮"刻度：优先 1/2/5×10^k 步长，返回 [min, max] 内的刻度值。 */
export function niceTicks(min: number, max: number, target = 5): number[] {
    if (!(Number.isFinite(min) && Number.isFinite(max)) || max <= min) return [min];
    const raw = (max - min) / Math.max(1, target);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const first = Math.ceil(min / step) * step;
    const ticks: number[] = [];
    for (let v = first; v <= max + step * 1e-6; v += step) {
        ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
        if (ticks.length > 32) break;
    }
    return ticks;
}

export interface AxisOptions {
    /** 轴起点（原点） */
    origin: Point;
    /** 轴方向长度 */
    length: number;
    direction: 'x' | 'y';
    /** 数据范围（用于刻度） */
    min: number;
    max: number;
    ticks?: number;
    color?: string;
    font?: string;
    /** 单位文字 */
    unit?: string;
    /** 刻度值格式化 */
    format?: (v: number) => string;
    /** 轴标签 */
    label?: string;
    isDark?: boolean;
}

/**
 * 带刻度线的坐标轴。x 轴向右、y 轴向上（屏幕 y 减小方向），
 * 原点与长度由场景按 plot 区域给出。
 */
export function drawAxis(ctx: CanvasRenderingContext2D, opts: AxisOptions): void {
    const isDark = opts.isDark ?? true;
    const color = opts.color ?? (isDark ? '#94a3b8' : '#64748b');
    const font = opts.font ?? '10px monospace';
    const values = niceTicks(opts.min, opts.max, opts.ticks ?? 5);
    const span = Math.max(1e-9, opts.max - opts.min);
    const format =
        opts.format ??
        ((v: number) =>
            Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(0) : String(Number(v.toFixed(2))));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.2;
    ctx.font = font;
    ctx.textAlign = opts.direction === 'x' ? 'center' : 'right';
    ctx.textBaseline = opts.direction === 'x' ? 'top' : 'middle';
    ctx.beginPath();
    if (opts.direction === 'x') {
        ctx.moveTo(opts.origin.x, opts.origin.y);
        ctx.lineTo(opts.origin.x + opts.length, opts.origin.y);
        ctx.stroke();
        for (const v of values) {
            const x = opts.origin.x + ((v - opts.min) / span) * opts.length;
            ctx.beginPath();
            ctx.moveTo(x, opts.origin.y);
            ctx.lineTo(x, opts.origin.y + 4);
            ctx.stroke();
            ctx.fillText(format(v), x, opts.origin.y + 6, Math.max(24, opts.length / Math.max(2, values.length)));
        }
        if (opts.unit) {
            ctx.textAlign = 'right';
            ctx.fillText(opts.unit, opts.origin.x + opts.length, opts.origin.y + 20);
        }
    } else {
        ctx.moveTo(opts.origin.x, opts.origin.y);
        ctx.lineTo(opts.origin.x, opts.origin.y - opts.length);
        ctx.stroke();
        for (const v of values) {
            const y = opts.origin.y - ((v - opts.min) / span) * opts.length;
            ctx.beginPath();
            ctx.moveTo(opts.origin.x, y);
            ctx.lineTo(opts.origin.x - 4, y);
            ctx.stroke();
            ctx.fillText(format(v), opts.origin.x - 6, y);
        }
        if (opts.unit) {
            ctx.textAlign = 'left';
            ctx.fillText(opts.unit, opts.origin.x + 4, opts.origin.y - opts.length - 4);
        }
    }
    if (opts.label) {
        ctx.textAlign = 'right';
        ctx.fillText(
            opts.label,
            opts.direction === 'x' ? opts.origin.x + opts.length - 4 : opts.origin.x + 4,
            opts.direction === 'x' ? opts.origin.y - 4 : opts.origin.y - opts.length - 4
        );
    }
    ctx.restore();
}

/** 世界坐标 → 屏幕坐标的自动缩放（等比、留边、退化保护）。 */
export interface WorldFrame {
    scale: number;
    toScreen: (x: number, y: number) => Point;
    toWorld: (px: number, py: number) => Point;
    bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

export function createWorldFrame(
    plot: Bounds,
    points: readonly Point[],
    opts?: { pad?: number; equalAspect?: boolean; includeOrigin?: boolean }
): WorldFrame {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const p of points) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
    }
    if (!Number.isFinite(minX)) {
        minX = -1;
        maxX = 1;
        minY = -1;
        maxY = 1;
    }
    if (opts?.includeOrigin) {
        minX = Math.min(minX, 0);
        maxX = Math.max(maxX, 0);
        minY = Math.min(minY, 0);
        maxY = Math.max(maxY, 0);
    }
    const pad = opts?.pad ?? 26;
    const availW = Math.max(1, plot.w - pad * 2);
    const availH = Math.max(1, plot.h - pad * 2);
    const spanX = Math.max(1e-9, maxX - minX);
    const spanY = Math.max(1e-9, maxY - minY);
    const equal = opts?.equalAspect !== false;
    const scale = equal ? Math.min(availW / spanX, availH / spanY) : Math.min(availW / spanX, availH / spanY);
    const offsetX = plot.x + pad + (availW - spanX * scale) / 2;
    const offsetY = plot.y + pad + (availH - spanY * scale) / 2;
    return {
        scale,
        bounds: { minX, maxX, minY, maxY },
        toScreen: (x, y) => ({ x: offsetX + (x - minX) * scale, y: offsetY + (maxY - y) * scale }),
        toWorld: (px, py) => ({ x: minX + (px - offsetX) / scale, y: maxY - (py - offsetY) / scale })
    };
}

/** 数学符号：统一上下标写法，避免场景里混用 "^2"、"m/s^2"。 */
export const MATH = {
    sub: (s: string | number): string =>
        String(s)
            .split('')
            .map(
                ch =>
                    ({
                        '0': '₀',
                        '1': '₁',
                        '2': '₂',
                        '3': '₃',
                        '4': '₄',
                        '5': '₅',
                        '6': '₆',
                        '7': '₇',
                        '8': '₈',
                        '9': '₉',
                        '-': '₋',
                        '+': '₊'
                    })[ch] ?? ch
            )
            .join(''),
    sup: (s: string | number): string =>
        String(s)
            .split('')
            .map(
                ch =>
                    ({
                        '0': '⁰',
                        '1': '¹',
                        '2': '²',
                        '3': '³',
                        '4': '⁴',
                        '5': '⁵',
                        '6': '⁶',
                        '7': '⁷',
                        '8': '⁸',
                        '9': '⁹',
                        '-': '⁻',
                        '+': '⁺'
                    })[ch] ?? ch
            )
            .join(''),
    vec: (s: string): string => `${s}⃗`,
    times: '×',
    approx: '≈',
    deg: '°'
};

/** 画布底色（供标签描边与标记使用）。 */
export function boardBackground(isDark: boolean): string {
    return isDark ? '#0f172a' : '#f8fafc';
}

/** 主题次要文字色。 */
export function boardMuted(isDark: boolean): string {
    return getThemeTokens(isDark).text3;
}
