/**
 * 公共图表坐标系统 — 线性/对数轴、数据域↔显示域双向映射、刻度生成的唯一实现。
 *
 * 背景 (WP02/WP03 第二增量 B):
 *   仓库里同时存在 3 份 drawMiniChart (renderingUtils / chapter2Scenes / emEquipmentScenes)
 *   以及 4 处调用方各自复刻的 `chartX + ((v - min) / (max - min)) * chartW`。复刻的
 *   变换一旦与绘图用的域不一致 (对数轴、12% 余量、负值夹取), 阈值线、工作点与曲线
 *   就会错位; 旧实现还把「对数轴退化」静默处理, 于是出现负电阻刻度。
 *
 * 约定:
 *   1. `AxisScale` 同时提供 `position(value)` 与 `valueAt(position)` 双向映射,
 *      绘制、阈值线、工作点、尖峰标注全部走同一对象;
 *   2. 对数轴只在**全部数据为正**时启用; 否则显式返回 `degraded: true` 并退化为
 *      线性轴, 由绘图方把「对数轴不可用」写进画面, 不静默隐藏;
 *   3. 退化区间 (max-min≈0) 与非法数值 (NaN/Infinity) 在这里统一处理, 调用方
 *      不再各自兜底。
 */

/** 轴类型 */
export type AxisKind = 'linear' | 'log';

export interface AxisScaleOptions {
    /** 参与量程计算的数据 (非有限值自动剔除) */
    readonly values: readonly number[];
    /** 轴类型, 默认线性 */
    readonly kind?: AxisKind;
    /** 必须落在显示域内的参考值 (阈值线、工作点等) */
    readonly include?: readonly number[];
    /** 余量比例; 线性默认 0.12, 对数默认 0.08 (单位: 十倍程) */
    readonly padRatio?: number;
    /** 线性轴下界夹到 0 (全非负数据用) */
    readonly clampZero?: boolean;
}

export interface AxisScale {
    /** 实际使用的轴类型 (可能因数据非法而退化) */
    readonly kind: AxisKind;
    /** 调用方请求的轴类型 */
    readonly requestedKind: AxisKind;
    /** 请求对数轴但数据含非正值 → true (已退化为线性) */
    readonly degraded: boolean;
    /** 数据跨度为 0 或全部数值非法 → true */
    readonly degenerate: boolean;
    readonly min: number;
    readonly max: number;
    /** 数值 → [0,1] 位置 (0=min, 1=max); 越界值夹到端点 */
    position(value: number): number;
    /** [0,1] → 数值 (position 的逆映射) */
    valueAt(position: number): number;
    /** 数值是否落在显示域内 */
    contains(value: number): boolean;
    /** 刻度值 (线性等分 count+1 个; 对数取整十进位, 不足时取对数等分) */
    ticks(count?: number): number[];
    /** 刻度文字 */
    format(value: number): string;
}

const EPS = 1e-12;

function finiteValues(values: readonly number[]): number[] {
    return values.filter(v => Number.isFinite(v));
}

/** 刻度文字: 大/小量级用科学计数法, 常规量级按跨度选小数位 */
export function formatAxisTick(value: number, span = 1): string {
    if (!Number.isFinite(value)) return '—';
    if (value === 0) return '0';
    const abs = Math.abs(value);
    if (abs >= 1e4 || abs < 1e-2) return value.toExponential(0);
    if (span >= 100) return value.toFixed(0);
    if (span >= 10) return value.toFixed(1);
    if (abs >= 1) return value.toFixed(2);
    return value.toFixed(3);
}

/** 线性轴: 数据域 + 余量 (下界可夹 0) */
function linearBounds(values: readonly number[], padRatio: number, clampZero: boolean) {
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (!(max > min)) {
        // 退化: 单点/全等数据, 以该值为中心展开一个可读区间
        const center = Number.isFinite(min) ? min : 0;
        const half = Math.abs(center) > EPS ? Math.abs(center) * 0.5 : 0.5;
        min = center - half;
        max = center + half;
        if (clampZero && min < 0) min = 0;
        return { min, max, degenerate: true };
    }
    const pad = (max - min) * padRatio;
    min -= pad;
    max += pad;
    if (clampZero && min < 0) min = 0;
    return { min, max, degenerate: false };
}

/**
 * 创建一根坐标轴的刻度。
 *
 * 对数轴只在全部数据 (含 include) 为正时启用; 否则显式退化并置 `degraded`。
 */
export function createAxisScale(options: AxisScaleOptions): AxisScale {
    const requestedKind = options.kind ?? 'linear';
    const raw = finiteValues(options.values);
    const include = finiteValues(options.include ?? []);
    const all = [...raw, ...include];
    const canLog = all.length > 0 && all.every(v => v > 0);
    const kind: AxisKind = requestedKind === 'log' && canLog ? 'log' : 'linear';
    const degraded = requestedKind === 'log' && !canLog;
    const clampZero = options.clampZero ?? false;

    if (all.length === 0) {
        const empty: AxisScale = {
            kind: 'linear',
            requestedKind,
            degraded,
            degenerate: true,
            min: 0,
            max: 1,
            position: () => 0,
            valueAt: () => 0,
            contains: () => false,
            ticks: count => Array.from({ length: (count ?? 4) + 1 }, (_, i) => i / (count ?? 4)),
            format: v => formatAxisTick(v)
        };
        return empty;
    }

    if (kind === 'log') {
        const loRaw = Math.log10(Math.min(...all));
        const hiRaw = Math.log10(Math.max(...all));
        const spanRaw = hiRaw - loRaw;
        const degenerate = !(spanRaw > 1e-9);
        const padRatio = options.padRatio ?? 0.08;
        const pad = (degenerate ? 1 : spanRaw) * padRatio;
        const lo = loRaw - pad;
        const hi = degenerate ? hiRaw + pad + 1 : hiRaw + pad;
        const span = hi - lo;
        return {
            kind: 'log',
            requestedKind,
            degraded,
            degenerate,
            min: Math.pow(10, lo),
            max: Math.pow(10, hi),
            position(value: number): number {
                if (!Number.isFinite(value)) return NaN;
                if (value <= 0) return 0;
                const clamped = Math.min(Math.max(value, Math.pow(10, lo)), Math.pow(10, hi));
                return (Math.log10(clamped) - lo) / span;
            },
            valueAt(position: number): number {
                return Math.pow(10, lo + Math.min(1, Math.max(0, position)) * span);
            },
            contains: v => Number.isFinite(v) && v >= Math.pow(10, lo) && v <= Math.pow(10, hi),
            ticks(count = 4): number[] {
                const out: number[] = [];
                for (let e = Math.ceil(lo); e <= Math.floor(hi); e++) out.push(Math.pow(10, e));
                if (out.length >= 2) return out;
                // 不足两个整十进位时按对数等分 (仍保证等像素间隔)
                const n = Math.max(2, count);
                return Array.from({ length: n + 1 }, (_, i) => Math.pow(10, lo + (span * i) / n));
            },
            format: v => formatAxisTick(v, 0)
        };
    }

    const bounds = linearBounds(all, options.padRatio ?? 0.12, clampZero);
    const span = bounds.max - bounds.min;
    return {
        kind: 'linear',
        requestedKind,
        degraded,
        degenerate: bounds.degenerate,
        min: bounds.min,
        max: bounds.max,
        position(value: number): number {
            if (!Number.isFinite(value)) return NaN;
            const clamped = Math.min(Math.max(value, bounds.min), bounds.max);
            return span > EPS ? (clamped - bounds.min) / span : 0;
        },
        valueAt(position: number): number {
            return bounds.min + Math.min(1, Math.max(0, position)) * span;
        },
        contains: v => Number.isFinite(v) && v >= bounds.min && v <= bounds.max,
        ticks(count = 4): number[] {
            return Array.from({ length: count + 1 }, (_, i) => bounds.min + (span * i) / count);
        },
        format: v => formatAxisTick(v, span)
    };
}

/** 图表画框: 数据坐标 ↔ 画布像素的双向投影 (曲线/阈值线/工作点共用) */
export interface ChartFrame {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly x: AxisScale;
    readonly y: AxisScale;
    /** 数据 x → 画布 x */
    px(value: number): number;
    /** 数据 y → 画布 y */
    py(value: number): number;
    /** 画布 x → 数据 x */
    xAt(px: number): number;
    /** 画布 y → 数据 y */
    yAt(py: number): number;
}

export function createChartFrame(opts: {
    left: number;
    top: number;
    width: number;
    height: number;
    x: AxisScale;
    y: AxisScale;
}): ChartFrame {
    const { left, top, width, height, x, y } = opts;
    return {
        left,
        top,
        width,
        height,
        x,
        y,
        px: (value: number) => left + x.position(value) * width,
        py: (value: number) => top + height - y.position(value) * height,
        xAt: (pxValue: number) => x.valueAt((pxValue - left) / Math.max(EPS, width)),
        yAt: (pyValue: number) => y.valueAt((top + height - pyValue) / Math.max(EPS, height))
    };
}

/** 叠加在图表上的水平/垂直参考线 (阈值线、尖峰、平衡值) */
export interface ChartMark {
    readonly axis: 'x' | 'y';
    readonly value: number;
    readonly color?: string;
    readonly label?: string;
    readonly dash?: readonly number[];
    readonly width?: number;
    /** 标签位置: start=左上/左下, end=右上/右下 */
    readonly labelSide?: 'start' | 'end';
}

/** 叠加在图表上的工作点 */
export interface ChartPoint {
    readonly x: number;
    readonly y: number;
    readonly color?: string;
    readonly radius?: number;
    readonly label?: string;
}

/** 对数轴退化时的提示文字 (画面必须显式标注, 不允许静默) */
export const LOG_DEGRADED_NOTE = '对数轴不可用 (数据含非正值) · 已按线性绘制';
