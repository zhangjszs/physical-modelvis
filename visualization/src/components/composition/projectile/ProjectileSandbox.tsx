import { useEffect, useId, useMemo, useState } from 'react';
import { PanelSection } from '../../common/PanelSection';
import { NumberField } from '../../common/NumberField';
import { EQUIPMENT, horizontalPreset, patchEquipment, runProjectilePreset, sandboxFrame } from './equipment';
import type { PlacedEquipment } from './equipment';

const FIELD_LABELS: Record<string, string> = {
    xM: '横向位置 x (m)',
    yM: '高度 y (m)',
    angleDeg: '发射角 (°)',
    massKg: '质量 (kg)',
    radiusM: '显示半径 (m)',
    speedMps: '初速度 (m/s)',
    gMps2: '重力加速度 (m/s²)'
};

export function ProjectileSandbox({ onReturn }: { onReturn: () => void }) {
    const [layout, setLayout] = useState(horizontalPreset);
    const surfaceClip = useId();
    const [selectedId, setSelectedId] = useState<string | null>('launcher-1');
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const selected = layout.equipment.find(item => item.id === selectedId);
    const run = useMemo(() => runProjectilePreset(layout), [layout]);
    const output = run.kind === 'solved' ? run.result : null;
    const points = output?.trajectories[0] ?? [];
    const end = points.at(-1)?.t ?? 0;
    const frame = run.kind === 'solved' ? sandboxFrame(run, time) : null;
    const launcher = layout.equipment.find(item => item.kind === 'launcher');
    const ground = layout.equipment.find(item => item.kind === 'ground');
    const ruler = layout.equipment.find(item => item.kind === 'ruler');
    const ball = layout.equipment.find(item => item.kind === 'ball');
    const gravity = layout.equipment.find(item => item.kind === 'gravity');
    const offsetX = run.kind === 'solved' ? run.origin.x : 0;
    const offsetY = run.kind === 'solved' ? run.origin.y : 0;
    const key = output?.diagnostics?.maxValues;
    const coordinates = points.map(item => ({ x: item.position.x + offsetX, y: item.position.y + offsetY }));
    const floor = ground?.properties.yM ?? 0;
    const launchX = launcher?.properties.xM ?? 0;
    const launchY = launcher?.properties.yM ?? 5;
    const left = Math.min(launchX - 1, ruler?.properties.xM ?? launchX, ...coordinates.map(p => p.x - 0.5));
    const right = Math.max(launchX + 12, (ruler?.properties.xM ?? launchX) + 10, ...coordinates.map(p => p.x + 0.5));
    const top = Math.max(launchY + 1, floor + 5, ...coordinates.map(p => p.y + 0.5));
    const bottom = Math.min(floor - 0.8, launchY - 0.8, (ruler?.properties.yM ?? floor) - 0.8);
    const focus = (item: PlacedEquipment) => setSelectedId(item.id);
    const play = () => {
        if (!playing && time >= end) setTime(0);
        setPlaying(!playing);
    };

    useEffect(() => {
        if (!playing || end <= 0) return;
        let raf = 0;
        let last: number | undefined;
        const tick = (now: number) => {
            const delta = last !== undefined ? Math.min((now - last) / 1000, 0.05) : 0;
            last = now;
            setTime(previous => Math.min(end, previous + delta));
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [playing, end]);

    useEffect(() => {
        if (playing && time >= end) setPlaying(false);
    }, [end, playing, time]);

    const edit = (items: (existing: readonly PlacedEquipment[]) => readonly PlacedEquipment[]) => {
        setPlaying(false);
        setTime(0);
        setLayout(previous => ({ ...previous, equipment: items(previous.equipment) }));
    };
    const reset = () => {
        setPlaying(false);
        setTime(0);
        setSelectedId('launcher-1');
        setLayout(horizontalPreset());
    };
    const pick = (item: PlacedEquipment | undefined) => {
        if (item) focus(item);
    };
    const rememberSpace = (event: React.KeyboardEvent<SVGGElement>, item: PlacedEquipment | undefined) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            pick(item);
        }
    };
    const metrics = (value: number | undefined, unit: string) =>
        value === undefined || !Number.isFinite(value) ? '—' : `${value.toFixed(2)} ${unit}`;

    return (
        <div className="classroom-scene projectile-sandbox">
            <section className="classroom-stage" aria-label="平抛沙盒舞台">
                <div className="stage-toolbar">
                    <div>
                        <div className="stage-kicker">可编辑预设 · 平抛</div>
                        <h2>平抛沙盒</h2>
                    </div>
                    <div className="stage-actions">
                        <button type="button" className="btn btn-sm" onClick={onReturn}>
                            返回电磁实验台
                        </button>
                        <button type="button" className="btn btn-sm" onClick={reset}>
                            重置平抛预设
                        </button>
                    </div>
                </div>
                <svg
                    className="projectile-sandbox-plot"
                    viewBox={`${left} ${-top} ${right - left} ${top - bottom}`}
                    aria-label="以米为单位的平抛轨迹和可选器材"
                >
                    <defs>
                        <clipPath id={surfaceClip}>
                            <rect x={left} y={-top} width={right - left} height={top - floor} />
                        </clipPath>
                    </defs>
                    {ground && (
                        <g
                            role="button"
                            tabIndex={0}
                            aria-label="选择水平地面"
                            onClick={() => pick(ground)}
                            onKeyDown={e => rememberSpace(e, ground)}
                        >
                            <line
                                x1={left}
                                x2={right}
                                y1={-floor}
                                y2={-floor}
                                className="projectile-ground"
                                vectorEffect="non-scaling-stroke"
                            />
                        </g>
                    )}
                    {ruler && (
                        <g
                            role="button"
                            tabIndex={0}
                            aria-label="选择测距标尺"
                            onClick={() => pick(ruler)}
                            onKeyDown={e => rememberSpace(e, ruler)}
                            className="projectile-ruler"
                        >
                            <line
                                x1={ruler.properties.xM}
                                x2={ruler.properties.xM + 10}
                                y1={-ruler.properties.yM + 0.15}
                                y2={-ruler.properties.yM + 0.15}
                                vectorEffect="non-scaling-stroke"
                            />
                            {Array.from({ length: 11 }, (_, i) => (
                                <line
                                    key={i}
                                    x1={ruler.properties.xM + i}
                                    x2={ruler.properties.xM + i}
                                    y1={-ruler.properties.yM + 0.15}
                                    y2={-ruler.properties.yM + 0.3}
                                    vectorEffect="non-scaling-stroke"
                                />
                            ))}
                        </g>
                    )}
                    {coordinates.length > 0 && (
                        <polyline
                            className="projectile-trajectory"
                            vectorEffect="non-scaling-stroke"
                            points={coordinates.map(p => `${p.x},${-p.y}`).join(' ')}
                        />
                    )}
                    {launcher && (
                        <g
                            role="button"
                            tabIndex={0}
                            aria-label="选择发射器"
                            onClick={() => pick(launcher)}
                            onKeyDown={e => rememberSpace(e, launcher)}
                        >
                            <circle
                                cx={launchX}
                                cy={-launchY}
                                r={0.24}
                                fill="none"
                                className="projectile-launcher"
                                vectorEffect="non-scaling-stroke"
                            />
                        </g>
                    )}
                    {ball && frame && run.kind === 'solved' && (
                        <g
                            role="button"
                            tabIndex={0}
                            aria-label="选择小球"
                            onClick={() => pick(ball)}
                            onKeyDown={e => rememberSpace(e, ball)}
                        >
                            <circle
                                cx={frame.position.x}
                                cy={-frame.position.y}
                                r={run.displayRadius}
                                className="projectile-ball"
                                clipPath={`url(#${surfaceClip})`}
                            />
                        </g>
                    )}
                    {gravity && (
                        <g
                            role="button"
                            tabIndex={0}
                            aria-label="选择重力场"
                            onClick={() => pick(gravity)}
                            onKeyDown={e => rememberSpace(e, gravity)}
                            className="projectile-ruler"
                        >
                            <path
                                d={`M ${right - 0.5},${-top + 0.3} v .7 m -.18,-.2 l .18,.2 .18,-.2`}
                                fill="none"
                                vectorEffect="non-scaling-stroke"
                            />
                        </g>
                    )}
                </svg>
                {run.kind === 'invalid' && (
                    <p className="error-banner" role="status">
                        {run.message}
                    </p>
                )}
                <div className="projectile-sandbox-reading">
                    <button className="btn btn-sm" type="button" disabled={!output || end <= 0} onClick={play}>
                        {playing ? '暂停' : '播放'}
                    </button>
                    <label>
                        时间 {time.toFixed(2)} s
                        <input
                            type="range"
                            min={0}
                            max={end}
                            step={Math.min(0.01, end || 0.01)}
                            value={Math.min(time, end)}
                            disabled={!output}
                            onChange={e => {
                                setPlaying(false);
                                setTime(Number(e.target.value));
                            }}
                        />
                    </label>
                </div>
                <dl className="projectile-sandbox-metrics">
                    <div>
                        <dt>飞行时间</dt>
                        <dd>{metrics(key?.flightTime, 's')}</dd>
                    </div>
                    <div>
                        <dt>射程</dt>
                        <dd>{metrics(key?.range, 'm')}</dd>
                    </div>
                    <div>
                        <dt>最高点（相对地面）</dt>
                        <dd>{metrics(key?.apexHeight, 'm')}</dd>
                    </div>
                    <div>
                        <dt>水平速度</dt>
                        <dd>{metrics(frame?.velocity.x, 'm/s')}</dd>
                    </div>
                    <div>
                        <dt>竖直速度</dt>
                        <dd>{metrics(frame?.velocity.y, 'm/s')}</dd>
                    </div>
                </dl>
                <p className="composition-desc">
                    小球按质点求解，贴近地面时裁掉球形标记的遮挡部分；水平面接触后停止。测距标尺只读，不参与求解。
                </p>
            </section>
            <aside className="inspector-panel">
                <PanelSection title="预设器材">
                    <div className="composition-palette-grid">
                        {layout.equipment.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                className="btn btn-sm"
                                aria-pressed={item.id === selectedId}
                                onClick={() => focus(item)}
                            >
                                {EQUIPMENT[item.kind].label}
                            </button>
                        ))}
                    </div>
                </PanelSection>
                <PanelSection title={selected ? `检查器 · ${EQUIPMENT[selected.kind].label}` : '检查器'}>
                    {selected && (
                        <>
                            {(selected.kind === 'ruler' ? [] : Object.entries(selected.properties)).map(
                                ([key, value]) => (
                                    <NumberField
                                        key={`${selected.id}-${key}`}
                                        label={FIELD_LABELS[key] ?? key}
                                        value={value}
                                        step={0.05}
                                        onChange={next =>
                                            edit(list =>
                                                list.map(item =>
                                                    item.id === selected.id ? patchEquipment(item, key, next) : item
                                                )
                                            )
                                        }
                                    />
                                )
                            )}
                            <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                    edit(list => list.filter(item => item.id !== selected.id));
                                    setSelectedId(null);
                                }}
                            >
                                移除{EQUIPMENT[selected.kind].label}
                            </button>
                        </>
                    )}
                    {horizontalPreset()
                        .equipment.filter(item => !layout.equipment.some(p => p.id === item.id))
                        .map(item => (
                            <button
                                type="button"
                                key={item.id}
                                className="btn btn-sm"
                                onClick={() => {
                                    edit(list => [...list, item]);
                                    focus(item);
                                }}
                            >
                                恢复{EQUIPMENT[item.kind].label}
                            </button>
                        ))}
                </PanelSection>
            </aside>
        </div>
    );
}
