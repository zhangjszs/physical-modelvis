import { useSimulationStore } from '../../store/simulationStore';
import { NumberField } from '../common/NumberField';
import { PanelSection } from '../common/PanelSection';
import type { SceneParameter } from '../../types/visualization';

interface ParameterPanelProps {
    onRunSimulation: () => void;
    onScheduleSimulation: () => void;
}

export function ParameterPanel({ onRunSimulation, onScheduleSimulation }: ParameterPanelProps) {
    const currentScene = useSimulationStore(s => s.currentScene);
    const parameters = useSimulationStore(s => s.parameters);
    const setParameter = useSimulationStore(s => s.setParameter);
    const applyPreset = useSimulationStore(s => s.applyPreset);
    const scenes = useSimulationStore(s => s.scenes);
    const scene = scenes.find(s => s.id === currentScene);
    if (!scene) return null;

    const liveUpdate = scene.liveUpdate ?? true;

    const handleChange = (param: SceneParameter, value: number) => {
        const clamped = Math.max(param.min, Math.min(param.max, value));
        setParameter(param.name, clamped);
        if (liveUpdate) onScheduleSimulation();
    };

    const handleReset = () => {
        for (const p of scene.parameters) {
            setParameter(p.name, p.default);
        }
        if (liveUpdate) onScheduleSimulation();
    };

    const handleApplyPreset = (presetParams: Record<string, number>) => {
        applyPreset(presetParams);
        if (liveUpdate) onScheduleSimulation();
    };

    return (
        <PanelSection title="实验参数">
            {scene.presets && scene.presets.length > 0 && (
                <div className="preset-bar">
                    <div className="preset-label">预设</div>
                    <div className="preset-buttons">
                        {scene.presets.map(preset => (
                            <button
                                key={preset.id}
                                onClick={() => handleApplyPreset(preset.parameters)}
                                className="btn btn-preset"
                                title={preset.description}
                            >
                                {preset.name}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {scene.parameters.map(param => (
                <NumberField
                    key={param.name}
                    label={param.label}
                    unit={param.unit}
                    description={param.description}
                    value={parameters[param.name] ?? param.default}
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    scale={param.scale}
                    liveUpdate={liveUpdate}
                    onChange={v => handleChange(param, v)}
                />
            ))}
            <div className="param-actions">
                <button onClick={handleReset} className="btn btn-secondary">
                    重置参数
                </button>
                {!liveUpdate && (
                    <button onClick={onRunSimulation} className="btn btn-primary">
                        运行仿真
                    </button>
                )}
            </div>
        </PanelSection>
    );
}
