/**
 * 实验数据分析工作台（WP06）
 *
 * 12 项能力在同一个面板内落地，所有读数都带物理量与单位：
 *   多物理量联动图表 · 缩放平移 · 时间游标同步 · 任意位置读数 · 两点差值 ·
 *   切线斜率 · 曲线积分面积 · 线性拟合 · 参数对比 · 理论与实验值对比 ·
 *   CSV 导出 · 实验截图导出
 *
 * 复用现有技术栈：Recharts 绘图、`seriesDownsample` 降采样、store 的 currentTime
 * 做时间游标同步；不引入新图表库。面板由 DataDrawer 懒加载，不进入首屏 chunk。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ReferenceArea,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from 'recharts';
import { useSimulationStore } from '../../store/simulationStore';
import { getThemeTokens } from '../../utils/themeTokens';
import { getTotalDuration } from '../../utils/frameUtils';
import { buildAnalysisSeries, seriesBounds } from '../../analysis/buildAnalysisSeries';
import {
    clipSeries,
    compareTheory,
    downsampleForDisplay,
    formatNumber,
    formatQuantity,
    integrateArea,
    linearFit,
    readSeriesAt,
    sampleAt,
    tangentSlope,
    twoPointDelta,
    type AnalysisSeries
} from '../../analysis/chartAnalysis';
import { theoryMetricsOf } from '../../analysis/theoryMetrics';
import { buildAnalysisCsv, downloadPng } from '../../analysis/analysisExport';

/** 单条曲线在图上降采样后的目标桶数（两倍即展示点数上限） */
const BUCKETS = 220;
/** 双轴颜色与曲线颜色同一套（取曲线自身 color） */
const DEFAULT_CURSOR_FRACTION = 0.5;

function toggleKey(list: string[], key: string): string[] {
    if (list.includes(key)) return list.length > 1 ? list.filter(k => k !== key) : list;
    if (list.length >= 2) return [list[1]!, key];
    return [...list, key];
}

function downloadText(filename: string, text: string): void {
    const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/** 把分析图表的 SVG 序列化为 PNG（不依赖新库） */
async function captureSvgAsPng(svg: SVGSVGElement | null): Promise<Blob | null> {
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width));
    const height = Math.max(200, Math.round(rect.height));
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const source = new XMLSerializer().serializeToString(clone);
    const image = new Image();
    const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('svg render failed'));
    });
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
    await loaded;
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob | null>(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
}

/** 2D 板书画布 → PNG；3D 舞台的 WebGL 画布未开启 preserveDrawingBuffer，不能用 toBlob */
async function captureBoardPng(): Promise<Blob | null> {
    if (typeof document === 'undefined') return null;
    if (document.querySelector('.projectile-3d-stage')) return null;
    const canvas = document.querySelector('.stage-viewport canvas') as HTMLCanvasElement | null;
    if (!canvas || canvas.width < 2 || canvas.height < 2) return null;
    return await new Promise<Blob | null>(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
}

export function AnalysisWorkbench() {
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const currentScene = useSimulationStore(s => s.currentScene);
    const parameters = useSimulationStore(s => s.parameters);
    const theme = useSimulationStore(s => s.theme);
    const currentTime = useSimulationStore(s => s.currentTime);
    const setCurrentTime = useSimulationStore(s => s.setCurrentTime);
    const compareMode = useSimulationStore(s => s.compareMode);
    const compareResults = useSimulationStore(s => s.compareResults);
    const compareConfig = useSimulationStore(s => s.compareConfig);

    const tokens = getThemeTokens(theme);
    const chartRef = useRef<HTMLDivElement>(null);

    const allSeries = useMemo(
        () => buildAnalysisSeries(simulationResult, currentScene),
        [simulationResult, currentScene]
    );
    const bounds = useMemo(() => seriesBounds(allSeries), [allSeries]);

    const [activeKeys, setActiveKeys] = useState<string[]>([]);
    const [view, setView] = useState<{ from: number; to: number } | null>(null);
    const [cursorX, setCursorX] = useState(0);
    const [pointA, setPointA] = useState<number | null>(null);
    const [pointB, setPointB] = useState<number | null>(null);
    const [syncTime, setSyncTime] = useState(true);
    const [manualTheory, setManualTheory] = useState('');
    const [manualTheoryUnit, setManualTheoryUnit] = useState('');
    const [exportNote, setExportNote] = useState('');

    // —— 曲线与视窗随场景/结果变化时重置 ——
    useEffect(() => {
        setActiveKeys(prev => {
            const available = allSeries.map(s => s.key);
            const kept = prev.filter(k => available.includes(k));
            if (kept.length) return kept;
            return available.slice(0, Math.min(2, available.length));
        });
    }, [allSeries]);

    useEffect(() => {
        if (!bounds) {
            setView(null);
            return;
        }
        setView({ from: bounds.min, to: bounds.max });
    }, [bounds?.min, bounds?.max]);

    useEffect(() => {
        if (!bounds) return;
        const mid = bounds.min + (bounds.max - bounds.min) * DEFAULT_CURSOR_FRACTION;
        setCursorX(mid);
        setPointA(bounds.min + (bounds.max - bounds.min) * 0.25);
        setPointB(bounds.min + (bounds.max - bounds.min) * 0.75);
        setManualTheory('');
    }, [currentScene, bounds?.min, bounds?.max]);

    const activeSeries = useMemo(
        () => activeKeys.map(key => allSeries.find(s => s.key === key)).filter((s): s is AnalysisSeries => Boolean(s)),
        [activeKeys, allSeries]
    );

    const playbackDuration = getTotalDuration(simulationResult?.trajectories ?? []);
    const timeSyncAvailable = playbackDuration > 0 && activeSeries.some(s => s.xUnit === 's');

    useEffect(() => {
        if (!timeSyncAvailable || !syncTime) return;
        setCursorX(prev => (Math.abs(prev - currentTime) < 1e-9 ? prev : currentTime));
    }, [currentTime, timeSyncAvailable, syncTime]);

    // —— 缩放 / 平移（原生 wheel 监听，避免 React 被动监听无法 preventDefault） ——
    useEffect(() => {
        const node = chartRef.current;
        if (!node || !view || !bounds) return;
        const handleWheel = (event: WheelEvent) => {
            event.preventDefault();
            const rect = node.getBoundingClientRect();
            if (rect.width <= 0) return;
            const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
            const span = view.to - view.from;
            const anchor = view.from + fraction * span;
            const factor = event.deltaY > 0 ? 1.18 : 0.85;
            const fullSpan = bounds.max - bounds.min;
            const nextSpan = Math.min(fullSpan, Math.max(fullSpan * 0.01, span * factor));
            let from = anchor - fraction * nextSpan;
            let to = from + nextSpan;
            if (from < bounds.min) {
                from = bounds.min;
                to = from + nextSpan;
            }
            if (to > bounds.max) {
                to = bounds.max;
                from = to - nextSpan;
            }
            setView({ from, to });
        };
        node.addEventListener('wheel', handleWheel, { passive: false });
        return () => node.removeEventListener('wheel', handleWheel);
    }, [view, bounds]);

    const dragRef = useRef<{ x: number; from: number; to: number; moved: boolean } | null>(null);

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (!view) return;
        dragRef.current = { x: event.clientX, from: view.from, to: view.to, moved: false };
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || !bounds || !view) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const dx = event.clientX - drag.x;
        if (Math.abs(dx) > 3) drag.moved = true;
        if (!drag.moved || rect.width <= 0) return;
        const span = drag.to - drag.from;
        const shift = (-dx / rect.width) * span;
        let from = drag.from + shift;
        if (from < bounds.min) from = bounds.min;
        if (from + span > bounds.max) from = bounds.max - span;
        setView({ from, to: from + span });
    };
    const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag || !view) return;
        if (drag.moved) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width <= 0) return;
        const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        const x = view.from + fraction * (view.to - view.from);
        applyCursor(x, true);
    };

    const applyCursor = (x: number, sync = false) => {
        const clamped = view ? Math.min(view.to, Math.max(view.from, x)) : x;
        setCursorX(clamped);
        if (sync && timeSyncAvailable && syncTime) setCurrentTime(clamped);
    };

    const resetView = () => {
        if (bounds) setView({ from: bounds.min, to: bounds.max });
    };

    // —— 派生分析结果 ——
    const analysisRange = useMemo(() => {
        const a = pointA ?? view?.from ?? bounds?.min ?? 0;
        const b = pointB ?? view?.to ?? bounds?.max ?? 0;
        return { from: Math.min(a, b), to: Math.max(a, b) };
    }, [pointA, pointB, view, bounds]);

    const readouts = useMemo(() => activeSeries.map(s => readSeriesAt(s, cursorX)), [activeSeries, cursorX]);

    const deltas = useMemo(
        () => activeSeries.map(s => ({ series: s, delta: twoPointDelta(s, analysisRange.from, analysisRange.to) })),
        [activeSeries, analysisRange.from, analysisRange.to]
    );

    const tangents = useMemo(
        () => activeSeries.map(s => ({ series: s, tangent: tangentSlope(s, cursorX) })),
        [activeSeries, cursorX]
    );

    const integrals = useMemo(
        () => activeSeries.map(s => ({ series: s, integral: integrateArea(s, analysisRange.from, analysisRange.to) })),
        [activeSeries, analysisRange.from, analysisRange.to]
    );

    const fits = useMemo(
        () =>
            activeSeries.flatMap(series => {
                const fit = linearFit(series, analysisRange.from, analysisRange.to);
                return fit ? [{ series, fit }] : [];
            }),
        [activeSeries, analysisRange.from, analysisRange.to]
    );

    const theoryRows = useMemo(() => {
        const presets = theoryMetricsOf(currentScene);
        if (!presets.length) return [];
        const ctx = { result: simulationResult!, series: allSeries, params: parameters };
        return presets.flatMap(preset => {
            const theoretical = preset.theoretical(parameters);
            const measured = simulationResult ? preset.measured(ctx) : null;
            if (theoretical === null || measured === null) return [];
            return [compareTheory(preset.label, preset.unit, theoretical, measured, preset.tolerance)];
        });
    }, [currentScene, parameters, simulationResult, allSeries]);

    const manualComparison = useMemo(() => {
        const value = Number(manualTheory);
        const measured = readouts[0]?.value ?? null;
        if (!manualTheory.trim() || !Number.isFinite(value) || measured === null) return null;
        return compareTheory(
            activeSeries[0]?.label ?? '实验值',
            manualTheoryUnit || activeSeries[0]?.yUnit || '',
            value,
            measured
        );
    }, [manualTheory, manualTheoryUnit, readouts, activeSeries]);

    const compareTable = useMemo(() => {
        if (!compareMode || compareResults.length === 0) return [];
        const key = activeSeries[0]?.key;
        if (!key) return [];
        return compareResults.map(entry => {
            if (!entry.result)
                return { paramValue: entry.paramValue, value: null as number | null, unit: activeSeries[0]!.yUnit };
            const series = buildAnalysisSeries(entry.result, currentScene).find(s => s.key === key);
            return {
                paramValue: entry.paramValue,
                value: series ? sampleAt(series, cursorX) : null,
                unit: series?.yUnit ?? activeSeries[0]!.yUnit
            };
        });
    }, [compareMode, compareResults, activeSeries, cursorX, currentScene]);

    const chartRows = useMemo(() => {
        if (!activeSeries.length) return [];
        const displays = activeSeries.map(series => {
            const clipped = view ? clipSeries(series, view.from, view.to) : series.points;
            return downsampleForDisplay(clipped, BUCKETS);
        });
        const xSet = new Set<number>();
        for (const display of displays) for (const point of display) xSet.add(point.x);
        if (view) {
            xSet.add(view.from);
            xSet.add(view.to);
        }
        const xs = Array.from(xSet).sort((a, b) => a - b);
        const fitOfFirst = fits.find(item => item.series.key === activeSeries[0]!.key)?.fit;
        return xs.map(x => {
            const row: Record<string, number | null> = { x };
            activeSeries.forEach((series, index) => {
                row[`s${index}`] = sampleAt(series, x);
            });
            row['fit'] = fitOfFirst ? fitOfFirst.slope * x + fitOfFirst.intercept : null;
            return row;
        });
    }, [activeSeries, view, fits]);

    const handleExportCsv = () => {
        if (!simulationResult) return;
        const csv = buildAnalysisCsv({
            sceneId: currentScene,
            series: activeSeries,
            cursorX,
            delta: deltas,
            integrals,
            fits,
            theory: theoryRows.map(row => ({
                label: row.label,
                unit: row.unit,
                theoretical: row.theoretical,
                measured: row.measured,
                relativeError: row.relativeError
            }))
        });
        downloadText(`${currentScene}_analysis.csv`, csv);
        setExportNote('已导出分析 CSV（表头含单位）');
    };

    const handleExportPng = async () => {
        const board = await captureBoardPng();
        if (board) {
            downloadPng(board, `${currentScene}_board.png`);
            setExportNote('已导出 2D 板书截图');
            return;
        }
        const svg = chartRef.current?.querySelector('svg') as SVGSVGElement | null;
        const png = await captureSvgAsPng(svg);
        if (png) {
            downloadPng(png, `${currentScene}_chart.png`);
            setExportNote('已导出分析图表截图（3D 画布未开启 preserveDrawingBuffer，故导出图表）');
        } else {
            setExportNote('截图导出失败：当前无可捕获区域');
        }
    };

    // ↓↓↓ 所有 hook 均已调用完毕，以下才允许早退 ↓↓↓
    const empty = !simulationResult || allSeries.length === 0;
    const xUnit = activeSeries[0]?.xUnit ?? '';
    const xLabel = activeSeries[0]?.xLabel ?? 'x';
    const axisColor = tokens.chartAxis;
    const gridColor = tokens.chartGrid;

    if (empty) {
        return (
            <div className="analysis-workbench">
                <div className="empty-state">等待仿真运行后可进行数据分析（读数、差值、斜率、积分、拟合与导出）。</div>
            </div>
        );
    }

    return (
        <div className="analysis-workbench" aria-label="实验数据分析">
            <div className="analysis-head">
                <div className="analysis-chip-row" role="group" aria-label="选择联动物理量（最多两条）">
                    {allSeries.map(series => (
                        <button
                            key={series.key}
                            type="button"
                            className={`analysis-chip ${activeKeys.includes(series.key) ? 'active' : ''}`}
                            onClick={() => setActiveKeys(prev => toggleKey(prev, series.key))}
                            title={`${series.label}（${series.yUnit || '无量纲'}）对 ${series.xLabel}（${series.xUnit || '无量纲'}）`}
                        >
                            {series.label}
                            <span className="analysis-chip-unit">{series.yUnit || '—'}</span>
                        </button>
                    ))}
                </div>
                <div className="analysis-actions">
                    <button type="button" className="btn btn-sm" onClick={resetView}>
                        复位缩放
                    </button>
                    <button type="button" className="btn btn-sm" onClick={handleExportCsv} disabled={!simulationResult}>
                        导出 CSV
                    </button>
                    <button type="button" className="btn btn-sm" onClick={handleExportPng}>
                        导出截图
                    </button>
                </div>
            </div>

            {exportNote && (
                <p className="analysis-note" role="status">
                    {exportNote}
                </p>
            )}

            <div
                className="analysis-chart"
                ref={chartRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onDoubleClick={resetView}
                data-testid="analysis-chart"
            >
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartRows} margin={{ top: 10, right: 56, left: 8, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis
                            type="number"
                            dataKey="x"
                            domain={view ? [view.from, view.to] : ['dataMin', 'dataMax']}
                            allowDataOverflow
                            stroke={axisColor}
                            tick={{ fontSize: 11 }}
                            tickFormatter={value => formatNumber(Number(value), 3)}
                            label={{
                                value: `${xLabel} (${xUnit || '无量纲'})`,
                                position: 'insideBottomRight',
                                offset: -4,
                                fill: axisColor,
                                fontSize: 11
                            }}
                        />
                        <YAxis
                            yAxisId="left"
                            stroke={axisColor}
                            tick={{ fontSize: 11 }}
                            tickFormatter={value => formatNumber(Number(value), 3)}
                            label={{
                                value: `${activeSeries[0]?.label ?? ''} (${activeSeries[0]?.yUnit || '无量纲'})`,
                                angle: -90,
                                position: 'insideLeft',
                                fill: axisColor,
                                fontSize: 10
                            }}
                        />
                        {activeSeries[1] && (
                            <YAxis
                                yAxisId="right"
                                orientation="right"
                                stroke={axisColor}
                                tick={{ fontSize: 11 }}
                                tickFormatter={value => formatNumber(Number(value), 3)}
                                label={{
                                    value: `${activeSeries[1].label} (${activeSeries[1].yUnit || '无量纲'})`,
                                    angle: 90,
                                    position: 'insideRight',
                                    fill: axisColor,
                                    fontSize: 10
                                }}
                            />
                        )}
                        <Tooltip
                            contentStyle={{
                                background: tokens.tooltipBg,
                                border: `1px solid ${tokens.tooltipBorder}`,
                                borderRadius: 8,
                                color: tokens.tooltipText,
                                fontSize: 12
                            }}
                            formatter={(value, name): [string, string] => {
                                const index = String(name ?? '').startsWith('s') ? Number(String(name).slice(1)) : -1;
                                const series = activeSeries[index];
                                if (!series)
                                    return [String(value ?? ''), `拟合 ${formatUnitLabel(activeSeries[0]?.yUnit)}`];
                                return [
                                    `${formatNumber(typeof value === 'number' ? value : null)} ${series.yUnit}`,
                                    series.label
                                ];
                            }}
                            labelFormatter={value => `${xLabel} = ${formatNumber(Number(value))} ${xUnit}`}
                        />
                        <Legend />
                        {activeSeries.map((series, index) => (
                            <Line
                                key={series.key}
                                yAxisId={index === 0 ? 'left' : 'right'}
                                type="monotone"
                                dataKey={`s${index}`}
                                stroke={series.color}
                                strokeWidth={2}
                                dot={false}
                                name={`${series.label} (${series.yUnit || '—'})`}
                                connectNulls
                                isAnimationActive={false}
                            />
                        ))}
                        {fits.length > 0 && (
                            <Line
                                yAxisId="left"
                                type="linear"
                                dataKey="fit"
                                stroke={tokens.chartMarker}
                                strokeWidth={1.5}
                                strokeDasharray="6 4"
                                dot={false}
                                name={`拟合（${activeSeries[0]?.label ?? ''}）`}
                                connectNulls={false}
                                isAnimationActive={false}
                            />
                        )}
                        {pointA !== null && pointB !== null && (
                            <ReferenceArea
                                yAxisId="left"
                                x1={Math.min(pointA, pointB)}
                                x2={Math.max(pointA, pointB)}
                                fill={tokens.chartMarker}
                                fillOpacity={0.08}
                            />
                        )}
                        <ReferenceLine
                            yAxisId="left"
                            x={cursorX}
                            stroke={tokens.chartMarker}
                            strokeWidth={2}
                            strokeDasharray="4 4"
                            label={{ value: '游标', fill: tokens.chartMarker, fontSize: 11 }}
                        />
                        {timeSyncAvailable && syncTime && Math.abs(currentTime - cursorX) < 1e-9 && (
                            <ReferenceLine
                                yAxisId="left"
                                x={currentTime}
                                stroke="#0ea5e9"
                                strokeWidth={1}
                                label={{ value: '播放时间', fill: '#0ea5e9', fontSize: 10 }}
                            />
                        )}
                    </LineChart>
                </ResponsiveContainer>
                <div className="analysis-chart-hint">滚轮缩放 · 按住拖动平移 · 单击取游标 · 双击复位</div>
            </div>

            <div className="analysis-toolbar">
                <label className="analysis-field">
                    <span>游标 {xLabel}</span>
                    <input
                        type="range"
                        aria-label="游标位置"
                        min={view?.from ?? bounds?.min ?? 0}
                        max={view?.to ?? bounds?.max ?? 1}
                        step={(bounds ? (bounds.max - bounds.min) / 2000 : 0.01) || 0.01}
                        value={Math.min(view?.to ?? cursorX, Math.max(view?.from ?? cursorX, cursorX))}
                        onChange={event => {
                            const value = event.currentTarget.valueAsNumber;
                            setCursorX(value);
                            if (timeSyncAvailable && syncTime) setCurrentTime(value);
                        }}
                    />
                    <input
                        type="number"
                        className="analysis-number"
                        aria-label={`游标 ${xLabel} 数值`}
                        value={Number(cursorX.toFixed(6))}
                        step="any"
                        onChange={event => applyCursor(event.currentTarget.valueAsNumber, true)}
                    />
                    <span className="analysis-unit">{xUnit || '无量纲'}</span>
                </label>
                {timeSyncAvailable && (
                    <label className="analysis-check">
                        <input
                            type="checkbox"
                            checked={syncTime}
                            onChange={event => setSyncTime(event.currentTarget.checked)}
                        />
                        时间游标同步播放
                    </label>
                )}
                <div className="analysis-ab">
                    <button type="button" className="btn btn-sm" onClick={() => setPointA(cursorX)}>
                        A ← 游标
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setPointB(cursorX)}>
                        B ← 游标
                    </button>
                    <span className="analysis-unit">
                        A={pointA === null ? '—' : formatQuantity(pointA, xUnit, 4)} · B=
                        {pointB === null ? '—' : formatQuantity(pointB, xUnit, 4)}
                    </span>
                    <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                            setPointA(view?.from ?? bounds?.min ?? null);
                            setPointB(view?.to ?? bounds?.max ?? null);
                        }}
                    >
                        用视窗范围
                    </button>
                </div>
            </div>

            <div className="analysis-cards">
                <section className="analysis-card" aria-label="任意位置读数">
                    <h5>任意位置读数</h5>
                    <table>
                        <thead>
                            <tr>
                                <th>物理量</th>
                                <th>读数</th>
                            </tr>
                        </thead>
                        <tbody>
                            {readouts.map(item => (
                                <tr key={item.seriesKey}>
                                    <td>
                                        {item.label}
                                        <span className="analysis-unit">（{item.yUnit || '无量纲'}）</span>
                                    </td>
                                    <td>
                                        {item.value === null ? '越界' : `${formatNumber(item.value)} ${item.yUnit}`}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>

                <section className="analysis-card" aria-label="两点差值">
                    <h5>两点差值 A→B</h5>
                    {deltas.map(({ series, delta }) => (
                        <div key={series.key} className="analysis-line">
                            <span className="analysis-line-title">{series.label}</span>
                            <span>
                                Δ{series.xLabel} = {formatQuantity(delta.dx, series.xUnit)}
                                {' · '}Δ{series.label} = {formatQuantity(delta.dy, series.yUnit)}
                            </span>
                            <span className="analysis-unit">
                                割线斜率 {formatQuantity(delta.slope, delta.slopeUnit)}
                            </span>
                        </div>
                    ))}
                </section>

                <section className="analysis-card" aria-label="切线斜率">
                    <h5>切线斜率（游标处）</h5>
                    {tangents.map(({ series, tangent }) => (
                        <div key={series.key} className="analysis-line">
                            <span className="analysis-line-title">{series.label}</span>
                            <span>
                                d{series.label}/d{series.xLabel} = {formatQuantity(tangent.slope, tangent.unit)}
                            </span>
                            <span className="analysis-unit">
                                {tangent.method === 'central'
                                    ? '中心差分'
                                    : tangent.method === 'none'
                                      ? '越界'
                                      : '单侧差分'}
                            </span>
                        </div>
                    ))}
                </section>

                <section className="analysis-card" aria-label="曲线积分面积">
                    <h5>曲线积分面积 ∫y dx</h5>
                    {integrals.map(({ series, integral }) => (
                        <div key={series.key} className="analysis-line">
                            <span className="analysis-line-title">{series.label}</span>
                            <span>
                                带符号 {formatQuantity(integral.signedArea, integral.unit)}
                                {' · '}绝对 {formatQuantity(integral.absArea, integral.unit)}
                            </span>
                            <span className="analysis-unit">{integral.samples} 个节点</span>
                        </div>
                    ))}
                </section>

                <section className="analysis-card" aria-label="线性拟合">
                    <h5>线性拟合 y = kx + b</h5>
                    {fits.length === 0 && <p className="analysis-unit">当前区间样本不足 2 个，无法拟合。</p>}
                    {fits.map(({ series, fit }) => (
                        <div key={series.key} className="analysis-line">
                            <span className="analysis-line-title">{series.label}</span>
                            <span>
                                k = {formatQuantity(fit.slope, fit.slopeUnit)}
                                {' · '}b = {formatQuantity(fit.intercept, fit.interceptUnit)}
                            </span>
                            <span className="analysis-unit">
                                R² = {formatNumber(fit.r2, 6)} · n = {fit.n}
                            </span>
                        </div>
                    ))}
                </section>

                <section className="analysis-card" aria-label="参数对比">
                    <h5>参数对比（游标处）</h5>
                    {compareTable.length === 0 ? (
                        <p className="analysis-unit">
                            未开启参数对比。在「参数调试」里生成对比后，这里会按同一物理量给出各变体的读数。
                        </p>
                    ) : (
                        <table>
                            <thead>
                                <tr>
                                    <th>{compareConfig?.paramName ?? '参数'}</th>
                                    <th>
                                        {activeSeries[0]?.label ?? '读数'}（{activeSeries[0]?.yUnit || '—'}）
                                    </th>
                                    <th>相对首组</th>
                                </tr>
                            </thead>
                            <tbody>
                                {compareTable.map((row, index) => {
                                    const base = compareTable[0]?.value;
                                    const delta =
                                        row.value !== null && base !== null && base !== undefined
                                            ? row.value - base
                                            : null;
                                    return (
                                        <tr key={index}>
                                            <td>{formatNumber(row.paramValue)}</td>
                                            <td>
                                                {row.value === null ? '—' : `${formatNumber(row.value)} ${row.unit}`}
                                            </td>
                                            <td>{delta === null ? '—' : formatQuantity(delta, row.unit)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </section>

                <section className="analysis-card" aria-label="理论与实验值对比">
                    <h5>理论值 / 实验值对比</h5>
                    {theoryRows.length > 0 ? (
                        <table>
                            <thead>
                                <tr>
                                    <th>指标</th>
                                    <th>理论值</th>
                                    <th>实验值</th>
                                    <th>相对误差</th>
                                    <th>判定</th>
                                </tr>
                            </thead>
                            <tbody>
                                {theoryRows.map(row => (
                                    <tr key={row.label}>
                                        <td>{row.label}</td>
                                        <td>{formatQuantity(row.theoretical, row.unit)}</td>
                                        <td>{formatQuantity(row.measured, row.unit)}</td>
                                        <td>
                                            {row.relativeError === null
                                                ? '—'
                                                : `${formatNumber(row.relativeError * 100, 3)}%`}
                                        </td>
                                        <td className={row.withinTolerance ? 'analysis-ok' : 'analysis-warn'}>
                                            {row.withinTolerance ? '✓ 符合' : '⚠ 偏差偏大'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <p className="analysis-unit">该场景未登记理论公式预设，可手动输入理论值做对照。</p>
                    )}
                    <div className="analysis-manual-theory">
                        <span className="analysis-unit">手动理论值</span>
                        <input
                            type="number"
                            className="analysis-number"
                            placeholder="理论值"
                            value={manualTheory}
                            step="any"
                            onChange={event => setManualTheory(event.currentTarget.value)}
                        />
                        <input
                            type="text"
                            className="analysis-number"
                            placeholder="单位"
                            value={manualTheoryUnit}
                            onChange={event => setManualTheoryUnit(event.currentTarget.value)}
                        />
                        {manualComparison && (
                            <span className={manualComparison.withinTolerance ? 'analysis-ok' : 'analysis-warn'}>
                                相对误差{' '}
                                {manualComparison.relativeError === null
                                    ? '—'
                                    : `${formatNumber(manualComparison.relativeError * 100, 3)}%`}
                            </span>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}

function formatUnitLabel(unit: string | undefined): string {
    return unit ? `(${unit})` : '';
}
