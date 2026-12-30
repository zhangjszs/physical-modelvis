/**
 * 把引擎结果统一整理成「带物理量 + 单位」的分析曲线。
 *
 * 取数口径与既有图表一致：只读引擎声明的原始图表（`nativeSeriesOf`，
 * 即 charts 注册表键），单位由模型给出，不重复推断、不改写结果。
 * 这样分析面板与 2D/3D/图表共享同一数据真源，也不会把非运动场景的
 * 扫描轨迹误当成时间序列。
 */

import type { SimulationResult } from 'physics-core';
import { nativeSeriesOf } from '../utils/nativeChartPresentation';
import type { AnalysisSeries } from './chartAnalysis';

/** 与分析面板一致的曲线调色板（与 GraphPanel 同色系） */
export const ANALYSIS_COLORS = [
    '#3b82f6',
    '#22c55e',
    '#f97316',
    '#a855f7',
    '#ef4444',
    '#f59e0b',
    '#06b6d4',
    '#84cc16'
] as const;

/** 仅保留 x 单调递增且至少两点的有限序列 */
function normalizePoints(points: ReadonlyArray<{ x: number; y: number }>): Array<{ x: number; y: number }> {
    const out: Array<{ x: number; y: number }> = [];
    for (const point of points) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        const prev = out.at(-1);
        if (prev && point.x < prev.x) continue;
        if (prev && point.x === prev.x) {
            out[out.length - 1] = point;
            continue;
        }
        out.push(point);
    }
    return out;
}

/**
 * 构建分析曲线列表。
 * 空结果或畸形结果返回空数组（不抛错），与渲染层空态回退惯例一致。
 */
export function buildAnalysisSeries(result: SimulationResult | null, _sceneId: string): AnalysisSeries[] {
    if (!result) return [];
    const out: AnalysisSeries[] = [];
    const usedKeys = new Set<string>();

    for (const item of nativeSeriesOf(result)) {
        // 分类/柱状序列没有连续横轴，不参与积分、斜率与拟合
        if (item.style.discrete) continue;
        const points = normalizePoints(item.points.map(p => ({ x: p.x, y: p.y })));
        if (points.length < 2) continue;
        const key = item.key;
        if (usedKeys.has(key)) continue;
        usedKeys.add(key);
        out.push({
            key,
            label: item.series.yLabel || key,
            xLabel: item.series.xLabel || 'x',
            xUnit: item.series.xUnit ?? '',
            yUnit: item.series.yUnit ?? '',
            color: ANALYSIS_COLORS[out.length % ANALYSIS_COLORS.length]!,
            points,
            timeAxis: item.series.xUnit === 's'
        });
    }

    return out;
}

/** 取所有曲线的 x 范围；用于缩放/游标边界 */
export function seriesBounds(series: AnalysisSeries[]): { min: number; max: number } | null {
    let min = Infinity;
    let max = -Infinity;
    for (const s of series) {
        const first = s.points[0];
        const last = s.points.at(-1);
        if (!first || !last) continue;
        if (first.x < min) min = first.x;
        if (last.x > max) max = last.x;
    }
    return Number.isFinite(min) && Number.isFinite(max) && max > min ? { min, max } : null;
}
