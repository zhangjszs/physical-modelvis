import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildFreeLabScene } from 'physics-core';
import type { Vector2D } from 'physics-core';
import { useFreeLabStore } from '../../store/freeLabStore';
import { useSimulationStore } from '../../store/simulationStore';
import { groupReadings } from './freeLabMeasure';
import { createProjection, drawFreeLabScene, fitViewport, hitTestBody } from './freeLabCanvas';

/**
 * 自由实验台（WP07 增量 3）— 2D 舞台。
 *
 * 画面只来自引擎的 `buildFreeLabScene`（与框架无关图元）+ 回放帧；本组件不碰物理，
 * 只做三件事：
 *   1. 把图元画到 Canvas（`freeLabCanvas.ts`）；
 *   2. 把指针事件翻成"编辑意图"（拖拽移动 / Shift 或「初速」模式下拖拽设定初速）；
 *   3. 用一个 rAF 循环把墙钟增量喂给 store 的唯一时间源（`advance`）。
 *
 * 拖拽过程中走 `moveBodyLive`（不重解不记历史），松手时 `endGesture` 一次性重解并压一步历史；
 * 因此拖拽时画面跟手，但轨迹/读数不会每个像素都重算。
 */

/** 初速拖拽的比例：与渲染层的速度箭头一致（箭头长 = v × 0.15 s） */
const VELOCITY_TIME_SCALE = 0.15;

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4];

export function FreeLabStage() {
    const config = useFreeLabStore(s => s.config);
    const simulation = useFreeLabStore(s => s.simulation);
    const frame = useFreeLabStore(s => s.frame);
    const readings = useFreeLabStore(s => s.readings);
    const selectedBodyId = useFreeLabStore(s => s.selectedBodyId);
    const dragMode = useFreeLabStore(s => s.dragMode);
    const setDragMode = useFreeLabStore(s => s.setDragMode);
    const time = useFreeLabStore(s => s.time);
    const playing = useFreeLabStore(s => s.playing);
    const speed = useFreeLabStore(s => s.speed);
    const frameIndex = useFreeLabStore(s => s.frameIndex);
    const readTime = useFreeLabStore(s => s.readTime);
    const solver = useFreeLabStore(s => s.solver);
    const solveError = useFreeLabStore(s => s.solveError);
    const advance = useFreeLabStore(s => s.advance);
    const play = useFreeLabStore(s => s.play);
    const pause = useFreeLabStore(s => s.pause);
    const resetPlayback = useFreeLabStore(s => s.resetPlayback);
    const step = useFreeLabStore(s => s.step);
    const seek = useFreeLabStore(s => s.seek);
    const setSpeed = useFreeLabStore(s => s.setSpeed);
    const selectBody = useFreeLabStore(s => s.selectBody);
    const beginGesture = useFreeLabStore(s => s.beginGesture);
    const endGesture = useFreeLabStore(s => s.endGesture);
    const moveBodyLive = useFreeLabStore(s => s.moveBodyLive);
    const updateBody = useFreeLabStore(s => s.updateBody);
    const fitContent = useFreeLabStore(s => s.fitContent);
    const theme = useSimulationStore(s => s.theme);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [drag, setDrag] = useState<{ bodyId: string; mode: 'move' | 'velocity' } | null>(null);
    const [ghostVelocity, setGhostVelocity] = useState<Vector2D | null>(null);

    const scene = useMemo(
        () => (simulation ? buildFreeLabScene(config, simulation, frame ?? undefined) : null),
        [config, simulation, frame]
    );
    const trails = useMemo(
        () =>
            simulation
                ? simulation.tracks.map(track => ({
                      bodyId: track.bodyId,
                      points: track.points.map(point => point.position)
                  }))
                : [],
        [simulation]
    );
    const grouped = useMemo(() => groupReadings(readings), [readings]);
    // 取景 = 引擎内容包围盒 ∪ 当前各体位置 ∪ 最小 4 m × 3 m（见 fitViewport 注释 / 验收 D6）
    const viewport = useMemo(
        () =>
            scene
                ? fitViewport(
                      scene.viewport,
                      (frame?.bodies ?? []).map(body => body.position)
                  )
                : null,
        [scene, frame]
    );
    const projection = useMemo(
        () => (viewport && size.width > 0 ? createProjection(viewport, size.width, size.height) : null),
        [viewport, size]
    );

    // 画布尺寸跟随容器（ResizeObserver + devicePixelRatio，最多 2x 防高分屏浪费）
    useEffect(() => {
        const element = wrapRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !scene || !viewport || size.width <= 0 || size.height <= 0) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(size.width * dpr));
        canvas.height = Math.max(1, Math.round(size.height * dpr));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFreeLabScene(ctx, {
            scene,
            width: size.width,
            height: size.height,
            theme,
            viewport,
            trails,
            perBodyReadouts: grouped.perBody,
            systemReadouts: grouped.system,
            selectedBodyId
        });
    }, [scene, size, theme, trails, grouped, selectedBodyId, viewport]);

    // 唯一时间推进：rAF → advance(墙钟增量)。单个帧增量封顶 100 ms，避免切标签回来"瞬移"
    useEffect(() => {
        if (!playing) return;
        let handle = 0;
        let last = performance.now();
        const loop = (now: number) => {
            const dt = Math.min((now - last) / 1000, 0.1);
            last = now;
            advance(dt);
            handle = requestAnimationFrame(loop);
        };
        handle = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(handle);
    }, [playing, advance]);

    const pointerOf = useCallback((event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
        const rect = event.currentTarget.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }, []);

    const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (!scene || !projection) return;
        const pointer = pointerOf(event);
        const bodyId = hitTestBody(scene, projection, pointer);
        selectBody(bodyId);
        if (!bodyId) return;
        const mode = event.shiftKey || dragMode === 'velocity' ? 'velocity' : 'move';
        event.currentTarget.setPointerCapture(event.pointerId);
        beginGesture();
        setDrag({ bodyId, mode });
        setGhostVelocity(null);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drag || !scene || !projection) return;
        const body = config.bodies.find(item => item.id === drag.bodyId);
        if (!body) return;
        const pointer = pointerOf(event);
        const model = projection.toModel(pointer.x, pointer.y);
        // 视野随拖拽自动扩张，不再把物体夹在初始视口内（验收 D6）；这里只防极端值
        const clamped: Vector2D = {
            x: Math.min(Math.max(model.x, -1000), 1000),
            y: Math.min(Math.max(model.y, -1000), 1000)
        };
        if (drag.mode === 'move') {
            moveBodyLive(drag.bodyId, clamped);
            return;
        }
        setGhostVelocity({
            x: Number(((clamped.x - body.position.x) / VELOCITY_TIME_SCALE).toFixed(3)),
            y: Number(((clamped.y - body.position.y) / VELOCITY_TIME_SCALE).toFixed(3))
        });
    };

    const handlePointerUp = () => {
        if (!drag) return;
        if (drag.mode === 'velocity' && ghostVelocity) {
            updateBody(drag.bodyId, { velocity: ghostVelocity });
        }
        setDrag(null);
        setGhostVelocity(null);
        endGesture();
    };

    const duration = simulation?.meta.duration ?? 0;

    return (
        <div className="free-lab-stage-column">
            <div className="free-lab-stage-toolbar">
                <div className="segmented-switch" role="group" aria-label="拖拽模式">
                    <button
                        type="button"
                        className={`btn btn-sm${dragMode === 'move' ? ' active' : ''}`}
                        aria-pressed={dragMode === 'move'}
                        onClick={() => setDragMode('move')}
                    >
                        拖拽移动
                    </button>
                    <button
                        type="button"
                        className={`btn btn-sm${dragMode === 'velocity' ? ' active' : ''}`}
                        aria-pressed={dragMode === 'velocity'}
                        onClick={() => setDragMode('velocity')}
                    >
                        拖拽设定初速
                    </button>
                </div>
                <button
                    type="button"
                    className="btn btn-sm"
                    onClick={fitContent}
                    title="按当前轨迹与物体重新取景（复位视野）"
                >
                    适配内容
                </button>
                <span className="free-lab-stage-hint">
                    {drag?.mode === 'velocity' && ghostVelocity
                        ? `松手设定初速 v = (${ghostVelocity.x.toFixed(2)}, ${ghostVelocity.y.toFixed(2)}) m/s`
                        : '拖物体改初始位置 · Shift+拖改初速 · 点击选中'}
                </span>
            </div>

            <div className="free-lab-canvas-wrap" ref={wrapRef}>
                <canvas
                    ref={canvasRef}
                    className="free-lab-canvas"
                    data-testid="free-lab-canvas"
                    style={{ width: '100%', height: '100%' }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                />
                {!simulation && (
                    <div className="free-lab-canvas-empty" role="alert">
                        {solveError ?? '当前配置没有可用结果'}
                    </div>
                )}
            </div>

            <div className="free-lab-playback" role="group" aria-label="回放控制">
                <button type="button" className="btn btn-sm" onClick={resetPlayback} title="回到 t=0">
                    重置
                </button>
                <button type="button" className="btn btn-sm" onClick={() => step(-1)} title="后退一个采样帧">
                    后退一步
                </button>
                <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => (playing ? pause() : play())}
                    aria-label={playing ? '暂停' : '播放'}
                >
                    {playing ? '⏸ 暂停' : '▶ 播放'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => step(1)} title="前进一个采样帧">
                    前进一步
                </button>
                <span className="free-lab-time" data-testid="free-lab-time">
                    t = {time.toFixed(3)} s / {duration.toFixed(3)} s
                </span>
                <span className="free-lab-frame" data-testid="free-lab-frame">
                    帧 #{frameIndex} · 读数帧 t = {readTime.toFixed(3)} s
                </span>
                <span className="free-lab-solver" data-testid="free-lab-solver">
                    求解器 {solver}
                </span>
                <label className="free-lab-speed">
                    <span>速度</span>
                    <select
                        aria-label="回放速度"
                        value={speed}
                        onChange={event => setSpeed(Number(event.target.value))}
                    >
                        {SPEED_OPTIONS.map(option => (
                            <option key={option} value={option}>
                                {option}×
                            </option>
                        ))}
                    </select>
                </label>
                <input
                    className="free-lab-seek"
                    type="range"
                    aria-label="时间轴"
                    min={0}
                    max={duration > 0 ? duration : 1}
                    step={simulation ? simulation.meta.dt : 0.01}
                    value={Math.min(time, duration)}
                    onChange={event => seek(Number(event.target.value))}
                />
            </div>
        </div>
    );
}
