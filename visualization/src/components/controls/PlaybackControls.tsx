import { useEffect } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import { planStepSeconds } from '../../scientific/playbackPlan';
import { formatPlaybackClock, playbackTimeDecimals } from '../../utils/frameUtils';

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 5];

export function PlaybackControls() {
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const currentTime = useSimulationStore(s => s.currentTime);
    const isPlaying = useSimulationStore(s => s.isPlaying);
    const playbackSpeed = useSimulationStore(s => s.playbackSpeed);
    // action selectors 返回稳定引用, 不会触发重渲染
    const play = useSimulationStore(s => s.play);
    const pause = useSimulationStore(s => s.pause);
    const reset = useSimulationStore(s => s.reset);
    const stepForward = useSimulationStore(s => s.stepForward);
    const stepBackward = useSimulationStore(s => s.stepBackward);
    const setPlaybackSpeed = useSimulationStore(s => s.setPlaybackSpeed);
    const setCurrentTime = useSimulationStore(s => s.setCurrentTime);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target instanceof Element ? e.target : null;
            const tag = target?.tagName;
            if (e.defaultPrevented || tag === 'INPUT' || tag === 'TEXTAREA') return;
            if (!simulationResult) return;

            switch (e.key) {
                case ' ':
                    // 聚焦按钮时保留 Space 的原生激活，不劫持成全局播放。
                    if (target?.closest('button, summary, [role="button"]')) return;
                    e.preventDefault();
                    if (isPlaying) {
                        pause();
                    } else {
                        play();
                    }
                    break;
                case 'r':
                case 'R':
                    reset();
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    stepBackward();
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    stepForward();
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [simulationResult, isPlaying, play, pause, reset, stepForward, stepBackward]);

    const playbackPlan = useSimulationStore(s => s.playbackPlan);
    const totalDuration = playbackPlan?.durationS ?? 0;
    const caps = playbackPlan?.capabilities;
    const playable = simulationResult !== null && !!caps?.supportsPlayback;
    const canStep = simulationResult !== null && !!caps?.supportsStep;
    const canTimeline = simulationResult !== null && !!caps?.supportsTimeline;
    const canReset = simulationResult !== null && !!caps?.supportsReset;
    const stepS = planStepSeconds(playbackPlan);
    /**
     * 时间读数精度随步长自适应。
     *
     * 电磁复合场 (0.1 s / 1001 点) 的单步是 1e-4 s, 旧读数固定两位小数,
     * 单步后仍显示「0.00 s」, 看起来"前进一步无效"; 时间轴滑块 step=0.001
     * 还会把 1e-4 吸附回 0。两者都导致审计误判为「时间轴 0 → 0」。
     */
    const timeDecimals = Math.max(
        playbackTimeDecimals(totalDuration),
        stepS > 0 ? Math.min(6, Math.max(0, Math.ceil(-Math.log10(stepS)))) : 0
    );
    // title 保持固定文案, 步长放进 aria-label/说明行: 外部审计与自动化脚本按
    // title="前进一步" 定位按钮, 改文案会让检查被静默跳过 (口径不可比)。
    const stepAria = canStep ? `前进一步 (步长 ${stepS.toFixed(timeDecimals)} s)` : '前进一步 (该场景无时间过程)';
    const backAria = canStep ? `后退一步 (步长 ${stepS.toFixed(timeDecimals)} s)` : '后退一步 (该场景无时间过程)';
    const timelineStep = stepS > 0 ? Math.min(0.001, stepS) : 0.001;
    const clockText = formatPlaybackClock(currentTime, totalDuration);

    return (
        <div className="playback-controls">
            {playbackPlan?.kind === 'demo' && <span className="static-board-note">教学演示时间 · 非物理时刻</span>}
            {playbackPlan?.kind === 'static' && <span className="static-board-note">静态示意 · 调参更新</span>}
            {playbackPlan?.axisKind === 'physical' && (
                <span className="static-board-note" title={playbackPlan.axisNote} aria-label={playbackPlan.axisNote}>
                    物理时间轴 · 引擎求解时长
                </span>
            )}
            <div className="playback-buttons">
                <button onClick={reset} className="btn btn-icon" title="重置" disabled={!canReset}>
                    ⏮
                </button>
                <button
                    onClick={stepBackward}
                    className="btn btn-icon"
                    title="后退一步"
                    aria-label={backAria}
                    disabled={!canStep}
                >
                    ⏪
                </button>
                <button
                    onClick={isPlaying ? pause : play}
                    className={`btn btn-icon btn-primary ${isPlaying ? 'active' : ''}`}
                    disabled={!playable}
                    title={isPlaying ? '暂停' : '播放'}
                >
                    {isPlaying ? '⏸' : '▶'}
                </button>
                <button
                    onClick={stepForward}
                    className="btn btn-icon"
                    title="前进一步"
                    aria-label={stepAria}
                    disabled={!canStep}
                >
                    ⏩
                </button>
            </div>

            {canTimeline && (
                <div className="playback-timeline">
                    <span className="time-label">{currentTime.toFixed(timeDecimals)}s</span>
                    <input
                        type="range"
                        min={0}
                        max={totalDuration || 1}
                        step={timelineStep}
                        value={currentTime}
                        onChange={e => setCurrentTime(parseFloat(e.target.value))}
                        aria-label="播放时间"
                        aria-valuetext={clockText}
                        className="timeline-slider"
                    />
                    <span className="time-label">{totalDuration.toFixed(timeDecimals)}s</span>
                </div>
            )}

            {playable ? (
                <div className="playback-speed">
                    <span className="speed-label">速度</span>
                    {SPEED_OPTIONS.map(s => (
                        <button
                            key={s}
                            className={`btn btn-sm ${playbackSpeed === s ? 'active' : ''}`}
                            onClick={() => setPlaybackSpeed(s)}
                        >
                            {s}x
                        </button>
                    ))}
                </div>
            ) : (
                <span className="static-board-note">无时间过程 · 调参更新画面</span>
            )}
            {playbackPlan?.axisKind === 'demonstration' && (
                <span className="static-board-note" title={playbackPlan.axisNote}>
                    教学演示轴 · 单步 {stepS.toFixed(3)} s
                </span>
            )}
        </div>
    );
}
