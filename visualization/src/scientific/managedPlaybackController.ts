import { createCurrentFrameReader } from './currentFrameReader';
import { createPendulumSession, PENDULUM_BOB } from './pendulumProvider';
import type { PendulumChannels, PendulumSource } from './pendulumProvider';
import { createPlaybackTimeline } from './playbackTimeline';
import type { TimelineClock, TimelineSnapshot } from './playbackTimeline';
import type { ManagedSceneKey } from './playbackRegistry';

type Frame<Sample, Collision> =
    | {
          readonly scene: 'simple-pendulum';
          readonly kind: 'frame';
          readonly runId: number;
          readonly timeS: number;
          readonly channels: PendulumChannels;
      }
    | {
          readonly scene: 'projectile';
          readonly runId: number;
          readonly timeS: number;
          readonly sample: Sample;
      }
    | {
          readonly scene: 'collision';
          readonly runId: number;
          readonly timeS: number;
          readonly samples: Collision;
      }
    | {
          // 通用托管场景只托管时钟；帧内容由渲染层按 timeS 采样。
          readonly scene: `generic:${string}`;
          readonly runId: number;
          readonly timeS: number;
      };

interface PlaybackState<Result> {
    readonly currentScene: string;
    readonly appMode: string;
    readonly simulationResult: Result | null;
    readonly currentTime: number;
    readonly isPlaying: boolean;
}

interface VisibilitySource {
    readonly visibilityState: string;
    addEventListener(type: 'visibilitychange', listener: () => void): void;
    removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/** 托管运行的唯一装配点；时钟、宿主状态与引擎采样均由外部注入。 */
export function createManagedPlaybackController<Result extends object, Sample, Restore, Collision = never>({
    clock,
    getState,
    sampleProjectile,
    sampleCollision,
    onFrame
}: {
    clock: TimelineClock;
    getState: () => PlaybackState<Result>;
    sampleProjectile: (result: Result, timeS: number) => Sample | null | undefined;
    sampleCollision?: (result: Result, timeS: number) => Collision | null;
    onFrame: (result: Result, frame: TimelineSnapshot) => void;
}) {
    const timeline = createPlaybackTimeline(clock);
    const currentFrame = createCurrentFrameReader<Result, Frame<Sample, Collision>>();
    const pendulumSession = createPendulumSession();
    let latestRunId = 0;
    let active: { scene: ManagedSceneKey; sceneId: string; result: Result; runId: number } | null = null;
    let beforeDemo: Restore | null = null;

    function owns(result: Result | null, state = getState()): boolean {
        return (
            result !== null &&
            result === active?.result &&
            state.simulationResult === result &&
            state.currentScene === active.sceneId &&
            state.appMode === 'scenes'
        );
    }

    timeline.view.subscribe(() => {
        const cursor = timeline.view.getSnapshot();
        // 切换运行时 loadRun 会先发布快照；前一轮不得领取该快照。
        if (!active || cursor?.runId !== active.runId || !owns(active.result)) return;
        onFrame(active.result, cursor);
    });

    function clear() {
        active = null;
        currentFrame.clear();
        timeline.clearRun();
        pendulumSession.clear();
    }

    return {
        timeline,
        owns,
        ownsPendulum: (result: Result | null) => active?.scene === 'simple-pendulum' && owns(result),
        clear,
        resetScene() {
            clear();
            beforeDemo = null;
        },
        rememberDemoRestore(restore: Restore) {
            beforeDemo = restore;
        },
        takeDemoRestore() {
            const restore = beforeDemo;
            beforeDemo = null;
            return restore;
        },
        start(
            scene: ManagedSceneKey,
            result: Result,
            samples: readonly number[],
            rate: number,
            source?: PendulumSource,
            sceneId: string = scene
        ) {
            let sourceId: number | undefined;
            if (source) {
                sourceId = pendulumSession.beginRun();
                if (!pendulumSession.publish(sourceId, source)) return false;
            }
            const runId = ++latestRunId;
            if (!timeline.loadRun(runId, samples)) {
                pendulumSession.clear();
                return false;
            }
            timeline.setRate(rate);
            currentFrame.bind(runId, result, timeS => {
                if (scene === 'simple-pendulum') {
                    if (sourceId === undefined) return null;
                    const read = pendulumSession.provider.read(sourceId, PENDULUM_BOB, timeS);
                    return read.kind === 'frame' ? { ...read, scene, runId } : null;
                }
                if (scene === 'collision') {
                    const samples = sampleCollision?.(result, timeS);
                    return samples == null ? null : { scene, runId, timeS, samples };
                }
                if (scene === 'projectile') {
                    // 平抛直接读取引擎坐标，不使用单摆坐标转换。
                    const sample = sampleProjectile(result, timeS);
                    return sample == null ? null : { scene, runId, timeS, sample };
                }
                return { scene, runId, timeS };
            });
            active = { scene, sceneId, result, runId };
            return true;
        },
        read(scene: ManagedSceneKey, result: Result | null, timeS: number) {
            if (!result || active?.scene !== scene) return null;
            const state = getState();
            if (!owns(result, state) || state.currentTime !== timeS) return null;
            const cursor = timeline.view.getSnapshot();
            return cursor ? currentFrame.read(result, cursor, timeS) : null;
        },
        bindVisibility(source?: VisibilitySource) {
            const pauseWhenHidden = () => {
                const state = getState();
                if (source?.visibilityState === 'hidden' && state.isPlaying && owns(state.simulationResult, state)) {
                    // 保留最后发布的时刻，不补算隐藏前未执行的动画帧。
                    timeline.pause({ settleElapsed: false });
                }
            };
            source?.addEventListener('visibilitychange', pauseWhenHidden);
            return () => source?.removeEventListener('visibilitychange', pauseWhenHidden);
        }
    };
}
