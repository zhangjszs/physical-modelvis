/**
 * 实验数据分析 — 纯函数核心（无 React、无 DOM）
 *
 * 设计约束（WP06）：
 * 1. **每个结果都绑定物理量与单位**，禁止裸数：读数带 `label/unit`，差值、斜率、面积、
 *    拟合系数分别携带由量纲推导出的单位（见 `divideUnits` / `multiplyUnits`）。
 * 2. 不引入第三方数值库；降采样复用 `scientific/seriesDownsample`，保证与现有图表
 *    同一条「保留峰谷/端点、不插值伪造」的显示策略。
 * 3. 所有函数是纯函数，可在 jsdom 之外单测；非法输入返回 `null` 而不是抛错。
 */

import { downsampleSeries, type SeriesSample } from '../scientific/seriesDownsample';

/** 一条带物理量语义的曲线（横/纵轴各自带单位） */
export interface AnalysisSeries {
    /** 稳定键（图表注册表键或 GraphType） */
    key: string;
    /** 纵轴物理量名，如「位移 x」 */
    label: string;
    /** 横轴物理量名，如「时间 t」 */
    xLabel: string;
    xUnit: string;
    yUnit: string;
    /** 颜色（与工作台主题一致） */
    color: string;
    /** 按 x 升序、仅含有限值的采样点 */
    points: Array<{ x: number; y: number }>;
    /** 横轴是否为时间（决定时间游标是否参与同步） */
    timeAxis: boolean;
}

/** 单点读数 */
export interface SeriesReadout {
    seriesKey: string;
    label: string;
    yUnit: string;
    x: number;
    xUnit: string;
    /** 越界返回 null，而不是夹取端点 */
    value: number | null;
}

/** 两点差值 */
export interface DeltaResult {
    x0: number;
    x1: number;
    dx: number;
    y0: number | null;
    y1: number | null;
    dy: number | null;
    /** dy/dx（割线斜率），带推导单位 */
    slopeUnit: string;
    slope: number | null;
}

/** 切线斜率 */
export interface TangentResult {
    x: number;
    slope: number | null;
    unit: string;
    /** 使用的差分方式，供教学解释 */
    method: 'central' | 'forward' | 'backward' | 'none';
    /** 实际参与计算的左右样本 x 范围 */
    window: { from: number; to: number } | null;
}

/** 曲线积分 */
export interface IntegralResult {
    from: number;
    to: number;
    /** 带符号面积（梯形法，y 在横轴下方为负） */
    signedArea: number;
    /** 绝对面积（分段取 |y| 后积分，物理上常用于「通过的路程」类量） */
    absArea: number;
    unit: string;
    samples: number;
}

/** 线性拟合 */
export interface LinearFitResult {
    slope: number;
    intercept: number;
    /** 决定系数 R²；数据退化（全同）时为 1 */
    r2: number;
    n: number;
    slopeUnit: string;
    interceptUnit: string;
    from: number;
    to: number;
    /** 拟合直线上用于叠加绘制的端点 */
    line: Array<{ x: number; y: number }>;
}

/** 理论值 / 实验值对比 */
export interface TheoryComparison {
    label: string;
    unit: string;
    theoretical: number;
    measured: number;
    absoluteError: number;
    /** |measured-theoretical| / |theoretical|；理论值为 0 时为 null */
    relativeError: number | null;
    /** 是否落在给定容差内 */
    withinTolerance: boolean;
}

export function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** 量纲除法：`m`/`s` → `m/s`；`m/s`/`s` → `m/s²`；`J`/`s` → `J/s` */
export function divideUnits(yUnit: string, xUnit: string): string {
    if (!yUnit) return xUnit ? `1/${xUnit}` : '';
    if (!xUnit) return yUnit;
    if (xUnit === 's') {
        // 时间做分母：已含 /s 的加速度/功率类量升级为 /s²，保持教材写法
        if (yUnit.endsWith('/s')) return `${yUnit}²`;
        return `${yUnit}/s`;
    }
    return `${yUnit}/${xUnit}`;
}

/** 量纲乘法：`m/s`·`s` → `m`；其余用中点连接，避免猜错指数 */
export function multiplyUnits(yUnit: string, xUnit: string): string {
    if (!yUnit) return xUnit;
    if (!xUnit) return yUnit;
    if (xUnit === 's' && yUnit.endsWith('/s')) return yUnit.slice(0, -2);
    return `${yUnit}·${xUnit}`;
}

/** 数值显示：保留有效数字，去掉浮点长尾；非有限值用占位符 */
export function formatNumber(value: number | null | undefined, digits = 4): string {
    if (!isFiniteNumber(value)) return '—';
    if (value === 0) return '0';
    const abs = Math.abs(value);
    if (abs >= 1e5 || abs < 1e-4) return value.toExponential(Math.min(digits, 6));
    const fixed = Number(value.toFixed(digits));
    return String(fixed);
}

/** 带单位显示：`2.5 m/s`；空单位时只显示数值 */
export function formatQuantity(value: number | null | undefined, unit: string, digits = 4): string {
    const text = formatNumber(value, digits);
    if (text === '—') return text;
    return unit ? `${text} ${unit}` : text;
}

/** 曲线的 x 范围 */
export function xRange(series: AnalysisSeries): { min: number; max: number } | null {
    if (series.points.length === 0) return null;
    return { min: series.points[0]!.x, max: series.points.at(-1)!.x };
}

/** 在 x 处线性插值取值；越界返回 null（不夹取，避免把端点值冒充任意位置读数） */
export function sampleAt(series: AnalysisSeries, x: number): number | null {
    const points = series.points;
    if (points.length === 0 || !isFiniteNumber(x)) return null;
    const first = points[0]!;
    const last = points.at(-1)!;
    if (x < first.x || x > last.x) return null;
    if (x === first.x) return first.y;
    if (x === last.x) return last.y;

    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid]!.x < x) lo = mid + 1;
        else hi = mid;
    }
    const right = points[lo]!;
    if (right.x === x) return right.y;
    const left = points[lo - 1]!;
    const span = right.x - left.x;
    if (span === 0) return right.y;
    return left.y + ((x - left.x) / span) * (right.y - left.y);
}

/** 任意位置读数：返回该曲线在 x 处的物理量 */
export function readSeriesAt(series: AnalysisSeries, x: number): SeriesReadout {
    return {
        seriesKey: series.key,
        label: series.label,
        yUnit: series.yUnit,
        x,
        xUnit: series.xUnit,
        value: sampleAt(series, x)
    };
}

/** 两点差值（割线斜率单位由量纲推导） */
export function twoPointDelta(series: AnalysisSeries, x0: number, x1: number): DeltaResult {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    const y0 = sampleAt(series, a);
    const y1 = sampleAt(series, b);
    const dx = b - a;
    const dy = y0 !== null && y1 !== null ? y1 - y0 : null;
    return {
        x0: a,
        x1: b,
        dx,
        y0,
        y1,
        dy,
        slopeUnit: divideUnits(series.yUnit, series.xUnit),
        slope: dy !== null && dx !== 0 ? dy / dx : null
    };
}

/**
 * 切线斜率：以 x 为中心的对称差分，窗口默认为相邻两个采样点的跨度。
 * 若采样过稀（找不到左右邻点）退回单侧差分，并在结果里标注方法。
 */
export function tangentSlope(series: AnalysisSeries, x: number, halfWindow?: number): TangentResult {
    const points = series.points;
    const unit = divideUnits(series.yUnit, series.xUnit);
    if (points.length < 2 || !isFiniteNumber(x)) {
        return { x, slope: null, unit, method: 'none', window: null };
    }
    const first = points[0]!;
    const last = points.at(-1)!;
    if (x < first.x || x > last.x) return { x, slope: null, unit, method: 'none', window: null };

    // 相邻样本的平均间距作为默认半窗
    const step = halfWindow ?? (last.x - first.x) / Math.max(1, points.length - 1);
    const leftX = Math.max(first.x, x - step);
    const rightX = Math.min(last.x, x + step);
    const yLeft = sampleAt(series, leftX);
    const yRight = sampleAt(series, rightX);

    if (yLeft !== null && yRight !== null && rightX > leftX) {
        return {
            x,
            slope: (yRight - yLeft) / (rightX - leftX),
            unit,
            method: leftX < x && rightX > x ? 'central' : 'forward',
            window: { from: leftX, to: rightX }
        };
    }

    // 边界退化为单侧差分
    const forwardX = Math.min(last.x, x + step);
    const backwardX = Math.max(first.x, x - step);
    const yAt = sampleAt(series, x);
    const yF = sampleAt(series, forwardX);
    const yB = sampleAt(series, backwardX);
    if (yAt !== null && yF !== null && forwardX > x) {
        return {
            x,
            slope: (yF - yAt) / (forwardX - x),
            unit,
            method: 'forward',
            window: { from: x, to: forwardX }
        };
    }
    if (yAt !== null && yB !== null && x > backwardX) {
        return {
            x,
            slope: (yAt - yB) / (x - backwardX),
            unit,
            method: 'backward',
            window: { from: backwardX, to: x }
        };
    }
    return { x, slope: null, unit, method: 'none', window: null };
}

/**
 * 梯形法积分 ∫y dx。端点用线性插值补齐；缺测区间不计入（不做零填充伪造面积）。
 * 面积单位 = yUnit·xUnit（如 J·s、m·s）。
 */
export function integrateArea(series: AnalysisSeries, from: number, to: number): IntegralResult {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const unit = multiplyUnits(series.yUnit, series.xUnit);
    const inside = series.points.filter(p => p.x > a && p.x < b);

    const nodes: Array<{ x: number; y: number }> = [];
    const yA = sampleAt(series, a);
    const yB = sampleAt(series, b);
    if (yA !== null) nodes.push({ x: a, y: yA });
    nodes.push(...inside);
    if (yB !== null) nodes.push({ x: b, y: yB });
    if (nodes.length < 2) {
        return { from: a, to: b, signedArea: 0, absArea: 0, unit, samples: nodes.length };
    }

    let signedArea = 0;
    let absArea = 0;
    for (let i = 1; i < nodes.length; i++) {
        const p0 = nodes[i - 1]!;
        const p1 = nodes[i]!;
        const width = p1.x - p0.x;
        signedArea += ((p0.y + p1.y) / 2) * width;
        absArea += ((Math.abs(p0.y) + Math.abs(p1.y)) / 2) * width;
    }
    return { from: a, to: b, signedArea, absArea, unit, samples: nodes.length };
}

/** 最小二乘线性拟合 y = slope·x + intercept（仅用 [from, to] 内的样本） */
export function linearFit(series: AnalysisSeries, from?: number, to?: number): LinearFitResult | null {
    const range = xRange(series);
    if (!range) return null;
    const a = from ?? range.min;
    const b = to ?? range.max;
    const selected = series.points.filter(p => p.x >= Math.min(a, b) && p.x <= Math.max(a, b));
    if (selected.length < 2) return null;

    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (const p of selected) {
        sumX += p.x;
        sumY += p.y;
        sumXY += p.x * p.y;
        sumXX += p.x * p.x;
    }
    const n = selected.length;
    const denominator = n * sumXX - sumX * sumX;
    if (denominator === 0) return null;
    const slope = (n * sumXY - sumX * sumY) / denominator;
    const intercept = (sumY - slope * sumX) / n;

    let ssRes = 0;
    let ssTot = 0;
    const meanY = sumY / n;
    for (const p of selected) {
        const predicted = slope * p.x + intercept;
        ssRes += (p.y - predicted) ** 2;
        ssTot += (p.y - meanY) ** 2;
    }
    const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
    const lo = selected[0]!;
    const hi = selected.at(-1)!;
    return {
        slope,
        intercept,
        r2,
        n,
        slopeUnit: divideUnits(series.yUnit, series.xUnit),
        interceptUnit: series.yUnit,
        from: lo.x,
        to: hi.x,
        line: [
            { x: lo.x, y: slope * lo.x + intercept },
            { x: hi.x, y: slope * hi.x + intercept }
        ]
    };
}

/** 理论值与实验值对比；relativeError 在理论值为 0 时返回 null（不伪造 0%） */
export function compareTheory(
    label: string,
    unit: string,
    theoretical: number,
    measured: number,
    tolerance = 0.05
): TheoryComparison {
    const absoluteError = Math.abs(measured - theoretical);
    const scale = Math.abs(theoretical);
    const relativeError = scale === 0 ? null : absoluteError / scale;
    return {
        label,
        unit,
        theoretical,
        measured,
        absoluteError,
        relativeError,
        withinTolerance: relativeError === null ? absoluteError === 0 : relativeError <= tolerance
    };
}

/**
 * 显示用降采样：复用 scientific/seriesDownsample 的桶内峰谷策略。
 * 返回的仍是原始样本（不做平均），并保持 x 升序。
 */
export function downsampleForDisplay(
    points: ReadonlyArray<{ x: number; y: number }>,
    buckets: number
): Array<{ x: number; y: number }> {
    if (points.length <= 2 * buckets) return points.slice();
    const samples: Array<SeriesSample & { point: { x: number; y: number } }> = points.map(point => ({
        timeS: point.x,
        value: Number.isFinite(point.y) ? point.y : null,
        point
    }));
    return downsampleSeries(samples, buckets).map(sample => sample.point);
}

/**
 * 估计周期：对围绕均值振荡的曲线取过零点，周期 = 2 × 相邻过零间距均值。
 * 用于单摆/弹簧振子/L-C 振荡等「从曲线直接测周期」的教学分析，
 * 不依赖模型内部参数（因此与理论公式 T=2π√(L/g) 是相互独立的两次测量）。
 */
export function estimatePeriod(series: AnalysisSeries): { period: number; crossings: number } | null {
    const points = series.points;
    if (points.length < 4) return null;
    let mean = 0;
    for (const p of points) mean += p.y;
    mean /= points.length;
    const crossingX: number[] = [];
    for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1]!;
        const curr = points[i]!;
        const a = prev.y - mean;
        const b = curr.y - mean;
        if (a === 0 || (a < 0 && b > 0) || (a > 0 && b < 0)) {
            const span = curr.x - prev.x;
            if (span > 0) crossingX.push(prev.x + (span * Math.abs(a)) / (Math.abs(a) + Math.abs(b)));
        }
    }
    if (crossingX.length < 2) return null;
    let total = 0;
    for (let i = 1; i < crossingX.length; i++) total += crossingX[i]! - crossingX[i - 1]!;
    const halfPeriod = total / (crossingX.length - 1);
    if (!Number.isFinite(halfPeriod) || halfPeriod <= 0) return null;
    return { period: halfPeriod * 2, crossings: crossingX.length };
}

/** 三点外接圆半径（用于从轨迹估计回旋半径） */
export function circumradius(
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number }
): number | null {
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const ca = Math.hypot(a.x - c.x, a.y - c.y);
    const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
    if (ab === 0 || bc === 0 || ca === 0 || area2 === 0) return null;
    return (ab * bc * ca) / (2 * area2);
}

/** 把任意曲线裁剪到 [from, to]（用于缩放后重绘，端点插值补齐） */
export function clipSeries(series: AnalysisSeries, from: number, to: number): Array<{ x: number; y: number }> {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const out: Array<{ x: number; y: number }> = [];
    const yA = sampleAt(series, a);
    if (yA !== null) out.push({ x: a, y: yA });
    for (const p of series.points) {
        if (p.x > a && p.x < b) out.push(p);
    }
    const yB = sampleAt(series, b);
    if (yB !== null) out.push({ x: b, y: yB });
    return out;
}
