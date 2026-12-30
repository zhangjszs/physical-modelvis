import { useMemo } from 'react';
import { freeLabAvailability } from 'physics-core';
import type { SolverKind } from 'physics-core';
import { useFreeLabStore } from '../../store/freeLabStore';
import { NumberField } from '../common/NumberField';
import type { NumberFieldProps } from '../common/NumberField';
import { PanelSection } from '../common/PanelSection';
import { FREE_LAB_TOOL_LIST } from './freeLabMeasure';
import { describeObservedOrder } from './freeLabComparison';

/**
 * 自由实验台（WP07 增量 3）— 右侧检查器。
 *
 * 所有编辑都走 store 的 `update*`（内部 `FREE_LAB_CONFIG_CODEC.normalize` 校验），
 * 因此"滑块与数值输入不一致""非法值被悄悄夹住"这类缺陷在结构上就不可达：
 * 两个控件读同一个值、写同一条路径；越界/矛盾（如重力开启但 g=0）会被拒绝并在
 * 面板顶部给出带字段路径的提示。
 */

/**
 * 带"越界可见反馈"的数值控件（验收 D4）。
 *
 * `NumberField` 在 slider 模式下会把越界值截到 [min,max]。静默截断的后果是
 * "输入 0 kg 变成 0.1 kg 却没有任何提示"，所以实验台统一换成这个包装：
 * 发生截断时把原始值与落库值一起写进提示条。
 */
function LabField(props: NumberFieldProps) {
    const notifyAdjusted = useFreeLabStore(s => s.notifyAdjusted);
    const { label, min, max, unit } = props;
    return (
        <NumberField
            {...props}
            onClamp={(raw, clamped) =>
                notifyAdjusted(
                    `${label} 已调整到允许范围 ${min}–${max}${unit ? ` ${unit}` : ''}（输入 ${raw}，采用 ${clamped}）`
                )
            }
        />
    );
}

const SOLVER_LABEL: Record<string, string> = {
    analytical: '解析解（analytical）',
    euler: '欧拉法（Euler）',
    rk4: '四阶龙格–库塔（RK4）'
};

function BodyEditor() {
    const bodies = useFreeLabStore(s => s.config.bodies);
    const selectedBodyId = useFreeLabStore(s => s.selectedBodyId);
    const selectBody = useFreeLabStore(s => s.selectBody);
    const updateBody = useFreeLabStore(s => s.updateBody);
    const removeBody = useFreeLabStore(s => s.removeBody);
    const addConstraint = useFreeLabStore(s => s.addConstraint);
    const removeConstraint = useFreeLabStore(s => s.removeConstraint);
    const constraints = useFreeLabStore(s => s.config.constraints);
    const beginGesture = useFreeLabStore(s => s.beginGesture);

    const body = bodies.find(item => item.id === selectedBodyId) ?? bodies[0] ?? null;
    const constraint = body ? constraints.find(item => item.body === body.id) : undefined;

    return (
        <PanelSection title="✏️ 选中物体">
            <label className="free-lab-select-row">
                <span>物体</span>
                <select aria-label="选择物体" value={body?.id ?? ''} onChange={event => selectBody(event.target.value)}>
                    {bodies.map(item => (
                        <option key={item.id} value={item.id}>
                            {item.label}（{item.id}）
                        </option>
                    ))}
                </select>
            </label>
            {body && (
                <div onPointerDown={beginGesture} className="free-lab-field-group">
                    <LabField
                        label="质量 m"
                        unit="kg"
                        value={body.mass}
                        min={0.1}
                        max={10}
                        step={0.1}
                        onChange={value => updateBody(body.id, { mass: value })}
                    />
                    <LabField
                        label="半径 r"
                        unit="m"
                        value={body.radius}
                        min={0.02}
                        max={0.5}
                        step={0.01}
                        onChange={value => updateBody(body.id, { radius: value })}
                    />
                    <LabField
                        label="位置 x"
                        unit="m"
                        value={body.position.x}
                        min={-5}
                        max={5}
                        step={0.05}
                        onChange={value => updateBody(body.id, { position: { ...body.position, x: value } })}
                    />
                    <LabField
                        label="高度 y"
                        unit="m"
                        value={body.position.y}
                        min={-5}
                        max={5}
                        step={0.05}
                        onChange={value => updateBody(body.id, { position: { ...body.position, y: value } })}
                    />
                    <LabField
                        label="水平初速 vx"
                        unit="m/s"
                        value={body.velocity.x}
                        min={-10}
                        max={10}
                        step={0.1}
                        onChange={value => updateBody(body.id, { velocity: { ...body.velocity, x: value } })}
                    />
                    <LabField
                        label="竖直初速 vy"
                        unit="m/s"
                        value={body.velocity.y}
                        min={-10}
                        max={10}
                        step={0.1}
                        onChange={value => updateBody(body.id, { velocity: { ...body.velocity, y: value } })}
                    />
                    <div className="free-lab-constraint-row">
                        <span className="free-lab-constraint-label">约束</span>
                        <button
                            type="button"
                            className={`btn btn-sm${!constraint ? ' active' : ''}`}
                            onClick={() => constraint && removeConstraint(constraint.id)}
                        >
                            无
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm${constraint?.kind === 'pin' ? ' active' : ''}`}
                            onClick={() => addConstraint(body.id, 'pin')}
                        >
                            固定 pin
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm${constraint?.kind === 'horizontal-guide' ? ' active' : ''}`}
                            onClick={() => addConstraint(body.id, 'horizontal-guide')}
                        >
                            水平导轨
                        </button>
                    </div>
                    <button
                        type="button"
                        className="btn btn-sm btn-danger-text btn-block"
                        onClick={() => removeBody(body.id)}
                    >
                        删除该物体
                    </button>
                </div>
            )}
        </PanelSection>
    );
}

function EnvironmentEditor() {
    const environment = useFreeLabStore(s => s.config.environment);
    const collisions = useFreeLabStore(s => s.config.collisions);
    const setGravity = useFreeLabStore(s => s.setGravity);
    const setDamping = useFreeLabStore(s => s.setDamping);
    const setGround = useFreeLabStore(s => s.setGround);
    const setCollisions = useFreeLabStore(s => s.setCollisions);
    const beginGesture = useFreeLabStore(s => s.beginGesture);

    return (
        <PanelSection title="🌍 环境">
            <div onPointerDown={beginGesture} className="free-lab-field-group">
                <label className="free-lab-switch">
                    <input
                        type="checkbox"
                        checked={environment.gravity.enabled}
                        onChange={event => setGravity({ enabled: event.target.checked })}
                    />
                    <span>重力</span>
                </label>
                <LabField
                    label="重力加速度 g"
                    unit="m/s²"
                    value={environment.gravity.value}
                    min={0}
                    max={20}
                    step={0.1}
                    disabled={!environment.gravity.enabled}
                    onChange={value => setGravity({ value })}
                />
                <label className="free-lab-switch">
                    <input
                        type="checkbox"
                        checked={environment.damping.enabled}
                        onChange={event => setDamping({ enabled: event.target.checked })}
                    />
                    <span>全局阻尼 F = −c·v</span>
                </label>
                <LabField
                    label="阻尼系数 c"
                    unit="kg/s"
                    value={environment.damping.coefficient}
                    min={0}
                    max={5}
                    step={0.05}
                    disabled={!environment.damping.enabled}
                    onChange={value => setDamping({ coefficient: value })}
                />
                <label className="free-lab-switch">
                    <input
                        type="checkbox"
                        checked={environment.ground.enabled}
                        onChange={event => setGround({ enabled: event.target.checked })}
                    />
                    <span>地面</span>
                </label>
                <LabField
                    label="地面高度 y"
                    unit="m"
                    value={environment.ground.y}
                    min={-2}
                    max={2}
                    step={0.05}
                    disabled={!environment.ground.enabled}
                    onChange={value => setGround({ y: value })}
                />
                <LabField
                    label="动摩擦因数 μ"
                    unit=""
                    value={environment.ground.friction}
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={!environment.ground.enabled}
                    onChange={value => setGround({ friction: value })}
                />
                <LabField
                    label="地面恢复系数 e"
                    unit=""
                    value={environment.ground.restitution}
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={!environment.ground.enabled}
                    onChange={value => setGround({ restitution: value })}
                />
                <label className="free-lab-switch">
                    <input
                        type="checkbox"
                        checked={collisions.enabled}
                        onChange={event => setCollisions({ enabled: event.target.checked })}
                    />
                    <span>物体间碰撞</span>
                </label>
                <LabField
                    label="碰撞恢复系数 e"
                    unit=""
                    value={collisions.restitution}
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={!collisions.enabled}
                    onChange={value => setCollisions({ restitution: value })}
                />
            </div>
        </PanelSection>
    );
}

function SpringEditor() {
    const springs = useFreeLabStore(s => s.config.springs);
    const bodies = useFreeLabStore(s => s.config.bodies);
    const addSpring = useFreeLabStore(s => s.addSpring);
    const updateSpring = useFreeLabStore(s => s.updateSpring);
    const removeSpring = useFreeLabStore(s => s.removeSpring);
    const selectSpring = useFreeLabStore(s => s.selectSpring);
    const selectedSpringId = useFreeLabStore(s => s.selectedSpringId);
    const beginGesture = useFreeLabStore(s => s.beginGesture);

    return (
        <PanelSection title="🌀 弹簧（连物体与固定锚点）">
            <button type="button" className="btn btn-sm btn-block" onClick={addSpring} disabled={bodies.length === 0}>
                ＋ 给选中物体加弹簧
            </button>
            {springs.length === 0 && <p className="free-lab-hint">还没有弹簧：加一根可做简谐/阻尼振动。</p>}
            {springs.map(spring => (
                <div
                    key={spring.id}
                    className={`free-lab-spring-card${selectedSpringId === spring.id ? ' is-active' : ''}`}
                    onPointerDown={beginGesture}
                >
                    <div className="free-lab-spring-head">
                        <button
                            type="button"
                            className="btn btn-sm"
                            aria-pressed={selectedSpringId === spring.id}
                            onClick={() => selectSpring(spring.id)}
                        >
                            {spring.label} · {spring.body}
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-danger-text"
                            aria-label={`删除 ${spring.label}`}
                            onClick={() => removeSpring(spring.id)}
                        >
                            删除
                        </button>
                    </div>
                    <LabField
                        label={`${spring.label} 劲度 k`}
                        unit="N/m"
                        value={spring.stiffness}
                        min={0}
                        max={200}
                        step={1}
                        onChange={value => updateSpring(spring.id, { stiffness: value })}
                    />
                    <LabField
                        label={`${spring.label} 原长 L₀`}
                        unit="m"
                        value={spring.naturalLength}
                        min={0}
                        max={3}
                        step={0.05}
                        onChange={value => updateSpring(spring.id, { naturalLength: value })}
                    />
                    <LabField
                        label={`${spring.label} 轴向阻尼 b`}
                        unit="N·s/m"
                        value={spring.damping}
                        min={0}
                        max={5}
                        step={0.05}
                        onChange={value => updateSpring(spring.id, { damping: value })}
                    />
                    <LabField
                        label={`${spring.label} 锚点 x`}
                        unit="m"
                        value={spring.anchor.x}
                        min={-5}
                        max={5}
                        step={0.05}
                        onChange={value => updateSpring(spring.id, { anchor: { ...spring.anchor, x: value } })}
                    />
                    <LabField
                        label={`${spring.label} 锚点 y`}
                        unit="m"
                        value={spring.anchor.y}
                        min={-5}
                        max={5}
                        step={0.05}
                        onChange={value => updateSpring(spring.id, { anchor: { ...spring.anchor, y: value } })}
                    />
                </div>
            ))}
        </PanelSection>
    );
}

function SolverPanel() {
    const config = useFreeLabStore(s => s.config);
    const solver = useFreeLabStore(s => s.solver);
    const substeps = useFreeLabStore(s => s.substeps);
    const solveNotice = useFreeLabStore(s => s.solveNotice);
    const comparison = useFreeLabStore(s => s.comparison);
    const comparisonError = useFreeLabStore(s => s.comparisonError);
    const setSolver = useFreeLabStore(s => s.setSolver);
    const setSubsteps = useFreeLabStore(s => s.setSubsteps);
    const runComparison = useFreeLabStore(s => s.runComparison);
    const beginGesture = useFreeLabStore(s => s.beginGesture);

    const availability = useMemo(
        () => ({
            analytical: freeLabAvailability(config, 'analytical'),
            euler: freeLabAvailability(config, 'euler'),
            rk4: freeLabAvailability(config, 'rk4')
        }),
        [config]
    );
    const reference = availability.analytical;

    return (
        <PanelSection title="⚙️ 求解器与误差">
            <label className="free-lab-select-row">
                <span>算法</span>
                <select
                    aria-label="求解算法"
                    value={solver}
                    onChange={event => setSolver(event.target.value as SolverKind)}
                >
                    {(['analytical', 'euler', 'rk4'] as const).map(kind => (
                        <option
                            key={kind}
                            value={kind}
                            disabled={!availability[kind].available && kind !== solver}
                            title={availability[kind].reason}
                        >
                            {SOLVER_LABEL[kind]}
                            {!availability[kind].available && kind !== solver ? '（不可用）' : ''}
                        </option>
                    ))}
                </select>
            </label>
            {!reference.available && (
                <p className="free-lab-hint free-lab-hint-warn">
                    解析解不可用：{reference.reason}。误差对比需要独立参考解，因此已禁用。
                </p>
            )}
            <div onPointerDown={beginGesture}>
                <LabField
                    label="内部子步数 substeps"
                    unit=""
                    value={substeps}
                    min={1}
                    max={16}
                    step={1}
                    disabled={solver === 'analytical'}
                    onChange={value => setSubsteps(value)}
                />
            </div>
            {solver === 'analytical' && (
                <p className="free-lab-hint">解析解逐点闭式求值，不使用 substeps（调大不会更精确）。</p>
            )}
            {solveNotice && <p className="free-lab-hint free-lab-hint-warn">{solveNotice}</p>}
            <button
                type="button"
                className="btn btn-sm btn-block"
                disabled={!reference.available}
                onClick={runComparison}
                title={reference.available ? '与解析解逐点比较 Euler/RK4' : reference.reason}
            >
                运行误差对比（参考解 = 解析解）
            </button>
            {comparisonError && <p className="free-lab-hint free-lab-hint-warn">{comparisonError}</p>}
            {comparison && reference.available && (
                <div className="free-lab-comparison" data-testid="free-lab-comparison">
                    <p className="free-lab-hint">
                        参考分支 {comparison.reference.branch} · 配置指纹 {comparison.reference.configHash}
                    </p>
                    <table>
                        <thead>
                            <tr>
                                <th>算法</th>
                                <th>substeps</th>
                                <th>最大位置误差 (m)</th>
                                <th>实测阶</th>
                            </tr>
                        </thead>
                        <tbody>
                            {comparison.cases.map(item => {
                                const order = describeObservedOrder(item);
                                return (
                                    <tr key={`${item.solver}-${item.substeps}`}>
                                        <td>{item.solver}</td>
                                        <td>{item.substeps}</td>
                                        <td>{item.maxPositionError.toExponential(3)}</td>
                                        <td title={order.hint ?? undefined} data-numeric={order.numeric ? '1' : '0'}>
                                            {order.text}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    <p className="free-lab-hint">
                        排序（substeps=1）：{comparison.ranking.map(item => `${item.solver}#${item.rank}`).join(' · ')}
                    </p>
                    {comparison.cases.some(item => !describeObservedOrder(item).numeric) && (
                        <p className="free-lab-hint" data-testid="free-lab-machine-precision">
                            标「机器精度」的行：最大误差已在双精度舍入量级（≈1e-14 m），实测阶是两个舍入噪声相除，
                            没有物理意义；把 substeps 调小或换用有截断误差的配置（如带阻尼）才能看到真实阶数。
                        </p>
                    )}
                </div>
            )}
        </PanelSection>
    );
}

function MeasurementPanel() {
    const tools = useFreeLabStore(s => s.tools);
    const toggleTool = useFreeLabStore(s => s.toggleTool);
    const setTools = useFreeLabStore(s => s.setTools);
    const readings = useFreeLabStore(s => s.readings);
    const frameIndex = useFreeLabStore(s => s.frameIndex);
    const readTime = useFreeLabStore(s => s.readTime);

    return (
        <PanelSection title="📏 测量工具（8 件）">
            <div className="free-lab-tool-grid">
                {FREE_LAB_TOOL_LIST.map(tool => (
                    <button
                        key={tool.id}
                        type="button"
                        className={`btn btn-sm${tools.includes(tool.id) ? ' active' : ''}`}
                        aria-pressed={tools.includes(tool.id)}
                        title={`${tool.description}（单位 ${tool.unit}）`}
                        onClick={() => toggleTool(tool.id)}
                    >
                        {tool.label}
                    </button>
                ))}
            </div>
            <div className="free-lab-tool-actions">
                <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTools(FREE_LAB_TOOL_LIST.map(t => t.id))}
                >
                    全开
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setTools([])}>
                    全关
                </button>
            </div>
            <p className="free-lab-hint" data-testid="free-lab-readout-frame">
                读数取最近帧 #{frameIndex}（t = {readTime.toFixed(3)} s）
            </p>
            <ul className="free-lab-readout-list" data-testid="free-lab-readouts">
                {readings.map((value, index) => (
                    <li key={`${value.quantity}-${value.bodyId ?? 'system'}-${index}`}>
                        <span>{value.label}</span>
                        <strong>
                            {value.value.toFixed(3)} {value.unit}
                        </strong>
                    </li>
                ))}
                {readings.length === 0 && <li className="free-lab-hint">未选测量工具</li>}
            </ul>
        </PanelSection>
    );
}

function DiagnosticsPanel() {
    const simulation = useFreeLabStore(s => s.simulation);
    const solveError = useFreeLabStore(s => s.solveError);
    const configHash = useFreeLabStore(s => s.configHash);

    if (!simulation) {
        return (
            <PanelSection title="🔍 诊断">
                <p className="free-lab-hint free-lab-hint-warn">{solveError ?? '暂无求解结果'}</p>
            </PanelSection>
        );
    }
    const { diagnostics } = simulation;
    return (
        <PanelSection title="🔍 诊断">
            <p className="free-lab-hint">
                配置指纹 {configHash} · {simulation.meta.solver} · substeps {simulation.meta.substeps} · dt{' '}
                {simulation.meta.dt.toFixed(4)} s
            </p>
            <ul className="free-lab-readout-list">
                {diagnostics.conservedQuantities.map(quantity => (
                    <li key={quantity.name}>
                        <span>
                            {quantity.name}（{quantity.law}）
                        </span>
                        <strong className={quantity.conserved ? 'is-ok' : 'is-warn'}>
                            {quantity.conserved ? '守恒' : '不守恒'} Δ={quantity.maxDeviation.toExponential(2)}{' '}
                            {quantity.unit}
                        </strong>
                    </li>
                ))}
                <li>
                    <span>机械能漂移</span>
                    <strong>{diagnostics.energy.maxDrift.toExponential(3)} J</strong>
                </li>
                <li>
                    <span>耗散配置</span>
                    <strong>{diagnostics.energy.dissipative ? '是（能量下降属预期）' : '否'}</strong>
                </li>
            </ul>
            {simulation.warnings.length > 0 && (
                <ul className="free-lab-warning-list" data-testid="free-lab-warnings">
                    {simulation.warnings.map(warning => (
                        <li key={warning}>{warning}</li>
                    ))}
                </ul>
            )}
        </PanelSection>
    );
}

export function FreeLabInspector() {
    return (
        <aside className="inspector-panel free-lab-inspector" aria-label="自由实验台参数面板">
            <BodyEditor />
            <EnvironmentEditor />
            <SpringEditor />
            <SolverPanel />
            <MeasurementPanel />
            <DiagnosticsPanel />
        </aside>
    );
}
