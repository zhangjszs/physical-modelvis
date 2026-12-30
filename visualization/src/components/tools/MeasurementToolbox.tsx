import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import {
    analyzeGateCrossings,
    dualGateResult,
    measureSpan,
    motionAxisOf,
    type StageMeasureSink
} from '../simulation3d/stageMeasure';

interface Point {
    x: number;
    y: number;
}

/** 挡光片宽度（米）—— 真实实验里是固定在滑块上的遮光板宽度，这里取教材常用的 5 cm */
const FLAG_WIDTH_M = 0.05;

/**
 * 舞台悬浮交互测量工具箱
 *
 * WP05 重做：读数来自**真实几何与真实求解**，不是屏幕像素假映射。
 *   - 测量尺：屏幕落点经相机射线投到器材平面（`StageMeasureApi.screenToPlane`），
 *     再按 rig 的「米/世界单位」换算 → 长度、Δx、Δy、倾角都是器材上的真实距离；
 *   - 光电门：门的位置同样是器材平面上的世界点，穿越时刻由**引擎轨迹**逐点
 *     投影到运动轴上取符号变化插值（`analyzeGateCrossings`），速度/加速度来自
 *     引擎速度序列。
 *
 * 旧实现的两个致命点已删除：
 *   1. `pxPerMeter = 100` 的假定换算（与 rig 的世界尺度无关，换视角读数就变）；
 *   2. 用门在屏幕上的横坐标和「播放进度百分比」比大小决定何时"挡光"
 *      （`thresholdA = (gateA.pos.x - 50) / ...` vs `normTime`）—— 那是动画，不是测量。
 */
export function MeasurementToolbox({ measureSink }: { measureSink?: StageMeasureSink }) {
    const containerRef = useRef<HTMLDivElement>(null);

    const [rulerOpen, setRulerOpen] = useState(false);
    const [photogateOpen, setPhotogateOpen] = useState(false);

    // =========================================================================
    // 1. 直尺状态（端点用容器内像素保存，测量时换算到器材平面世界坐标）
    // =========================================================================
    const [pointA, setPointA] = useState<Point>({ x: 80, y: 320 });
    const [pointB, setPointB] = useState<Point>({ x: 380, y: 320 });
    const [rulerScaleUnit, setRulerScaleUnit] = useState<'m' | 'cm'>('m');
    const [rulerDragging, setRulerDragging] = useState<'body' | 'handleA' | 'handleB' | null>(null);
    const dragStartPosRef = useRef<{ clientX: number; clientY: number; startA: Point; startB: Point }>({
        clientX: 0,
        clientY: 0,
        startA: { x: 0, y: 0 },
        startB: { x: 0, y: 0 }
    });

    // =========================================================================
    // 2. 光电门状态
    // =========================================================================
    const [gatePositions, setGatePositions] = useState<{ A: Point; B: Point }>({
        A: { x: 220, y: 260 },
        B: { x: 420, y: 260 }
    });
    const [draggingGate, setDraggingGate] = useState<'A' | 'B' | null>(null);
    const gateDragStartRef = useRef<{ clientX: number; clientY: number; startPos: Point }>({
        clientX: 0,
        clientY: 0,
        startPos: { x: 0, y: 0 }
    });

    const simulationResult = useSimulationStore(s => s.simulationResult);
    const currentTime = useSimulationStore(s => s.currentTime);
    const isPlaying = useSimulationStore(s => s.isPlaying);

    /**
     * 视口矩形。工具箱与 canvas 同处 `.stage-viewport`，容器像素 → client 只差一个偏移量。
     * 用 state 保存而不是渲染期读 DOM：避免每帧强制同步布局。
     */
    const [rect, setRect] = useState({ left: 0, top: 0, width: 1, height: 1 });
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const sync = () => {
            const box = container.getBoundingClientRect();
            setRect({ left: box.left, top: box.top, width: Math.max(1, box.width), height: Math.max(1, box.height) });
        };
        sync();
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null;
        observer?.observe(container);
        window.addEventListener('scroll', sync, true);
        window.addEventListener('resize', sync);
        return () => {
            observer?.disconnect();
            window.removeEventListener('scroll', sync, true);
            window.removeEventListener('resize', sync);
        };
    }, []);

    const api = measureSink?.current ?? null;

    const toWorld = useCallback(
        (point: Point): { x: number; y: number; z: number } | null => {
            const active = measureSink?.current;
            if (!active) return null;
            return active.screenToPlane(rect.left + point.x, rect.top + point.y);
        },
        [measureSink, rect.left, rect.top]
    );

    // 直尺真实读数：两端点投到器材平面后按 rig 的米/世界单位换算
    const rulerMetrics = useMemo(() => {
        const a = toWorld(pointA);
        const b = toWorld(pointB);
        const metersPerUnit = api?.metersPerUnit() ?? NaN;
        const span = a && b && Number.isFinite(metersPerUnit) ? measureSpan(a, b, metersPerUnit) : null;
        return span;
        // api 的可用性随 3D 舞台挂载变化；simulationResult 变化时平面不变但需要重算
    }, [toWorld, pointA, pointB, api, simulationResult]);

    const rulerPixels = useMemo(() => {
        const dx = pointB.x - pointA.x;
        const dy = pointB.y - pointA.y;
        return { lengthPx: Math.sqrt(dx * dx + dy * dy), angleRad: Math.atan2(dy, dx) };
    }, [pointA, pointB]);

    // 光电门真实测量：门 → 世界点 → 引擎轨迹穿越分析
    const gateMeasurement = useMemo(() => {
        const active = measureSink?.current;
        if (!active || !simulationResult) return null;
        const samples = active.samples();
        if (samples.length < 2) return null;
        const worldA = toWorld(gatePositions.A);
        const worldB = toWorld(gatePositions.B);
        if (!worldA || !worldB) return null;
        const axis = motionAxisOf(samples);
        const crossings = analyzeGateCrossings(
            samples,
            [
                { id: 'A', world: worldA },
                { id: 'B', world: worldB }
            ],
            axis
        );
        const crossingA = crossings.find(c => c.gateId === 'A');
        const crossingB = crossings.find(c => c.gateId === 'B');
        const distanceM =
            Math.hypot(worldB.x - worldA.x, worldB.y - worldA.y, worldB.z - worldA.z) * active.metersPerUnit();
        const dual = dualGateResult(crossingA, crossingB, distanceM);
        // 挡光时间由「挡光片宽度 / 该时刻引擎速率」导出（速度来自引擎，不是猜的）
        const shadeA = crossingA?.valid && crossingA.speed > 1e-6 ? FLAG_WIDTH_M / crossingA.speed : NaN;
        const shadeB = crossingB?.valid && crossingB.speed > 1e-6 ? FLAG_WIDTH_M / crossingB.speed : NaN;
        return { crossingA, crossingB, dual, shadeA, shadeB };
    }, [measureSink, toWorld, gatePositions, simulationResult]);

    const gateBlocked = useMemo(() => {
        const crossing = gateMeasurement?.crossingA;
        const crossingB = gateMeasurement?.crossingB;
        const shadeA = gateMeasurement?.shadeA ?? NaN;
        const shadeB = gateMeasurement?.shadeB ?? NaN;
        const active = (c: typeof crossing, shade: number) =>
            Boolean(c?.valid) &&
            Number.isFinite(shade) &&
            currentTime >= c!.t - shade / 2 &&
            currentTime <= c!.t + shade / 2;
        return { A: active(crossing, shadeA), B: active(crossingB, shadeB) };
    }, [gateMeasurement, currentTime]);

    const handleResetPhotogateData = useCallback(() => {
        // 「清空读数」= 把门移出轨迹覆盖范围之外没有意义；这里清空的是用户摆放位置，
        // 让它回到默认两门位置，读数随即可重新测量（数据本身来自引擎，无需缓存）。
        setGatePositions({ A: { x: 220, y: 260 }, B: { x: 420, y: 260 } });
    }, []);

    // =========================================================================
    // 3. 统一 Pointer 事件（拖拽摆放；不写物理）
    // =========================================================================
    const handlePointerDownRuler = (type: 'body' | 'handleA' | 'handleB', e: React.PointerEvent) => {
        e.stopPropagation();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        setRulerDragging(type);
        dragStartPosRef.current = {
            clientX: e.clientX,
            clientY: e.clientY,
            startA: { ...pointA },
            startB: { ...pointB }
        };
    };

    const handlePointerDownGate = (gate: 'A' | 'B', e: React.PointerEvent) => {
        e.stopPropagation();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        setDraggingGate(gate);
        gateDragStartRef.current = {
            clientX: e.clientX,
            clientY: e.clientY,
            startPos: { ...gatePositions[gate] }
        };
    };

    const handlePointerMove = useCallback(
        (e: React.PointerEvent) => {
            if (rulerDragging) {
                const dx = e.clientX - dragStartPosRef.current.clientX;
                const dy = e.clientY - dragStartPosRef.current.clientY;
                if (rulerDragging === 'body') {
                    setPointA({ x: dragStartPosRef.current.startA.x + dx, y: dragStartPosRef.current.startA.y + dy });
                    setPointB({ x: dragStartPosRef.current.startB.x + dx, y: dragStartPosRef.current.startB.y + dy });
                } else if (rulerDragging === 'handleA') {
                    setPointA({ x: dragStartPosRef.current.startA.x + dx, y: dragStartPosRef.current.startA.y + dy });
                } else {
                    setPointB({ x: dragStartPosRef.current.startB.x + dx, y: dragStartPosRef.current.startB.y + dy });
                }
            }
            if (draggingGate) {
                const dx = e.clientX - gateDragStartRef.current.clientX;
                const dy = e.clientY - gateDragStartRef.current.clientY;
                setGatePositions(prev => ({
                    ...prev,
                    [draggingGate]: {
                        x: Math.max(30, gateDragStartRef.current.startPos.x + dx),
                        y: Math.max(40, gateDragStartRef.current.startPos.y + dy)
                    }
                }));
            }
        },
        [rulerDragging, draggingGate]
    );

    const handlePointerUp = useCallback((e: React.PointerEvent) => {
        try {
            (e.target as HTMLElement).releasePointerCapture(e.pointerId);
        } catch {
            // ignore
        }
        setRulerDragging(null);
        setDraggingGate(null);
    }, []);

    const formatMeters = (value: number | undefined, digits = 2): string =>
        value !== undefined && Number.isFinite(value) ? `${value.toFixed(digits)} m` : '--';

    const rulerLength =
        rulerMetrics === null
            ? '--'
            : rulerScaleUnit === 'm'
              ? formatMeters(rulerMetrics.lengthM)
              : Number.isFinite(rulerMetrics.lengthM)
                ? `${(rulerMetrics.lengthM * 100).toFixed(1)} cm`
                : '--';

    return (
        <div
            ref={containerRef}
            className="measurement-toolbox-overlay"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
        >
            {/* 顶层浮动工具条 */}
            <div className="measurement-toolbar">
                <button
                    className={`tool-btn ${rulerOpen ? 'active' : ''}`}
                    onClick={() => setRulerOpen(prev => !prev)}
                    title="开启或隐藏可拖拽多功能直尺"
                >
                    📏 {rulerOpen ? '收起测量尺' : '移动测量尺'}
                </button>
                <button
                    className={`tool-btn ${photogateOpen ? 'active' : ''}`}
                    onClick={() => setPhotogateOpen(prev => !prev)}
                    title="开启或隐藏自由摆放光电门测速仪"
                >
                    ⏱️ {photogateOpen ? '收起光电门' : '光电门测速仪'}
                </button>
            </div>

            {/* 1. 可拖拽旋转多功能刻度直尺 */}
            {rulerOpen && (
                <div className="ruler-wrapper">
                    <svg
                        className="ruler-svg"
                        style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            width: '100%',
                            height: '100%',
                            pointerEvents: 'none'
                        }}
                    >
                        <defs>
                            <linearGradient id="acrylicGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stopColor="rgba(254, 240, 138, 0.45)" />
                                <stop offset="50%" stopColor="rgba(253, 224, 71, 0.25)" />
                                <stop offset="100%" stopColor="rgba(250, 204, 21, 0.45)" />
                            </linearGradient>
                            <filter id="rulerGlow" x="-20%" y="-20%" width="140%" height="140%">
                                <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="rgba(0,0,0,0.25)" />
                            </filter>
                        </defs>

                        <g
                            transform={`translate(${pointA.x}, ${pointA.y}) rotate(${(rulerPixels.angleRad * 180) / Math.PI})`}
                            style={{ pointerEvents: 'all', cursor: rulerDragging === 'body' ? 'grabbing' : 'grab' }}
                            onPointerDown={e => handlePointerDownRuler('body', e)}
                        >
                            <rect
                                x={0}
                                y={-24}
                                width={rulerPixels.lengthPx}
                                height={48}
                                rx={4}
                                fill="url(#acrylicGrad)"
                                stroke="rgba(202, 138, 4, 0.85)"
                                strokeWidth="1.5"
                                filter="url(#rulerGlow)"
                            />

                            {/* 刻度线：每 10px 细刻度 / 50px 中刻度 / 100px 长刻度 */}
                            {Array.from({ length: Math.floor(rulerPixels.lengthPx / 10) + 1 }, (_, i) => {
                                const px = i * 10;
                                const isMajor = i % 10 === 0;
                                const isMedium = i % 5 === 0 && !isMajor;
                                const tickHeight = isMajor ? 18 : isMedium ? 12 : 7;
                                const label = isMajor ? (i / 10).toString() : null;

                                return (
                                    <g key={i}>
                                        <line
                                            x1={px}
                                            y1={-24}
                                            x2={px}
                                            y2={-24 + tickHeight}
                                            stroke="#854d0e"
                                            strokeWidth={isMajor ? 1.5 : 1}
                                        />
                                        {label && (
                                            <text
                                                x={px}
                                                y={6}
                                                fontSize="10"
                                                fontFamily="monospace"
                                                fontWeight="bold"
                                                fill="#713f12"
                                                textAnchor="middle"
                                            >
                                                {label}
                                            </text>
                                        )}
                                    </g>
                                );
                            })}

                            <line x1={0} y1={-24} x2={rulerPixels.lengthPx} y2={-24} stroke="#ca8a04" strokeWidth={2} />
                        </g>

                        <line
                            x1={pointA.x}
                            y1={pointA.y}
                            x2={pointB.x}
                            y2={pointB.y}
                            stroke="rgba(234, 88, 12, 0.7)"
                            strokeWidth="1.5"
                            strokeDasharray="4 3"
                        />
                    </svg>

                    <div
                        className="ruler-handle handle-a"
                        style={{ left: pointA.x, top: pointA.y }}
                        onPointerDown={e => handlePointerDownRuler('handleA', e)}
                        title="拖拽移动起点 (0 刻度)"
                    >
                        <span>0</span>
                    </div>

                    <div
                        className="ruler-handle handle-b"
                        style={{ left: pointB.x, top: pointB.y }}
                        onPointerDown={e => handlePointerDownRuler('handleB', e)}
                        title="拖拽旋转与伸缩直尺"
                    >
                        <span>⤢</span>
                    </div>

                    <div
                        className="ruler-hud-pill"
                        style={{
                            left: (pointA.x + pointB.x) / 2,
                            top: Math.min(pointA.y, pointB.y) - 45
                        }}
                    >
                        <span className="hud-metric">
                            <strong>距离 L:</strong> {rulerLength}
                        </span>
                        <span className="hud-metric">
                            <strong>Δx:</strong> {formatMeters(rulerMetrics?.dxM)}
                        </span>
                        <span className="hud-metric">
                            <strong>Δy:</strong> {formatMeters(rulerMetrics?.dyM)}
                        </span>
                        <span className="hud-metric">
                            <strong>倾角 θ:</strong>{' '}
                            {rulerMetrics && Number.isFinite(rulerMetrics.angleDeg)
                                ? `${rulerMetrics.angleDeg.toFixed(1)}°`
                                : '--'}
                        </span>
                        <button
                            className="hud-unit-toggle"
                            onClick={() => setRulerScaleUnit(u => (u === 'm' ? 'cm' : 'm'))}
                            title="切换公制单位"
                        >
                            {rulerScaleUnit === 'm' ? '换成 cm' : '换成 m'}
                        </button>
                    </div>
                </div>
            )}

            {/* 2. 自由摆放双光电门测速仪 */}
            {photogateOpen && (
                <div className="photogate-interactive-wrapper">
                    <div
                        className={`interactive-photogate gate-a ${gateBlocked.A ? 'blocked' : ''}`}
                        style={{ left: gatePositions.A.x, top: gatePositions.A.y }}
                        onPointerDown={e => handlePointerDownGate('A', e)}
                        title="按住鼠标拖拽光电门 1 到任意测量位置"
                    >
                        <div className="gate-u-shape">
                            <div className="gate-laser-beam" />
                            <div className={`gate-status-led ${gateBlocked.A ? 'active' : ''}`} />
                        </div>
                        <div className="gate-badge">门 1</div>
                    </div>

                    <div
                        className={`interactive-photogate gate-b ${gateBlocked.B ? 'blocked' : ''}`}
                        style={{ left: gatePositions.B.x, top: gatePositions.B.y }}
                        onPointerDown={e => handlePointerDownGate('B', e)}
                        title="按住鼠标拖拽光电门 2 到任意测量位置"
                    >
                        <div className="gate-u-shape">
                            <div className="gate-laser-beam" />
                            <div className={`gate-status-led ${gateBlocked.B ? 'active' : ''}`} />
                        </div>
                        <div className="gate-badge">门 2</div>
                    </div>

                    <div className="photogate-hud-panel">
                        <div className="hud-header">
                            <div className="hud-title">
                                <span className="hud-icon">⏱️</span> 毫秒级光电测速仪
                            </div>
                            <div className="hud-actions">
                                <button className="hud-btn" onClick={handleResetPhotogateData}>
                                    重设位置
                                </button>
                            </div>
                        </div>

                        <div className="hud-body">
                            <div className="gate-metric-card">
                                <div className="card-header gate-card-a">● 光电门 1</div>
                                <div className="metric-row">
                                    <span>挡光时间 Δt₁</span>
                                    <strong>
                                        {gateMeasurement && Number.isFinite(gateMeasurement.shadeA)
                                            ? `${(gateMeasurement.shadeA * 1000).toFixed(1)} ms`
                                            : '--'}
                                    </strong>
                                </div>
                                <div className="metric-row">
                                    <span>瞬时速度 v₁</span>
                                    <strong>
                                        {gateMeasurement?.crossingA?.valid
                                            ? `${gateMeasurement.crossingA.speed.toFixed(2)} m/s`
                                            : '--'}
                                    </strong>
                                </div>
                                <div className="metric-row">
                                    <span>触发时刻 t₁</span>
                                    <span className="metric-sub">
                                        {gateMeasurement?.crossingA?.valid
                                            ? `${gateMeasurement.crossingA.t.toFixed(3)} s`
                                            : '--'}
                                    </span>
                                </div>
                            </div>

                            <div className="gate-metric-card">
                                <div className="card-header gate-card-b">● 光电门 2</div>
                                <div className="metric-row">
                                    <span>挡光时间 Δt₂</span>
                                    <strong>
                                        {gateMeasurement && Number.isFinite(gateMeasurement.shadeB)
                                            ? `${(gateMeasurement.shadeB * 1000).toFixed(1)} ms`
                                            : '--'}
                                    </strong>
                                </div>
                                <div className="metric-row">
                                    <span>瞬时速度 v₂</span>
                                    <strong>
                                        {gateMeasurement?.crossingB?.valid
                                            ? `${gateMeasurement.crossingB.speed.toFixed(2)} m/s`
                                            : '--'}
                                    </strong>
                                </div>
                                <div className="metric-row">
                                    <span>触发时刻 t₂</span>
                                    <span className="metric-sub">
                                        {gateMeasurement?.crossingB?.valid
                                            ? `${gateMeasurement.crossingB.t.toFixed(3)} s`
                                            : '--'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="hud-footer">
                            <div className="summary-item">
                                <span className="label">两门间距 Δs</span>
                                <span className="val">
                                    {gateMeasurement && Number.isFinite(gateMeasurement.dual.distanceM)
                                        ? `${gateMeasurement.dual.distanceM.toFixed(3)} m`
                                        : '--'}
                                </span>
                            </div>
                            <div className="summary-item">
                                <span className="label">间隔时间 Δt</span>
                                <span className="val">
                                    {gateMeasurement?.dual.valid ? `${gateMeasurement.dual.deltaT.toFixed(3)} s` : '--'}
                                </span>
                            </div>
                            <div className="summary-item highlight">
                                <span className="label">测得加速度 a</span>
                                <span className="val">
                                    {gateMeasurement?.dual.valid && Number.isFinite(gateMeasurement.dual.accel)
                                        ? `${gateMeasurement.dual.accel.toFixed(2)} m/s²`
                                        : '--'}
                                </span>
                            </div>
                        </div>
                        {!api && <p className="hud-hint">等待 3D 舞台就绪后可测量</p>}
                        {api && !isPlaying && gateMeasurement && (
                            <p className="hud-hint">数据取自引擎轨迹的时间序列，暂停时仍可读出穿越时刻</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
