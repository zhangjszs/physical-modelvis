import { useMemo } from 'react';
import {
    ownsManagedPlayback,
    readPendulumFrame,
    readProjectileFrame,
    readCollisionFrame,
    useSimulationStore
} from '../../store/simulationStore';
import { extractGraphSeries } from '../../adapters/simulationResultAdapter';
import type { GraphSeries, GraphType } from '../../types/visualization';
import { getThemeTokens } from '../../utils/themeTokens';
import { PanelSection } from '../common/PanelSection';
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    ReferenceLine,
    Legend
} from 'recharts';

const GRAPH_OPTIONS: Array<{ key: GraphType; label: string }> = [
    { key: 'x_t', label: 'x-t' },
    { key: 'y_t', label: 'y-t' },
    { key: 'vx_t', label: 'vx-t' },
    { key: 'vy_t', label: 'vy-t' },
    { key: 'a_t', label: 'a-t' },
    { key: 'ke_t', label: 'Ek-t' },
    { key: 'pe_t', label: 'Ep-t' },
    { key: 'total_e_t', label: 'E-t' },
    { key: 'F_t', label: 'F-t' },
    { key: 'F_theta', label: 'F-θ' },
    { key: 'f_N', label: 'f-N' }
];

/** 不同图表类型的 x 轴标签配置 */
const X_AXIS_CONFIG: Record<GraphType, { label: string; unit: string }> = {
    x_t: { label: 't', unit: 's' },
    y_t: { label: 't', unit: 's' },
    vx_t: { label: 't', unit: 's' },
    vy_t: { label: 't', unit: 's' },
    a_t: { label: 't', unit: 's' },
    ke_t: { label: 't', unit: 's' },
    pe_t: { label: 't', unit: 's' },
    total_e_t: { label: 't', unit: 's' },
    p_t: { label: 't', unit: 's' },
    F_t: { label: 't', unit: 's' },
    F_theta: { label: 'θ', unit: '°' },
    f_N: { label: 'N', unit: 'N' }
};

/** 判断图表的 x 轴是否为时间轴 (用于决定是否显示当前时间参考线) */
function isTimeBasedChart(graphType: GraphType): boolean {
    return graphType !== 'F_theta' && graphType !== 'f_N';
}

/** 12 位有效数字足以区分当前类别轴的采样点，并消除浮点运算长尾。 */
function roundXAxisCoordinate(value: number): number {
    return Number(value.toPrecision(12));
}

function formatXAxisCoordinate(value: number): string {
    return String(roundXAxisCoordinate(value));
}

/** 数值刻度使用较短标签，提示及采样坐标仍保留原精度。 */
function formatTimeAxisTick(value: number): string {
    return String(Number(Math.abs(value) >= 1 ? value.toFixed(2) : value.toPrecision(6)));
}

/** 在本次运行覆盖的横坐标范围内取值。 */
function interpolateSeriesValue(data: GraphSeries['data'], t: number, holdLeft: boolean): number | null {
    const first = data[0];
    const last = data.at(-1);
    if (!first || !last || t < first.t || t > last.t) return null;

    let lo = 0;
    let hi = data.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (data[mid]!.t < t) lo = mid + 1;
        else hi = mid;
    }
    const right = data[lo]!;
    if (right.t === t) return right.value;
    const left = data[lo - 1]!;
    if (holdLeft) return left.value;
    const ratio = (t - left.t) / (right.t - left.t);
    return left.value + ratio * (right.value - left.value);
}

export function GraphPanel() {
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const recorded = useSimulationStore(s => s.recordedPendulum);
    const selectedGraph = useSimulationStore(s => s.selectedGraph);
    const currentScene = useSimulationStore(s => s.currentScene);
    const theme = useSimulationStore(s => s.theme);
    // 高频字段独立订阅: 仅用于 ReferenceLine 位置, 不影响图表数据重建
    const currentTime = useSimulationStore(s => s.currentTime);
    const setSelectedGraph = useSimulationStore(s => s.setSelectedGraph);
    const setCurrentTime = useSimulationStore(s => s.setCurrentTime);
    // 参数对比实验
    const compareMode = useSimulationStore(s => s.compareMode);
    const compareResults = useSimulationStore(s => s.compareResults);
    const tokens = getThemeTokens(theme);
    const showTimeRefLine = Boolean(recorded) || isTimeBasedChart(selectedGraph);
    // 速度在碰撞时刻才跳变；利用适配器插入的精确事件点保持右连续。
    const stepVelocity = currentScene === 'collision' && selectedGraph === 'vx_t';

    // 对比模式: 从 compareResults 提取所有序列
    const compareSeries = useMemo(() => {
        if (!compareMode || compareResults.length === 0) return [];
        return compareResults
            .map(entry => {
                if (!entry.result) return null; // 失败变体无图表数据
                const series = extractGraphSeries(entry.result, selectedGraph);
                const s = series[0];
                if (!s?.data.length) return null;
                return {
                    paramValue: entry.paramValue,
                    color: entry.color,
                    label: s.label,
                    unit: s.unit,
                    // 类别值在归并及插值前统一精度，时间轴始终用原始采样时刻。
                    data: showTimeRefLine
                        ? s.data
                        : s.data.map(point => ({ ...point, t: roundXAxisCoordinate(point.t) }))
                };
            })
            .filter((s): s is NonNullable<typeof s> => s !== null);
    }, [compareMode, compareResults, selectedGraph, showTimeRefLine]);

    const inCompareMode = !recorded && compareMode && compareSeries.length > 0;

    // 单仿真模式: 提取序列
    // 注意: 本组件内**所有 hook 必须在任何早退 return 之前**调用完。
    // 以前空态判断 (`if (!simulationResult && !inCompareMode) return …`) 写在下面的 useMemo 之前,
    // 而切场景瞬间 store 会把 simulationResult 置 null → 那一帧少调 3 个 hook → React 报
    // "Rendered fewer hooks than expected", 曲线区被 ErrorBoundary 接成粘滞的「图表加载失败」,
    // 只能刷新页面才能恢复。空态判断已下移到全部 hook 之后。
    const series = useMemo(
        () => (simulationResult ? extractGraphSeries(simulationResult, selectedGraph) : []),
        [simulationResult, selectedGraph]
    );
    const currentSeries = recorded
        ? { data: recorded.angle, label: '合成摆角', unit: '°', color: tokens.chartMarker }
        : series[0];

    // 对比模式: 构建合并数据集 (按 t 值对齐, 扁平结构供 Recharts 使用)
    const { compareData, compareDataKeys } = useMemo(() => {
        if (!inCompareMode) return { compareData: [], compareDataKeys: [] as string[] };
        // 收集所有唯一的 t 值
        const tSet = new Set<number>();
        for (const s of compareSeries) {
            for (const p of s.data) {
                tSet.add(p.t);
            }
        }
        const tArray = Array.from(tSet).sort((a, b) => a - b);
        // 为每条序列分配一个 dataKey
        const dataKeys = compareSeries.map((_s, i) => `s${i}`);
        // 构建扁平行: { t, s0: v0, s1: v1, ... }
        const rows = tArray.map(t => {
            const row: Record<string, number | null> = { t };
            compareSeries.forEach((s, i) => {
                row[dataKeys[i]!] = interpolateSeriesValue(s.data, t, stepVelocity);
            });
            return row;
        });
        return { compareData: rows, compareDataKeys: dataKeys };
    }, [inCompareMode, compareSeries, stepVelocity]);

    const axisColor = tokens.chartAxis;
    const gridColor = tokens.chartGrid;
    const xAxisCfg = recorded ? { label: 't', unit: 's' } : X_AXIS_CONFIG[selectedGraph];
    const timeAxis = showTimeRefLine ? { type: 'number' as const, domain: ['dataMin', 'dataMax'] } : {};
    const formatLabel = (label: unknown) => {
        const value = typeof label === 'number' ? formatXAxisCoordinate(label) : String(label ?? '');
        return `${xAxisCfg.label} = ${value} ${xAxisCfg.unit}`;
    };

    // 根据当前场景筛选可用的图表选项
    const availableOptions = GRAPH_OPTIONS.filter(opt => {
        // 第三章场景只显示相关图表
        if (recorded) return false;
        if (currentScene === 'force-composition') {
            return opt.key === 'F_theta';
        }
        if (currentScene === 'sliding-friction') {
            return opt.key === 'f_N' || opt.key === 'vx_t';
        }
        if (currentScene === 'newton-third-law') {
            return opt.key === 'F_t' || opt.key === 'vx_t';
        }
        if (currentScene === 'hooke-law') {
            return opt.key === 'x_t' || opt.key === 'vx_t';
        }
        // 其他场景隐藏第三章专用图表
        return opt.key !== 'F_theta' && opt.key !== 'f_N' && opt.key !== 'F_t';
    });

    // ↓↓↓ 空态与早退统一放在全部 hook 之后 (见上方 series 处的说明) ↓↓↓
    if (!simulationResult && !inCompareMode) {
        return (
            <PanelSection title="曲线图">
                <div className="empty-state">等待仿真运行...</div>
            </PanelSection>
        );
    }

    const managedTrack = simulationResult?.trajectories[0];
    const managedFirst = managedTrack?.[0]?.t;
    const managedLast = managedTrack?.at(-1)?.t;
    const allowManagedSeek =
        !inCompareMode &&
        showTimeRefLine &&
        ownsManagedPlayback(simulationResult) &&
        managedFirst !== undefined &&
        managedLast !== undefined &&
        managedFirst < managedLast;

    const pendulum = allowManagedSeek ? readPendulumFrame(simulationResult, currentTime) : null;
    const projectile = allowManagedSeek ? readProjectileFrame(simulationResult, currentTime)?.sample : undefined;
    const collision = allowManagedSeek ? readCollisionFrame(simulationResult, currentTime) : null;
    const graphTabs = (
        <div className="graph-tabs">
            {availableOptions.map(opt => (
                <button
                    key={opt.key}
                    className={`btn btn-sm ${selectedGraph === opt.key ? 'active' : ''}`}
                    onClick={() => setSelectedGraph(opt.key)}
                >
                    {opt.label}
                </button>
            ))}
        </div>
    );

    if (!inCompareMode && !currentSeries) {
        return (
            <div className="graph-panel">
                {graphTabs}
                <div className="empty-state">当前结果无可用曲线</div>
            </div>
        );
    }

    return (
        <div className="graph-panel">
            {graphTabs}
            {allowManagedSeek && (
                <label className="playback-timeline">
                    <span className="time-label">曲线时间</span>
                    <input
                        className="timeline-slider"
                        type="range"
                        aria-label="曲线时间"
                        min={managedFirst}
                        max={managedLast}
                        step={0.001}
                        value={currentTime}
                        onChange={e => setCurrentTime(e.currentTarget.valueAsNumber)}
                    />
                    <span className="time-label">{currentTime.toFixed(2)} s</span>
                </label>
            )}
            {recorded && pendulum?.channels.position.kind !== 'value' && <p className="time-label">此时刻无观测数据</p>}
            {pendulum && (
                <p className="time-label" aria-label="单摆同帧数值">
                    θ ={' '}
                    {pendulum.channels.angle.kind === 'value'
                        ? `${((pendulum.channels.angle.value * 180) / Math.PI).toFixed(2)}°`
                        : '—'}
                    {' · '}v ={' '}
                    {pendulum.channels.velocity.kind === 'value'
                        ? `${Math.hypot(pendulum.channels.velocity.value.x, pendulum.channels.velocity.value.y).toFixed(2)} m/s`
                        : '—'}
                </p>
            )}
            {projectile && (
                <p className="time-label" aria-label="抛体同帧数值">
                    x = {projectile.position.x.toFixed(2)} m · y = {projectile.position.y.toFixed(2)} m
                </p>
            )}
            {collision && (
                <p className="time-label" aria-label="碰撞同帧数值">
                    v₁ = {collision[0].velocity.x.toFixed(2)} m/s · v₂ = {collision[1].velocity.x.toFixed(2)} m/s
                </p>
            )}
            <div className="graph-container">
                <ResponsiveContainer width="100%" aspect={2.5}>
                    {inCompareMode ? (
                        <LineChart data={compareData} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis
                                {...timeAxis}
                                dataKey="t"
                                stroke={axisColor}
                                tickFormatter={showTimeRefLine ? formatTimeAxisTick : formatXAxisCoordinate}
                                tick={{ fontSize: 11 }}
                                label={{
                                    value: `${xAxisCfg.label} (${xAxisCfg.unit})`,
                                    position: 'insideBottomRight',
                                    offset: -4,
                                    fill: axisColor,
                                    fontSize: 11
                                }}
                            />
                            <YAxis
                                stroke={axisColor}
                                tick={{ fontSize: 11 }}
                                label={{
                                    value: `${compareSeries[0]?.label ?? ''} (${compareSeries[0]?.unit ?? ''})`,
                                    angle: -90,
                                    position: 'insideLeft',
                                    fill: axisColor,
                                    fontSize: 11
                                }}
                            />
                            <Tooltip
                                contentStyle={{
                                    background: tokens.tooltipBg,
                                    border: `1px solid ${tokens.tooltipBorder}`,
                                    borderRadius: 8,
                                    color: tokens.tooltipText,
                                    fontSize: 12
                                }}
                                formatter={(value, name): [string, string] => [
                                    `${typeof value === 'number' ? value.toFixed(4) : String(value ?? '')} ${compareSeries[0]?.unit ?? ''}`,
                                    String(name ?? '')
                                ]}
                                labelFormatter={formatLabel}
                            />
                            <Legend />
                            {showTimeRefLine && (
                                <ReferenceLine
                                    x={currentTime}
                                    stroke={tokens.chartMarker}
                                    strokeWidth={2}
                                    strokeDasharray="4 4"
                                    label={{ value: '当前', fill: tokens.chartMarker, fontSize: 11 }}
                                />
                            )}
                            {compareSeries.map((s, i) => (
                                <Line
                                    key={i}
                                    type={stepVelocity ? 'stepAfter' : 'monotone'}
                                    dataKey={compareDataKeys[i]!}
                                    stroke={s.color}
                                    strokeWidth={2}
                                    dot={false}
                                    name={`${s.label}=${s.paramValue}`}
                                    connectNulls
                                />
                            ))}
                        </LineChart>
                    ) : (
                        <LineChart data={currentSeries!.data} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis
                                {...timeAxis}
                                dataKey="t"
                                stroke={axisColor}
                                tickFormatter={showTimeRefLine ? formatTimeAxisTick : formatXAxisCoordinate}
                                tick={{ fontSize: 11 }}
                                label={{
                                    value: `${xAxisCfg.label} (${xAxisCfg.unit})`,
                                    position: 'insideBottomRight',
                                    offset: -4,
                                    fill: axisColor,
                                    fontSize: 11
                                }}
                            />
                            <YAxis
                                stroke={axisColor}
                                tick={{ fontSize: 11 }}
                                label={{
                                    value: `${currentSeries!.label} (${currentSeries!.unit})`,
                                    angle: -90,
                                    position: 'insideLeft',
                                    fill: axisColor,
                                    fontSize: 11
                                }}
                            />
                            <Tooltip
                                contentStyle={{
                                    background: tokens.tooltipBg,
                                    border: `1px solid ${tokens.tooltipBorder}`,
                                    borderRadius: 8,
                                    color: tokens.tooltipText,
                                    fontSize: 12
                                }}
                                formatter={(value): [string, string] => [
                                    `${typeof value === 'number' ? value.toFixed(4) : String(value ?? '')} ${currentSeries!.unit}`,
                                    currentSeries!.label
                                ]}
                                labelFormatter={formatLabel}
                            />
                            <Legend />
                            {showTimeRefLine && (
                                <ReferenceLine
                                    x={currentTime}
                                    stroke={tokens.chartMarker}
                                    strokeWidth={2}
                                    strokeDasharray="4 4"
                                    label={{ value: '当前', fill: tokens.chartMarker, fontSize: 11 }}
                                />
                            )}
                            <Line
                                type={stepVelocity ? 'stepAfter' : 'monotone'}
                                dataKey="value"
                                stroke={currentSeries!.color}
                                strokeWidth={2}
                                dot={false}
                                name={currentSeries!.label}
                                connectNulls={false}
                                isAnimationActive={!recorded}
                            />
                        </LineChart>
                    )}
                </ResponsiveContainer>
            </div>
        </div>
    );
}
