import { pendulumExampleChannels, pendulumSceneBinding } from '../../scientific/fixtures/pendulumSceneBinding';
import { validateStaticSceneBinding } from '../../scientific/sceneBindingSchema';
import type { ChannelBinding } from '../../scientific/sceneBindingSchema';
import type { PendulumChannels } from '../../scientific/pendulumProvider';
import { readPendulumFrame, useSimulationStore } from '../../store/simulationStore';

const [positionBinding, angleBinding] = pendulumExampleChannels;

export function PendulumBindingPreview({ channels, recorded }: { channels: PendulumChannels; recorded: boolean }) {
    // Each source has already normalised to canonical SI. Only observations available
    // at this time may satisfy a Gallery binding; missing data never borrows another frame.
    const available: ChannelBinding[] = [];
    if (channels.position.kind === 'value') available.push(positionBinding);
    if (channels.angle.kind === 'value') available.push(angleBinding);
    const binding = validateStaticSceneBinding(pendulumSceneBinding, available);
    const position = channels.position.kind === 'value' ? channels.position.value : null;

    return (
        <section aria-label="单摆静态绑定预览">
            <h4>单摆静态绑定 · {recorded ? '合成 CSV' : '求解器'}</h4>
            {!binding.ok || !position ? (
                <p>此时刻没有可用的摆球位置，已隐藏绑定标注。</p>
            ) : (
                <>
                    <p>
                        摆球位置（x 向右，y 向上）：({position.x.toFixed(3)}, {position.y.toFixed(3)}) m
                    </p>
                    {binding.visibleAnnotations.map(({ id }) =>
                        id === 'angle' && channels.angle.kind === 'value' ? (
                            <p key={id} aria-label="绑定摆角">
                                摆角：{((channels.angle.value * 180) / Math.PI).toFixed(2)}°
                            </p>
                        ) : null
                    )}
                    {binding.degraded.some(item => item.target === 'angle') && (
                        <p>
                            已隐藏摆角：{channels.angle.kind === 'unknown-unit' ? '单位未知。' : '此时刻没有摆角观测。'}
                        </p>
                    )}
                </>
            )}
        </section>
    );
}

export function CurrentPendulumBindingPreview() {
    const result = useSimulationStore(s => s.simulationResult);
    const time = useSimulationStore(s => s.currentTime);
    const recorded = useSimulationStore(s => s.recordedPendulum !== null);
    const frame = readPendulumFrame(result, time);
    return frame && <PendulumBindingPreview channels={frame.channels} recorded={recorded} />;
}
