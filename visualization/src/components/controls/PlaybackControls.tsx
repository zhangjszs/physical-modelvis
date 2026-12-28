import { useEffect } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import { formatPlaybackClock } from '../../utils/frameUtils';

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
    const playable = simulationResult !== null && playbackPlan !== null && playbackPlan.playable;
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
                <button onClick={reset} className="btn btn-icon" title="重置" disabled={!playable}>
                    ⏮
                </button>
                <button onClick={stepBackward} className="btn btn-icon" title="后退一步" disabled={!playable}>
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
                <button onClick={stepForward} className="btn btn-icon" title="前进一步" disabled={!playable}>
                    ⏩
                </button>
            </div>

            <div className="playback-timeline">
                <span className="time-label">{currentTime.toFixed(2)}s</span>
                <input
                    type="range"
                    min={0}
                    max={totalDuration || 1}
                    step={0.001}
                    value={currentTime}
                    onChange={e => setCurrentTime(parseFloat(e.target.value))}
                    aria-label="播放时间"
                    aria-valuetext={clockText}
                    className="timeline-slider"
                    disabled={!playable}
                />
                <span className="time-label">{totalDuration.toFixed(2)}s</span>
            </div>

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
        </div>
    );
}
