import { chartsOf, type ChartSeries, type SimulationResult, type ModelType } from 'physics-core';

import { readElectricFieldExtra, readMagFieldExtra } from '../rendering/engineExtraAccess';

function isSeries(value: unknown): value is ChartSeries {
    return (
        !!value &&
        typeof value === 'object' &&
        'points' in value &&
        Array.isArray(value.points) &&
        'xLabel' in value &&
        'yLabel' in value &&
        'xUnit' in value &&
        'yUnit' in value
    );
}

interface PlotStyle {
    readonly logX?: boolean;
    readonly discrete?: boolean;
    readonly categories?: Readonly<Record<number, string>>;
}

// 只登记模型源码明确给出的坐标含义，不从数值范围/字段名猜测。
// 能量环节、材料和跃迁不是连续时间；频谱 f 则是明确的对数横轴。
function plotStyle(model: ModelType, key: string): PlotStyle {
    if (model === 'em-spectrum' && key === 'spectrum_curve') return { logX: true };
    if (model === 'em-spectrum' && key === 'ke_t') return { discrete: true };
    if (model === 'energy-transformation' && (key === 'x_t' || key === 'energy_t')) {
        return { discrete: true, categories: { 1: '输入', 2: '有用输出', 3: '损耗' } };
    }
    if (model === 'energy-transformation' && key === 'y_t') return { discrete: true };
    if (model === 'resistance-law' && (key === 'vx_t' || key === 'R_material')) {
        return { discrete: true, categories: { 1: '铜', 2: '铁', 3: '镍铬合金' } };
    }
    if (model === 'bohr-model') return { discrete: true };
    return {};
}

export function nativeSeriesOf(result: SimulationResult | null) {
    if (!result) return [];
    const seen = new Set<ChartSeries>();
    const entries: Array<[string, unknown]> = Object.entries(chartsOf(result, result.meta.model) ?? {});
    // 这两种场线模型仅把真实剖面存放到 extra，不能用空轨迹替代。
    if (result.meta.model === 'electric-field-lines')
        entries.push(['field-profile', readElectricFieldExtra(result.extra)?.profile]);
    if (result.meta.model === 'current-magnetic-field')
        entries.push(['field-profile', readMagFieldExtra(result.extra)?.profile]);
    return entries.flatMap(([key, value]) => {
        // 物理引擎部分模型同时提供旧键和语义键；同一个系列只展示一次。
        if (!isSeries(value) || seen.has(value)) return [];
        const style = plotStyle(result.meta.model, key);
        const points = value.points.filter(
            p => Number.isFinite(p.x) && Number.isFinite(p.y) && (!style.logX || p.x > 0)
        );
        if (!points.length) return [];
        seen.add(value);
        return [{ key, series: value, points, style }];
    });
}

export type NativeSeries = ReturnType<typeof nativeSeriesOf>[number];
