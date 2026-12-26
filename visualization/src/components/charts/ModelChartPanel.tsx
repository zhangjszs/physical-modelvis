import { nativeSeriesOf, type NativeSeries } from '../../utils/nativeChartPresentation';
import { useSimulationStore } from '../../store/simulationStore';

function format(value: number): string {
    return String(Number(value.toPrecision(6)));
}

function labelWithUnit(label: string, unit: string): string {
    return !unit || label.includes(`(${unit})`) || label.includes(`（${unit}）`) ? label : `${label} (${unit})`;
}

function NativeChart({ item }: { item: NativeSeries }) {
    const { series, points, segments, style } = item;
    const xMin = Math.min(...points.map(p => p.x));
    const xMax = Math.max(...points.map(p => p.x));
    const yMin = Math.min(...points.map(p => p.y));
    const yMax = Math.max(...points.map(p => p.y));
    const transformX = style.logX ? Math.log10 : (value: number) => value;
    const x = (value: number) =>
        12 +
        (xMax === xMin ? 0.5 : (transformX(value) - transformX(xMin)) / (transformX(xMax) - transformX(xMin))) * 296;
    const y = (value: number) => 108 - (yMax === yMin ? 0.5 : (value - yMin) / (yMax - yMin)) * 96;
    return (
        <figure
            data-chart-key={item.key}
            data-x-scale={style.logX ? 'log10' : 'linear'}
            style={{ margin: '12px 0 20px' }}
        >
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
                {style.discrete || points.length === 1
                    ? points.map((point, index) => (
                          <circle key={index} cx={x(point.x)} cy={y(point.y)} r="3" fill="var(--accent)">
                              <title>
                                  {style.categories?.[point.x] ?? format(point.x)}: {format(point.y)} {series.yUnit}
                              </title>
                          </circle>
                      ))
                    : segments.map((segment, index) =>
                          segment.length === 1 ? (
                              <circle
                                  key={index}
                                  cx={x(segment[0]!.x)}
                                  cy={y(segment[0]!.y)}
                                  r="3"
                                  fill="var(--accent)"
                              />
                          ) : (
                              <polyline
                                  key={index}
                                  points={segment.map(p => x(p.x) + ',' + y(p.y)).join(' ')}
                                  stroke="var(--accent)"
                                  strokeWidth="2"
                                  fill="none"
                              />
                          )
                      )}
            </svg>
            {style.categories ? (
                <ul style={{ paddingLeft: 18, margin: '4px 0' }}>
                    {points.map((point, index) => (
                        <li key={index}>
                            {style.categories?.[point.x] ?? format(point.x)}：{format(point.y)} {series.yUnit}
                        </li>
                    ))}
                </ul>
            ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                        {format(xMin)} {series.xUnit}
                    </span>
                    {style.logX && <span>对数轴</span>}
                    <span>
                        {format(xMax)} {series.xUnit}
                    </span>
                </div>
            )}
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
            {entries.map(entry => {
                const series = nativeSeriesOf(entry.result);
                return (
                    <section key={entry.label}>
                        <h4>{entry.label}</h4>
                        {series.map(item => (
                            <NativeChart key={item.key} item={item} />
                        ))}
                        {!series.length && <p>当前组未提供曲线（可能尚未完成求解）。</p>}
                    </section>
                );
            })}
        </div>
    );
}
