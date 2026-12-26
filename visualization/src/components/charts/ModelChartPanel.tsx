import { chartsOf, type ChartSeries, type SimulationResult } from 'physics-core';
import { useSimulationStore } from '../../store/simulationStore';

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

function seriesOf(result: SimulationResult | null) {
    if (!result) return [];
    return Object.entries(chartsOf(result, result.meta.model) ?? {}).flatMap(([key, value]) =>
        isSeries(value) ? [{ key, series: value }] : []
    );
}

function format(value: number): string {
    return String(Number(value.toPrecision(6)));
}

function labelWithUnit(label: string, unit: string): string {
    return !unit || label.includes(`(${unit})`) || label.includes(`（${unit}）`) ? label : `${label} (${unit})`;
}

function NativeChart({ series }: { series: ChartSeries }) {
    const points = series.points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!points.length) return null;
    const xMin = Math.min(...points.map(p => p.x));
    const xMax = Math.max(...points.map(p => p.x));
    const yMin = Math.min(...points.map(p => p.y));
    const yMax = Math.max(...points.map(p => p.y));
    const x = (value: number) => 12 + (xMax === xMin ? 0.5 : (value - xMin) / (xMax - xMin)) * 296;
    const y = (value: number) => 108 - (yMax === yMin ? 0.5 : (value - yMin) / (yMax - yMin)) * 96;
    return (
        <figure style={{ margin: '12px 0 20px' }}>
            <figcaption>
                {labelWithUnit(series.yLabel, series.yUnit)} / {labelWithUnit(series.xLabel, series.xUnit)}
            </figcaption>
            <div>
                {format(yMin)} – {format(yMax)} {series.yUnit}
            </div>
            <svg
                viewBox="0 0 320 120"
                width="100%"
                role="img"
                aria-label={series.yLabel + ' 随 ' + series.xLabel + ' 变化'}
            >
                <path d="M12 12 V108 H308" stroke="currentColor" fill="none" opacity=".5" />
                <polyline
                    points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}
                    stroke="var(--accent)"
                    strokeWidth="2"
                    fill="none"
                />
                {points.length === 1 && <circle cx={x(points[0]!.x)} cy={y(points[0]!.y)} r="3" fill="var(--accent)" />}
            </svg>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>
                    {format(xMin)} {series.xUnit}
                </span>
                <span>
                    {format(xMax)} {series.xUnit}
                </span>
            </div>
        </figure>
    );
}

/** 直接显示引擎登记的曲线，不把扫描横轴伪装成仿真时间。 */
export function ModelChartPanel() {
    const result = useSimulationStore(s => s.simulationResult);
    const compareMode = useSimulationStore(s => s.compareMode);
    const comparisons = useSimulationStore(s => s.compareResults);
    if (!result) return <div className="empty-state">等待仿真运行...</div>;
    const entries =
        compareMode && comparisons.length
            ? comparisons.map((entry, i) => ({
                  label: '对比组 ' + (i + 1) + ' · ' + entry.paramValue,
                  result: entry.result
              }))
            : [{ label: '模型曲线', result }];
    return (
        <div className="graph-panel" style={{ padding: 12 }}>
            <h3>模型原始图表</h3>
            <p>横纵轴采用引擎定义的物理量及单位；扫描样本不是运动时间轴。</p>
            {entries.map(entry => (
                <section key={entry.label}>
                    <h4>{entry.label}</h4>
                    {seriesOf(entry.result).map(({ key, series }) => (
                        <NativeChart key={key} series={series} />
                    ))}
                    {!seriesOf(entry.result).length && <p>当前组未提供曲线（可能尚未完成求解）。</p>}
                </section>
            ))}
        </div>
    );
}
