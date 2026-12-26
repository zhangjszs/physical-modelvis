import { usesSpatialTrajectory } from '../../utils/trajectoryPresentation';
import { useSimulationStore } from '../../store/simulationStore';
import { getFrame } from '../../utils/frameUtils';
import { formatQuantity } from '../../utils/unitFormat';
import { PanelSection } from '../common/PanelSection';

export function StateInspector() {
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const currentTime = useSimulationStore(s => s.currentTime);
    const sceneId = useSimulationStore(s => s.currentScene);

    if (!simulationResult) {
        return (
            <PanelSection title="实时状态">
                <div className="empty-state">等待仿真运行...</div>
            </PanelSection>
        );
    }

    if (!usesSpatialTrajectory(sceneId)) {
        return (
            <PanelSection title="实验状态">
                <p className="empty-state">本实验输出参数扫描或物理读数，不具有通用位置、速度语义。请查看模型图表。</p>
            </PanelSection>
        );
    }
    const frame = getFrame(simulationResult, currentTime);
    if (!frame) return null;

    const speed = Math.sqrt(frame.velocity.x ** 2 + frame.velocity.y ** 2);
    // 引擎里 acceleration / kineticEnergy / potentialEnergy 都是可选字段:
    // 静态类实验（验电器、库仑构型、传感器曲线等）本就没有运动学与能量语义。
    // 以前一律 `?? 0` 会把"未计算"报成"等于 0 焦耳", 与真值混淆；缺失时显示占位符。
    const accVec = frame.acceleration;
    const accMag = accVec ? Math.sqrt(accVec.x ** 2 + accVec.y ** 2) : null;
    const ke = frame.kineticEnergy ?? null;
    const pe = frame.potentialEnergy ?? null;
    const totalE = ke !== null && pe !== null ? ke + pe : null;
    const NOT_APPLICABLE = '—';

    return (
        <PanelSection title="实时状态">
            <div className="state-grid">
                <StateRow label="时间 t" value={formatQuantity(frame.t, 's')} />
                <StateRow label="位置 x" value={formatQuantity(frame.position.x, 'm')} />
                <StateRow label="位置 y" value={formatQuantity(frame.position.y, 'm')} />
                <StateRow label="速度 vx" value={formatQuantity(frame.velocity.x, 'm/s')} />
                <StateRow label="速度 vy" value={formatQuantity(frame.velocity.y, 'm/s')} />
                <StateRow label="速率 |v|" value={formatQuantity(speed, 'm/s')} />
                <StateRow
                    label="加速度 |a|"
                    value={accMag === null ? NOT_APPLICABLE : formatQuantity(accMag, 'm/s²')}
                />
                <StateRow label="动能 Ek" value={ke === null ? NOT_APPLICABLE : formatQuantity(ke, 'J')} />
                <StateRow label="势能 Ep" value={pe === null ? NOT_APPLICABLE : formatQuantity(pe, 'J')} />
                <StateRow label="机械能 E" value={totalE === null ? NOT_APPLICABLE : formatQuantity(totalE, 'J')} />
            </div>
        </PanelSection>
    );
}

function StateRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="state-row">
            <span className="state-label">{label}</span>
            <span className="state-value">{value}</span>
        </div>
    );
}
